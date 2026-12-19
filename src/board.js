import { piece } from './art.js'

const labels = { p: 'Пешка', n: 'Конь', b: 'Слон', r: 'Ладья', q: 'Ферзь', k: 'Король' }
const files = 'abcdefgh'

export class Board {
  constructor(node, play, promote) {
    this.node = node
    this.play = play
    this.promote = promote
    node.addEventListener('pointerdown', (e) => this.down(e))
    node.addEventListener('pointermove', (e) => this.move(e))
    node.addEventListener('pointerup', (e) => this.up(e))
    node.addEventListener('pointercancel', () => this.cancel())
    node.addEventListener('click', (e) => {
      if (e.detail === 0 && e.target.dataset.square) this.choose(e.target.dataset.square)
    })
    node.addEventListener('keydown', (e) => {
      const delta = { ArrowDown: 8, ArrowUp: -8, ArrowLeft: -1, ArrowRight: 1 }[e.key]
      if (!delta) return
      e.preventDefault()
      const i = Array.from(node.children).indexOf(e.target)
      node.children[i + delta]?.focus()
    })
  }

  show(chess, flipped, enabled) {
    this.cancel()
    this.chess = chess
    this.enabled = enabled
    this.selected = null
    const checked = chess.inCheck()
    const last = chess.history({ verbose: true }).at(-1)
    const cells = []
    for (let i = 0; i < 64; i++) {
      const index = flipped ? 63 - i : i
      const x = index % 8,
        y = Math.floor(index / 8)
      const square = files[x] + (8 - y)
      const p = chess.get(square)
      const name = p ? labels[p.type] + (p.color === 'w' ? ' белых' : ' чёрных') : ''
      const classes = ['cell', (x + y) % 2 ? 'dark' : 'light']
      if (last && [last.from, last.to].includes(square)) classes.push('last')
      if (checked && p?.type === 'k' && p.color === chess.turn()) classes.push('check')
      if (enabled && p?.color === chess.turn()) classes.push('movable')
      cells.push(`<button class="${classes.join(' ')}" data-square="${square}" aria-label="${square} ${name}">
        ${p ? piece(p.type, p.color) : ''}${i % 8 === 0 ? '<span class="rank">' + square[1] + '</span>' : ''}
        ${i >= 56 ? '<span class="file">' + square[0] + '</span>' : ''}</button>`)
    }
    const focus = document.activeElement?.dataset.square
    this.node.innerHTML = cells.join('')
    if (focus) this.cell(focus)?.focus({ preventScroll: true })
  }

  cell(square) {
    return this.node.querySelector('[data-square="' + square + '"]')
  }

  select(square) {
    this.node
      .querySelectorAll('.chosen,.target,.capture')
      .forEach((cell) => cell.classList.remove('chosen', 'target', 'capture'))
    this.selected = square
    if (!square) return
    this.cell(square).classList.add('chosen')
    for (const move of this.chess.moves({ square, verbose: true })) {
      this.cell(move.to).classList.add(move.captured ? 'capture' : 'target')
    }
  }

  choose(square) {
    if (!this.enabled) return
    if (this.selected && this.selected !== square) {
      const move = this.chess
        .moves({ square: this.selected, verbose: true })
        .find((m) => m.to === square)
      if (move) {
        this.select(null)
        const code = move.from + move.to
        if (move.promotion) this.promote(move.color, (type) => this.play(code + type))
        else this.play(code)
        return
      }
    }
    this.select(
      this.selected !== square && this.chess.get(square)?.color === this.chess.turn() ? square : null,
    )
  }

  down(e) {
    if (!this.enabled || !e.isPrimary || e.button !== 0) return
    const cell = e.target.closest('.cell')
    if (!cell) return
    const square = cell.dataset.square
    if (!cell.classList.contains('movable')) return this.choose(square)
    this.node.setPointerCapture(e.pointerId)
    this.drag = { x: e.clientX, y: e.clientY, square, cell, wasSelected: this.selected === square }
    this.select(square)
  }

  move(e) {
    const d = this.drag
    if (!d || !e.isPrimary || (Math.hypot(e.clientX - d.x, e.clientY - d.y) < 5 && !d.ghost)) return
    if (!d.ghost) {
      d.ghost = d.cell.querySelector('svg').cloneNode(true)
      d.ghost.classList.add('ghost')
      d.ghost.style.width = d.cell.offsetWidth + 'px'
      document.body.append(d.ghost)
      d.cell.classList.add('dragging')
    }
    d.ghost.style.transform = 'translate(' + e.clientX + 'px,' + e.clientY + 'px) translate(-50%,-50%)'
  }

  cancel() {
    this.drag?.ghost?.remove()
    this.drag?.cell.classList.remove('dragging')
    this.drag = null
  }

  up(e) {
    const d = this.drag
    if (!d || !e.isPrimary) return
    const target = document.elementFromPoint(e.clientX, e.clientY)?.closest('.cell')?.dataset.square
    this.cancel()
    if (d.ghost && target && target !== d.square) this.choose(target)
    else if (!target || (!d.ghost && d.wasSelected)) this.select(null)
  }
}
