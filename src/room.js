// Always use the game server for online matches. Local preview can run offline.
const local = ['127.0.0.1', 'localhost'].includes(location.hostname)
const url = local ? 'ws://127.0.0.1:3795/chess' : 'wss://89.144.15.167/chess'

export class Room {
  constructor(session, status, receive) {
    this.session = session
    this.status = status
    this.receive = receive
    this.failures = 0
    this.open()
  }

  open() {
    clearTimeout(this.retry)
    if (this.closed) return
    this.status(this.failures > 2 ? 'slow' : this.failures ? 'reconnecting' : 'connecting')
    const socket = new WebSocket(url)
    this.socket = socket
    this.deadline = setTimeout(() => socket.close(), 10000)
    socket.onopen = () => {
      if (socket !== this.socket) return
      const { id, token, role, color, seconds, increment } = this.session
      this.send({ type: 'join', id, token, role, color, seconds, increment })
    }
    socket.onmessage = (event) => {
      if (this.closed || socket !== this.socket) return
      clearTimeout(this.deadline)
      const data = JSON.parse(event.data)
      if (data.type === 'state') {
        this.failures = 0
        const next = data.state.since === null ? 'waiting' : 'connected'
        if (this.current !== next) {
          this.current = next
          this.status(next)
        }
      }
      this.receive(data)
    }
    socket.onclose = () => {
      if (this.closed || socket !== this.socket) return
      clearTimeout(this.deadline)
      this.current = null
      this.failures++
      this.status(this.failures > 2 ? 'slow' : 'reconnecting')
      this.retry = setTimeout(() => this.open(), Math.min(5000, 500 * this.failures))
    }
  }

  wake() {
    if (this.closed) return
    if (this.socket.readyState >= WebSocket.CLOSING) this.open()
    else if (this.current) {
      this.send({ type: 'sync' })
      clearTimeout(this.deadline)
      this.deadline = setTimeout(() => this.socket.close(), 5000)
    }
  }

  send(data) {
    if (this.socket.readyState === WebSocket.OPEN) this.socket.send(JSON.stringify(data))
  }

  close() {
    this.closed = true
    clearTimeout(this.deadline)
    clearTimeout(this.retry)
    this.socket.close()
  }
}
