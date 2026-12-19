import { Chess } from 'chess.js'

export const opposite = (color) => (color === 'w' ? 'b' : 'w')

export function outcome(chess) {
  if (chess.isCheckmate()) return { reason: 'mate', winner: opposite(chess.turn()) }
  if (chess.isStalemate()) return { reason: 'stalemate', winner: null }
  if (chess.isInsufficientMaterial()) return { reason: 'material', winner: null }
  if (chess.isThreefoldRepetition()) return { reason: 'repetition', winner: null }
  if (chess.isDrawByFiftyMoves()) return { reason: 'fifty', winner: null }
  return null
}

function apply(chess, move) {
  if (typeof move !== 'string' || !/^[a-h][1-8][a-h][1-8][qrbn]?$/.test(move)) return false
  const from = move.slice(0, 2),
    to = move.slice(2, 4),
    promotion = move[4]
  if (
    !chess.moves({ square: from, verbose: true }).some((m) => m.to === to && m.promotion === promotion)
  )
    return false
  return chess.move({ from, to, promotion })
}

export class Match {
  constructor(seconds = 0, increment = 0) {
    this.chess = new Chess()
    this.moves = []
    this.details = []
    this.seconds = seconds
    this.increment = increment
    this.left = { w: seconds * 1000, b: seconds * 1000 }
    this.since = null
    this.result = null
    this.offer = null
  }

  start(now = Date.now()) {
    if (!this.result && this.since === null) this.since = now
  }

  time(color, now = Date.now()) {
    const running = this.seconds && !this.result && this.since !== null && this.chess.turn() === color
    return Math.max(0, this.left[color] - (running ? Math.max(0, now - this.since) : 0))
  }

  finish(reason, winner, now) {
    const turn = this.chess.turn()
    this.left[turn] = this.time(turn, now)
    this.offer = null
    this.result = { reason, winner }
    return true
  }

  expire(now = Date.now()) {
    const turn = this.chess.turn()
    if (!this.seconds || this.result || this.time(turn, now) > 0) return false
    const other = opposite(turn)
    const pieces = this.chess
      .board()
      .flat()
      .filter((p) => p && p.color === other && p.type !== 'k')
    const canWin = pieces.length > 1 || pieces.some((p) => 'prq'.includes(p.type))
    return this.finish(canWin ? 'timeout' : 'timeoutDraw', canWin ? other : null, now)
  }

  act(color, action, now = Date.now()) {
    if (!action || !['w', 'b'].includes(color) || this.result || this.expire(now)) return false
    switch (action.type) {
      case 'resign':
        return this.finish('resign', opposite(color), now)
      case 'offer':
        if (this.offer) return false
        this.offer = color
        return true
      case 'accept':
        return this.offer === opposite(color) && this.finish('agreement', null, now)
      case 'decline':
        if (this.offer !== opposite(color)) return false
        this.offer = null
        return true
      case 'move': {
        if (color !== this.chess.turn()) return false
        const remaining = this.time(color, now)
        const detail = apply(this.chess, action.move)
        if (!detail) return false
        this.details.push(detail)
        this.moves.push(action.move)
        if (this.offer !== color) this.offer = null
        this.left[color] = remaining + this.increment * 1000
        this.since = now
        this.result = outcome(this.chess)
        if (this.result) this.offer = null
        return true
      }
      default:
        return false
    }
  }

  snapshot() {
    const { seconds, increment, left, since, result, offer, moves } = this
    return { seconds, increment, left: { ...left }, since, result, offer, moves: [...moves] }
  }
}

// Reuse a verified prefix only for a confirmation or a single new move.
export function restore(state, current = null) {
  const { seconds, increment, left, since, result, offer, moves } = state
  const number = (n) => Number.isSafeInteger(n) && n >= 0
  if (
    !number(seconds) ||
    !number(increment) ||
    !number(left.w) ||
    !number(left.b) ||
    !(since === null || number(since)) ||
    ![null, 'w', 'b'].includes(offer) ||
    !Array.isArray(moves) ||
    moves.length > 12000
  )
    throw Error('Invalid state')
  const reuse =
    current &&
    current.seconds === seconds &&
    current.increment === increment &&
    moves.length <= current.moves.length + 1 &&
    current.moves.every((m, i) => moves[i] === m)
  const match = reuse ? current : new Match(seconds, increment)
  for (const move of moves.slice(match.moves.length)) {
    const detail = apply(match.chess, move)
    if (!detail) throw Error('Invalid move')
    match.details.push(detail)
  }
  Object.assign(match, { moves: [...moves], left: { ...left }, since, result, offer })
  return match
}
