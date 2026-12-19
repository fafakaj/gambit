import test from 'node:test'
import assert from 'node:assert/strict'
import { Table } from '../server/table.js'

const host = { role: 'host', token: crypto.randomUUID(), color: 'b', seconds: 60, increment: 0 }
const guest = { role: 'guest', token: crypto.randomUUID() }
const move = (ply, move) => ({ type: 'action', round: 1, ply, action: { type: 'move', move } })

test('Only seat owners can reconnect. The server checks turn, ply and moves.', () => {
  const table = new Table(host)
  assert.equal(table.match.since, null)
  assert.ok(table.join(host, 200))
  assert.equal(table.join({ ...host, token: guest.token }, 250), false)
  assert.ok(table.join(guest, 1000))
  assert.equal(table.join({ ...guest, token: crypto.randomUUID() }, 1500), false)
  assert.equal(table.handle('host', move(0, 'e2e4'), 2000), false)
  assert.equal(table.handle('guest', move(0, 'e2e5'), 2000), false)
  assert.ok(table.handle('guest', move(0, 'e2e4'), 3000))
  assert.equal(table.handle('guest', move(0, 'e2e4'), 4000), false)
  assert.equal(table.match.left.w, 58000)
  const json = JSON.stringify(table.record())
  assert.ok(!json.includes(host.token) && !json.includes(guest.token))
  const reloaded = Table.load(JSON.parse(json))
  assert.ok(reloaded.join(host, 5000))
  assert.equal(reloaded.match.time('b', 6500), 56500)
  assert.ok(reloaded.handle('host', move(1, 'e7e5'), 7000))
  assert.deepEqual(reloaded.match.moves, ['e2e4', 'e7e5'])
})

test('Clock runs without a browser. Two players must agree to a rematch.', () => {
  const table = new Table(host)
  table.join(guest, 1000)
  assert.equal(table.handle('guest', move(0, 'a2a3'), 61001), true)
  assert.deepEqual(table.match.result, { reason: 'timeout', winner: 'b' })
  assert.deepEqual(table.match.moves, [])
  table.handle('guest', { type: 'again', round: 1 }, 62000)
  table.handle('guest', { type: 'again', round: 1 }, 63000)
  assert.equal(table.round, 1)
  assert.ok(table.handle('host', { type: 'again', round: 1 }, 64000))
  assert.equal(table.round, 2)
  assert.equal(table.color('host'), 'w')
  assert.equal(table.handle('host', move(0, 'e2e4'), 65000), false)
  assert.equal(table.match.time('w', 65000), 59000)
})

test('Server does not accept a client snapshot or a move before joining', () => {
  const table = new Table(host)
  assert.equal(table.handle('host', move(0, 'a2a3'), 100), false)
  table.join(guest, 200)
  assert.equal(table.handle('host', { type: 'state', state: { moves: ['e2e4'] } }, 300), false)
  assert.equal(table.match.moves.length, 0)
  assert.throws(() => new Table({ ...host, seconds: -10 }))
})
