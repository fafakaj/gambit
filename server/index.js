import http from 'node:http'
import {
  mkdirSync,
  readFileSync,
  writeFileSync,
  renameSync,
  readdirSync,
  statSync,
  unlinkSync,
} from 'node:fs'
import { join } from 'node:path'
import { WebSocketServer, WebSocket } from 'ws'
import { Table, validId } from './table.js'

const origin = process.env.GAME_ORIGIN || 'http://localhost:4179'
const dir = process.env.GAME_DIR || '.games'
const port = Number(process.env.PORT || 3795)
mkdirSync(dir, { recursive: true, mode: 0o700 })
const games = new Map()
const files = new Set(
  readdirSync(dir)
    .filter((f) => f.endsWith('.json') && validId(f.slice(0, -5)))
    .map((f) => f.slice(0, -5)),
)
const file = (id) => join(dir, id + '.json')
const httpServer = http.createServer((req, res) => {
  if (req.url !== '/health') {
    res.writeHead(404)
    res.end()
    return
  }
  res.writeHead(200, { 'Content-Type': 'text/plain', 'Cache-Control': 'no-store' })
  res.end('ok\n')
})
const sockets = new WebSocketServer({ noServer: true, maxPayload: 2048, perMessageDeflate: false })
httpServer.on('upgrade', (req, socket, head) => {
  if (req.url !== '/chess' || req.headers.origin !== origin || sockets.clients.size >= 300) {
    socket.end('HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n')
    return
  }
  sockets.handleUpgrade(req, socket, head, (ws) => sockets.emit('connection', ws))
})

function save(game) {
  const target = file(game.id)
  writeFileSync(target + '.tmp', JSON.stringify(game.table.record()), { mode: 0o600 })
  renameSync(target + '.tmp', target)
  files.add(game.id)
}

function send(ws, data) {
  if (ws.readyState !== WebSocket.OPEN) return
  if (ws.bufferedAmount > 256 * 1024) return ws.terminate()
  ws.send(JSON.stringify(data))
}

function broadcast(game, replyTo) {
  for (const [role, client] of game.players) send(client, game.table.view(role, replyTo))
}

function update(game, replyTo) {
  save(game)
  broadcast(game, replyTo)
  schedule(game)
}

// Absolute timestamps keep the clock running across restarts and disconnected tabs.
function schedule(game) {
  clearTimeout(game.timer)
  const m = game.table.match
  if (m.since === null || !m.seconds || m.result || !game.players.size) return
  game.timer = setTimeout(
    () => {
      if (m.expire()) update(game)
      else schedule(game)
    },
    m.time(m.chess.turn()) + 1,
  )
}

function refuse(ws, reason) {
  send(ws, { type: reason })
  ws.close(4003, reason)
}

function enter(ws, data) {
  const { id, role, token } = data
  if (data.type !== 'join' || !validId(id) || !validId(token) || !['guest', 'host'].includes(role))
    return refuse(ws, 'invalid')
  let game = games.get(id)
  if (!game) {
    let table
    if (files.has(id)) table = Table.load(JSON.parse(readFileSync(file(id), 'utf8')))
    else {
      if (role !== 'host') return refuse(ws, 'missing')
      if (files.size >= 2000) return refuse(ws, 'full')
      table = new Table(data)
    }
    game = { id, table, players: new Map() }
  }
  if (!game.table.join({ role, token })) return refuse(ws, 'busy')
  const previous = game.players.get(role)
  if (previous) refuse(previous, 'replaced')
  games.set(id, game)
  game.players.set(role, ws)
  ws.game = game
  ws.role = role
  game.table.match.expire()
  update(game)
}

sockets.on('connection', (ws) => {
  ws.alive = true
  const joinDeadline = setTimeout(() => {
    if (!ws.game) ws.terminate()
  }, 10000)
  let windowStart = Date.now(),
    count = 0
  ws.on('pong', () => {
    ws.alive = true
  })
  ws.on('error', () => ws.terminate())
  ws.on('close', () => {
    clearTimeout(joinDeadline)
    const game = ws.game
    if (!game || game.players.get(ws.role) !== ws) return
    game.players.delete(ws.role)
    if (!game.players.size) {
      clearTimeout(game.timer)
      games.delete(game.id)
    }
  })
  ws.on('message', (bytes, binary) => {
    if (binary || ws.readyState !== WebSocket.OPEN) return ws.close(1003)
    const now = Date.now()
    if (now - windowStart >= 1000) {
      windowStart = now
      count = 0
    }
    if (++count > 15) return ws.close(1008)
    try {
      const data = JSON.parse(bytes.toString())
      if (!data || typeof data !== 'object') return refuse(ws, 'invalid')
      if (!ws.game) return enter(ws, data)
      const { game, role } = ws
      if (game.players.get(role) !== ws) return
      if (data.type === 'cancel' && role === 'host' && !game.table.seats.guest) {
        files.delete(game.id)
        unlinkSync(file(game.id))
        games.delete(game.id)
        game.players.clear()
        return ws.close()
      }
      const replyTo = validId(data.id) ? data.id : null
      if (game.table.handle(role, data, now)) update(game, replyTo)
      else send(ws, game.table.view(role, replyTo))
    } catch (err) {
      if (err.code) console.error('Storage error', err.code)
      refuse(ws, 'invalid')
    }
  })
})

setInterval(() => {
  for (const ws of sockets.clients) {
    if (!ws.alive) {
      ws.terminate()
      continue
    }
    ws.alive = false
    ws.ping()
  }
}, 20000).unref()

function cleanup() {
  for (const id of files) {
    if (games.has(id)) continue
    const target = file(id)
    if (Date.now() - statSync(target).mtimeMs > 86400000) {
      unlinkSync(target)
      files.delete(id)
    }
  }
}
cleanup()
setInterval(cleanup, 3600000).unref()
httpServer.listen(port, '127.0.0.1', () => console.log('Gambit listening on loopback', port))
