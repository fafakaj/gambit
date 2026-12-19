import { Peer } from 'peerjs'

// One host, one reserved guest seat. On reconnect the host sends a fresh snapshot.
export class Room {
  constructor(session, status, receive) {
    this.session = session
    this.status = status
    this.receive = receive
    this.open()
  }

  open() {
    this.status('connecting')
    const { role, id } = this.session
    const peer = new Peer(role === 'host' ? 'gambit-' + id : undefined, { secure: true })
    this.peer = peer
    peer.on('open', () => {
      if (this.peer !== peer || this.channel?.open) return
      if (role === 'host') this.status(this.session.token ? 'reconnecting' : 'waiting')
      else this.dial()
    })
    peer.on('connection', (c) => {
      if (
        role !== 'host' ||
        c.metadata?.version !== 1 ||
        typeof c.metadata.token !== 'string' ||
        !/^[0-9a-f-]{36}$/.test(c.metadata.token) ||
        (this.session.token && this.session.token !== c.metadata.token)
      ) {
        c.on('open', () => {
          c.send({ type: 'busy' })
          setTimeout(() => c.close(), 300)
        })
        return
      }
      this.listen(c)
    })
    peer.on('disconnected', () => {
      if (this.peer === peer) this.retry()
    })
    peer.on('error', (e) => {
      if (this.peer !== peer) return
      if (e.type === 'unavailable-id' || peer.destroyed || peer.disconnected || !this.channel?.open)
        this.retry()
    })
    this.watch = setTimeout(() => {
      if (!peer.open) this.retry()
    }, 12000)
  }

  dial() {
    const { id, token } = this.session
    const c = this.peer.connect('gambit-' + id, { reliable: true, metadata: { version: 1, token } })
    if (!c) return this.retry()
    this.listen(c)
  }

  listen(c) {
    const timeout = setTimeout(() => {
      if (!c.open) {
        c.close()
        if (this.session.role === 'guest') this.retry()
      }
    }, 12000)
    c.on('open', () => {
      clearTimeout(timeout)
      if (!this.peer || c.peerConnection?.connectionState === 'closed') return c.close()
      if (this.session.role === 'host') {
        if (this.session.token && this.session.token !== c.metadata.token) return c.close()
        this.session.token = c.metadata.token
      }
      const previous = this.channel
      this.channel = c
      previous?.close()
      clearTimeout(this.timer)
      this.status('connected')
    })
    c.on('data', (data) => {
      if (c === this.channel && data && typeof data === 'object') this.receive(data)
    })
    const lost = () => {
      clearTimeout(timeout)
      if (c === this.channel) {
        this.channel = null
        this.retry()
      }
    }
    c.on('close', lost)
    c.on('error', lost)
  }

  retry() {
    if (!this.peer) return
    clearTimeout(this.timer)
    if (!this.channel?.open) this.status('reconnecting')
    this.timer = setTimeout(() => {
      if (!this.peer) return
      if (this.peer.destroyed) this.open()
      else if (this.peer.disconnected) this.peer.reconnect()
      else if (!this.peer.open) {
        this.peer.destroy()
        this.open()
      } else if (this.session.role === 'guest' && !this.channel?.open) this.dial()
      else if (this.session.role === 'host' && !this.session.token) this.status('waiting')
    }, 2500)
  }

  send(data) {
    if (this.channel?.open) this.channel.send(data)
  }

  close() {
    const peer = this.peer
    this.peer = null
    this.channel = null
    clearTimeout(this.watch)
    clearTimeout(this.timer)
    peer?.destroy()
  }
}
