import { createHash } from 'node:crypto'
import { Match, restore, opposite } from '../src/game.js'

const fingerprint = (token) => createHash('sha256').update(token).digest('hex')
const controls = new Set(['60+0', '180+0', '180+2', '300+0', '600+0', '0+0'])
export const validId = (value) =>
  typeof value === 'string' && /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/.test(value)

export class Table {
  constructor({ color, seconds, increment, role, token }) {
    if (
      role !== 'host' ||
      !validId(token) ||
      !['w', 'b'].includes(color) ||
      !Number.isInteger(seconds) ||
      !Number.isInteger(increment) ||
      !controls.has(seconds + '+' + increment)
    )
      throw Error('Invalid settings')
    this.seats = { host: fingerprint(token), guest: null }
    this.hostColor = color
    this.round = 1
    this.again = null
    this.match = new Match(seconds, increment)
  }

  color(role) {
    return role === 'host' ? this.hostColor : opposite(this.hostColor)
  }

  join({ role, token }, now = Date.now()) {
    if (!['host', 'guest'].includes(role) || !validId(token)) return false
    const key = fingerprint(token)
    if (role === 'guest' && !this.seats.guest) {
      this.seats.guest = key
      this.match.start(now)
    }
    return this.seats[role] === key
  }

  handle(role, data, now = Date.now()) {
    if (!this.seats.guest || data.round !== this.round) return false
    if (this.match.expire(now)) return true
    if (data.type === 'again' && this.match.result) {
      if (!this.again || this.again === role) {
        this.again = role
        return true
      }
      this.hostColor = opposite(this.hostColor)
      this.round++
      this.again = null
      this.match = new Match(this.match.seconds, this.match.increment)
      this.match.start(now)
      return true
    }
    if (data.type === 'leave') return this.match.act(this.color(role), { type: 'resign' }, now)
    if (data.type !== 'action' || data.ply !== this.match.moves.length) return false
    return this.match.act(this.color(role), data.action, now)
  }

  view(role, replyTo = null) {
    return {
      type: 'state',
      protocol: 2,
      replyTo,
      state: this.match.snapshot(),
      now: Date.now(),
      color: this.color(role),
      round: this.round,
      rematch: this.again ? (this.again === role ? 'sent' : 'received') : null,
    }
  }

  record() {
    const { seats, hostColor, round, again } = this
    return { seats, hostColor, round, again, state: this.match.snapshot() }
  }

  static load({ seats, hostColor, round, again, state }) {
    return Object.assign(Object.create(Table.prototype), {
      seats,
      hostColor,
      round,
      again,
      match: restore(state),
    })
  }
}
