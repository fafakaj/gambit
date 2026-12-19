import { Relay } from './relay.js'
import { Peer } from 'peerjs'

// One host, one reserved guest seat. On reconnect the host sends a fresh snapshot.
export class Room {
  constructor(session, status, receive) {
    this.session = session
    this.status = status
    this.receive = receive
    this.sent = 0
    this.received = 0
    if (session.relay) this.fallback()
    else {
      this.armFallback()
      try {
        this.open()
      } catch {
        this.fallback()
      }
    }
  }

  armFallback() {
    clearTimeout(this.fallbackTimer)
    this.fallbackTimer = setTimeout(() => this.fallback(), this.session.role === 'host' ? 1600 : 4000)
  }

  fallback() {
    if (this.closed || this.channel?.open || this.relay) return
    const host = this.session.role === 'host'
    if (!host) this.stopDirect()
    if (!host || this.session.token) this.status('relay')
    const greet = () => {
      if (!this.relay || this.closed) return
      if (host && !this.session.token) this.status('waiting')
      this.relay.send(host ? 'ready' : 'hello')
    }
    this.greet = greet
    this.relay = new Relay(this.session, (p) => this.onRelay(p), greet)
    this.pulse = setInterval(() => {
      if (this.last && Date.now() - this.last > 20000) {
        this.last = 0
        this.status('relay')
      }
      if (!host || (this.session.token && !this.last)) greet()
    }, 5000)
    this.slow = setTimeout(() => {
      if (!this.last && (!host || (!this.relay?.active.size && !this.peer?.open))) this.status('slow')
    }, 12000)
  }

  onRelay(p) {
    if (!this.relay || this.channel?.open) return
    const host = this.session.role === 'host'
    if (!host && p.type === 'ready') return this.relay.send('hello')
    if (!p.token || (this.session.token && p.token !== this.session.token)) {
      if (host && p.type === 'hello') this.relay.send('busy', null, p.token)
      return
    }
    if (!host && p.type === 'busy') return this.receive({ type: 'busy' })
    if (host && p.type === 'hello') {
      this.session.token = p.token
      this.relay.send('ack')
    } else if (p.type === 'received' && host) {
      if (p.source === this.remote && p.data === this.sent) clearTimeout(this.resend)
      return
    } else if (p.type === 'message') {
      if (!this.last || p.source !== this.remote) return
      this.last = Date.now()
      if (!host && p.data?.type === 'state' && Number.isSafeInteger(p.data.seq)) {
        // Two independent relay paths can deliver snapshots in different orders.
        this.relay.send('received', p.data.seq)
        if (p.data.seq <= this.received) return
        this.received = p.data.seq
      }
      this.receive(p.data)
      return
    } else if (host || p.type !== 'ack') return
    const fresh = !this.last || this.remote !== p.source
    this.last = Date.now()
    if (this.remote !== p.source) this.received = 0
    this.remote = p.source
    if (fresh) {
      this.session.relay = true
      this.stopDirect()
      this.status('connected')
    }
  }

  wake() {
    // Background tabs can miss both a snapshot and all regular heartbeats.
    if (this.closed) return
    this.greet?.()
    if (this.peer?.disconnected && !this.peer.destroyed) this.retry()
  }

  stopRelay() {
    this.greet = null
    clearTimeout(this.resend)
    clearTimeout(this.fallbackTimer)
    clearTimeout(this.slow)
    clearInterval(this.pulse)
    this.relay?.close()
    this.relay = null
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
      this.stopRelay()
      this.status('connected')
    })
    c.on('data', (data) => {
      if (c === this.channel && data && typeof data === 'object') this.receive(data)
    })
    const lost = () => {
      clearTimeout(timeout)
      if (c === this.channel) {
        this.channel = null
        this.armFallback()
        this.retry()
      }
    }
    c.on('close', lost)
    c.on('error', lost)
  }

  retry() {
    if (!this.peer) return
    clearTimeout(this.timer)
    if (!this.channel?.open && !this.relay?.active.size) this.status('reconnecting')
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
    if (!this.session.relay) {
      if (this.channel?.open) this.channel.send(data)
      return
    }
    if (data.type !== 'state') return this.relay?.send('message', data)
    clearTimeout(this.resend)
    const seq = ++this.sent
    const deliver = (attempt) => {
      if (!this.last || !this.relay || seq !== this.sent) return
      this.relay.send('message', { ...data, seq, now: Date.now() })
      // Keep just the latest position pending until acknowledged or disconnected.
      this.resend = setTimeout(() => deliver(attempt + 1), attempt === 0 ? 900 : 2500)
    }
    deliver(0)
  }

  close() {
    this.closed = true
    this.stopRelay()
    this.stopDirect()
  }

  stopDirect() {
    const peer = this.peer
    this.peer = null
    this.channel = null
    clearTimeout(this.watch)
    clearTimeout(this.timer)
    peer?.destroy()
  }
}
