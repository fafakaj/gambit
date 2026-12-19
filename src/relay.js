import Paho from 'paho-mqtt'

// Relays carry transient encrypted messages. The invite stays in the URL fragment.
const brokers = ['wss://broker.emqx.io:8084/mqtt', 'wss://broker.hivemq.com:8884/mqtt']
const utf8 = new TextEncoder()
const decoder = new TextDecoder()

export class Relay {
  constructor(session, onPacket, onReady) {
    this.session = session
    this.onPacket = onPacket
    this.onReady = onReady
    this.clients = new Set()
    this.active = new Set()
    this.seen = new Set()
    this.id = crypto.randomUUID()
    this.queue = Promise.resolve()
    this.incoming = Promise.resolve()
    this.start().catch(() => this.close())
  }

  async start() {
    const hash = (label) => crypto.subtle.digest('SHA-256', utf8.encode(label + this.session.id))
    const topic = new Uint8Array(await hash('gambit/topic/'))
    this.topic = 'gambit/v2/' + Array.from(topic, (n) => n.toString(16).padStart(2, '0')).join('')
    this.key = await crypto.subtle.importKey('raw', await hash('gambit/messages/'), 'AES-GCM', false, [
      'encrypt',
      'decrypt',
    ])
    if (!this.closed) brokers.forEach((url) => this.connect(url))
  }

  connect(url) {
    if (this.closed) return
    const client = new Paho.Client(url, crypto.randomUUID().slice(0, 22))
    this.clients.add(client)
    const retry = () => {
      if (!this.clients.delete(client)) return
      this.active.delete(client)
      if (!this.closed) setTimeout(() => this.connect(url), 4500)
    }
    client.onConnectionLost = retry
    client.onMessageArrived = (msg) => {
      if (msg.retained || msg.payloadBytes.length > 128000) return
      this.incoming = this.incoming.then(() => this.read(msg.payloadBytes)).catch(() => {})
    }
    client.connect({
      timeout: 7,
      keepAliveInterval: 20,
      mqttVersion: 4,
      onFailure: retry,
      onSuccess: () => {
        if (this.closed) return client.disconnect()
        client.subscribe(this.topic, {
          onSuccess: () => {
            if (this.closed) return
            this.active.add(client)
            this.onReady()
          },
          onFailure: () => client.disconnect(),
        })
      },
    })
  }

  async read(bytes) {
    const iv = bytes.slice(0, 12)
    const raw = await crypto.subtle.decrypt({ name: 'AES-GCM', iv }, this.key, bytes.slice(12))
    const packet = JSON.parse(decoder.decode(raw))
    if (this.closed || packet.role === this.session.role || this.seen.has(packet.id)) return
    this.seen.add(packet.id)
    if (this.seen.size > 1024) this.seen.delete(this.seen.values().next().value)
    this.onPacket(packet)
  }

  send(type, data, token = this.session.token) {
    if (!this.active.size || this.closed) return
    const packet = {
      type,
      token,
      data,
      role: this.session.role,
      source: this.id,
      id: crypto.randomUUID(),
    }
    this.queue = this.queue
      .then(async () => {
        const iv = crypto.getRandomValues(new Uint8Array(12))
        const encrypted = await crypto.subtle.encrypt(
          { name: 'AES-GCM', iv },
          this.key,
          utf8.encode(JSON.stringify(packet)),
        )
        const bytes = new Uint8Array(12 + encrypted.byteLength)
        bytes.set(iv)
        bytes.set(new Uint8Array(encrypted), 12)
        for (const client of this.active) {
          if (client.isConnected()) client.send(this.topic, bytes, 0, false)
        }
      })
      .catch(() => {})
  }

  close() {
    this.closed = true
    for (const c of this.clients) if (c.isConnected()) c.disconnect()
    this.active.clear()
    this.clients.clear()
  }
}
