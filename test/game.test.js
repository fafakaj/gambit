import test from 'node:test'
import assert from 'node:assert/strict'
import { Chess } from 'chess.js'
import { Match, restore, opposite, outcome } from '../src/game.js'

function play(match, ...moves) {
  for (const move of moves) assert.ok(match.act(match.chess.turn(), { type: 'move', move }, 1000), move)
}

test('rejects illegal moves, out-of-turn play and moving into check', () => {
  const g = new Match()
  assert.equal(g.act('b', { type: 'move', move: 'e2e4' }), false)
  assert.equal(g.act('w', { type: 'move', move: 'e2e5' }), false)
  play(g, 'e2e4', 'd7d5', 'f1b5')
  assert.equal(g.chess.inCheck(), true)
  assert.equal(g.act('b', { type: 'move', move: 'a7a6' }), false)
})

test('king-side castling and en passant survive replay', () => {
  const g = new Match()
  play(g, 'e2e4', 'a7a6', 'e4e5', 'd7d5', 'e5d6', 'e7d6', 'g1f3', 'b8c6', 'f1e2', 'g8f6', 'e1g1')
  const copy = restore(JSON.parse(JSON.stringify(g.snapshot())))
  assert.equal(copy.chess.fen(), g.chess.fen())
  assert.equal(copy.chess.get('f1').type, 'r')
  assert.equal(copy.chess.history()[4], 'exd6')
})

test('promotion requires a legal piece and allows underpromotion', () => {
  const g = new Match()
  play(g, 'a2a4', 'h7h5', 'a4a5', 'h5h4', 'a5a6', 'h4h3', 'a6b7', 'h3g2')
  assert.equal(g.act('w', { type: 'move', move: 'b7a8' }), false)
  play(g, 'b7a8n')
  assert.equal(g.chess.get('a8').type, 'n')
})

test('mate ends play', () => {
  const g = new Match()
  play(g, 'f2f3', 'e7e5', 'g2g4', 'd8h4')
  assert.deepEqual(g.result, { reason: 'mate', winner: 'b' })
  assert.equal(g.act('w', { type: 'resign' }), false)
})

test('threefold repetition includes the initial position', () => {
  const g = new Match()
  const cycle = ['g1f3', 'g8f6', 'f3g1', 'f6g8']
  play(g, ...cycle, ...cycle)
  assert.equal(g.result.reason, 'repetition')
})

test('only opponent may accept a draw and the next move declines it', () => {
  const g = new Match()
  assert.ok(g.act('w', { type: 'offer' }))
  assert.equal(g.act('w', { type: 'accept' }), false)
  play(g, 'e2e4', 'e7e5')
  assert.equal(g.offer, null)
  g.act('w', { type: 'offer' })
  assert.ok(g.act('b', { type: 'accept' }))
  assert.deepEqual(g.result, { reason: 'agreement', winner: null })
})

test('clocks wait for start, apply increment once and cannot be revived after flag', () => {
  const g = new Match(60, 2)
  assert.equal(g.time('w', 9000), 60000)
  g.start(10000)
  assert.ok(g.act('w', { type: 'move', move: 'e2e4' }, 13000))
  assert.equal(g.time('w', 15000), 59000)
  assert.equal(g.time('b', 15000), 58000)
  const copy = restore(g.snapshot())
  copy.start(18000)
  assert.equal(copy.act('b', { type: 'move', move: 'a7a6' }, 73000), false)
  assert.deepEqual(copy.result, { reason: 'timeout', winner: opposite('b') })
  assert.equal(copy.time('b', 90000), 0)
})

test('stalemate, bare kings and the 50 move rule end games', () => {
  for (const [fen, reason] of [
    ['7k/5Q2/6K1/8/8/8/8/8 b - - 0 1', 'stalemate'],
    ['7k/8/6K1/8/8/8/8/8 w - - 0 1', 'material'],
    ['7k/8/6K1/8/8/8/R7/8 w - - 100 51', 'fifty'],
  ])
    assert.deepEqual(outcome(new Chess(fen)), { reason, winner: null })
})

test('king cannot castle through an attacked square', () => {
  const g = new Match()
  g.chess.load('4kr2/8/8/8/8/8/8/4K2R w K - 0 1')
  assert.equal(g.act('w', { type: 'move', move: 'e1g1' }), false)
})

test('flag against a bare king results in a draw', () => {
  const g = new Match(60)
  g.chess.load('4k3/8/8/8/8/8/8/4K2R w - - 0 1')
  g.start(0)
  assert.ok(g.expire(60000))
  assert.deepEqual(g.result, { reason: 'timeoutDraw', winner: null })
})

test('reject inconsistent history and forged moves', () => {
  const g = new Match()
  assert.throws(() => restore({ ...g.snapshot(), moves: ['e2e5'] }))
  assert.equal(g.act('w', { type: 'move', move: 'e2e4q' }), false)
  assert.equal(g.act('w', { type: 'move', move: 'e2e4junk' }), false)
})

test('confirmed moves reuse the board, preserve captures and reject invalid updates', () => {
  const g = new Match()
  play(g, 'e2e4', 'd7d5')
  const before = g.snapshot()
  const chess = g.chess
  const confirmed = restore(before, g)
  assert.equal(confirmed.chess, chess)
  const next = restore({ ...before, moves: [...before.moves, 'e4d5'] }, confirmed)
  assert.equal(next.chess, chess)
  assert.equal(next.details.at(-1).captured, 'p')
  assert.deepEqual(
    next.details.map((m) => m.san),
    ['e4', 'd5', 'exd5'],
  )
  assert.throws(() => restore({ ...next.snapshot(), moves: [...next.moves, 'a1a8'] }, next))
  assert.equal(next.chess.history().length, 3)
  const rejected = restore(before, next)
  assert.equal(rejected.chess.get('d5').color, 'b')
  assert.equal(rejected.details.length, 2)
})
