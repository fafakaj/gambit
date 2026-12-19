import {
  createElement,
  PawPrint,
  ArrowDownUp,
  Volume2,
  VolumeX,
  Settings,
  CircleHelp,
  Swords,
  Globe,
  Users,
  Link2,
  Copy,
  Check,
  X,
  Zap,
  Rabbit,
  Timer,
  Infinity as Infinite,
  Dices,
  Flag,
  Handshake,
  ChevronLeft,
  ChevronRight,
  ChevronsLeft,
  ChevronsRight,
  Download,
  RotateCcw,
  Plus,
  ChevronDown,
  Unplug,
  ListOrdered,
  Clock3,
} from 'lucide'
import { piece, avatar } from './art.js'

export const $ = (id) => document.getElementById(id)
const icons = {
  PawPrint,
  ArrowDownUp,
  Volume2,
  VolumeX,
  Settings,
  CircleHelp,
  Swords,
  Globe,
  Users,
  Link2,
  Copy,
  Check,
  X,
  Zap,
  Rabbit,
  Timer,
  Infinite,
  Dices,
  Flag,
  Handshake,
  ChevronLeft,
  ChevronRight,
  ChevronsLeft,
  ChevronsRight,
  Download,
  RotateCcw,
  Plus,
  ChevronDown,
  Unplug,
  ListOrdered,
  Clock3,
}
export const icon = (name) =>
  createElement(icons[name], { width: 21, height: 21, 'stroke-width': 1.9, 'aria-hidden': 'true' })
    .outerHTML
export const side = (c) => (c === 'w' ? 'Розовые' : 'Чёрные')
export const controls = [
  [60, 0, 'Zap'],
  [180, 0, 'Zap'],
  [180, 2, 'Zap'],
  [300, 0, 'Rabbit'],
  [600, 0, 'Timer'],
  [0, 0, 'Infinite'],
]
export const timeLabel = (s, i) => (i ? s / 60 + ' + ' + i : s ? s / 60 + ' мин' : 'Без часов')
export const button = (action, content, cls = '', label = '') =>
  `<button data-action="${action}" class="${cls}" ${label ? 'title="' + label + '" aria-label="' + label + '"' : ''}>${content}</button>`
const choice = (action, text, chosen) =>
  `<button data-action="${action}" aria-pressed="${chosen}">${text}</button>`
const title = (name, heading) => `<h1>${icon(name)}${heading}</h1>`

export function setup(options) {
  const { mode, control, color } = options
  return (
    title('Swords', 'Новая партия') +
    `
    <div class="tabs">
      ${choice('mode-online', icon('Globe') + 'Онлайн', mode === 'online')}
      ${choice('mode-local', icon('Users') + 'За доской', mode === 'local')}
    </div>
    <h2>Контроль времени</h2>
    <div class="choices times">${controls
      .map(([s, i, img], index) =>
        choice('time-' + index, icon(img) + timeLabel(s, i), index === control),
      )
      .join('')}</div>
    <h2>${mode === 'online' ? 'Играть за' : 'Снизу на доске'}</h2>
    <div class="choices colors">${['w', 'random', 'b']
      .map((c) =>
        choice(
          'color-' + c,
          c === 'random' ? icon('Dices') + 'Случайно' : piece('k', c) + side(c),
          c === color,
        ),
      )
      .join('')}</div>
    ${button('start', mode === 'online' ? icon('Link2') + 'Создать ссылку' : icon('Swords') + 'Начать партию', 'primary')}
    <p class="hint">${mode === 'online' ? 'Отправьте ссылку другу, чтобы начать игру' : 'Играйте вдвоём на одном устройстве'}</p>`
  )
}

const reasons = {
  mate: 'Мат',
  stalemate: 'Пат',
  material: 'Недостаточно материала',
  repetition: 'Троекратное повторение',
  fifty: 'Правило 50 ходов',
  resign: 'Соперник сдался',
  agreement: 'По соглашению',
  timeout: 'Время вышло',
  timeoutDraw: 'Время вышло, материала для мата нет',
}

export function gamePanel(match, session, position, connected, rematch, confirming) {
  const { chess, result, moves, offer } = match
  const local = session.role === 'local'
  const color = session.color
  let heading = side(chess.turn()) + ' ходят'
  if (!local) heading = color === chess.turn() ? 'Ваш ход' : 'Ход соперника'
  if (result) heading = result.winner ? 'Победили ' + side(result.winner).toLowerCase() : 'Ничья'
  const history = match.details.map((m) => m.san)
  let rows = ''
  for (let i = 0; i < history.length; i += 2) {
    rows +=
      '<div><span>' +
      (i / 2 + 1) +
      '.</span>' +
      [i, i + 1]
        .filter((j) => history[j])
        .map((j) => button('ply-' + (j + 1), history[j], position === j + 1 ? 'current' : ''))
        .join('') +
      '</div>'
  }
  let info = local ? 'За одной доской' : connected ? 'Онлайн' : 'Восстанавливаем связь…'
  if (result)
    info =
      result.reason === 'resign'
        ? (result.winner === 'w' ? 'Чёрные' : 'Розовые') + ' сдались'
        : reasons[result.reason]
  else if (chess.inCheck()) info += ' · Шах'
  if (confirming) info = 'Отправляем ход…'
  let actions = ''
  if (result) {
    actions =
      button(
        'again',
        icon('RotateCcw') +
          (rematch === 'sent' ? 'Ждём ответа…' : rematch === 'received' ? 'Принять реванш' : 'Реванш'),
        'primary',
      ) + button('leave', icon('Plus') + 'Новая партия', 'secondary')
  } else if (offer && (local || offer !== color)) {
    actions =
      '<p>' +
      side(offer) +
      ' предлагают ничью</p><div class="actions">' +
      button('accept', 'Принять') +
      button('decline', 'Отклонить') +
      '</div>'
  } else {
    actions =
      '<div class="actions">' +
      button('offer', icon('Handshake') + (offer ? 'Предложено' : 'Ничья')) +
      button('resign', icon('Flag') + 'Сдаться') +
      '</div>'
  }
  return (
    title('Swords', heading) +
    `<div class="game-info">${info} · ${timeLabel(match.seconds, match.increment)}</div>
    <div class="moves-head"><h2>${icon('ListOrdered')}Ходы</h2>${button('pgn', icon('Download'), 'icon', 'Скачать PGN')}</div>
    <div class="history">${rows || '<p>Здесь появятся ходы партии</p>'}</div>
    <div class="steps">${[
      ['ChevronsLeft', 0, 'Начало'],
      ['ChevronLeft', Math.max(0, position - 1), 'Назад'],
      ['ChevronRight', Math.min(moves.length, position + 1), 'Вперёд'],
      ['ChevronsRight', moves.length, 'Конец'],
    ]
      .map(([img, i, label]) => button('ply-' + i, icon(img), 'icon', label))
      .join('')}</div>
    ${actions}${!result ? button('leave', 'Выйти из партии', 'subtle') : ''}`
  )
}

export function player(color, name, details) {
  const captures = details
    .filter((m) => m.captured && m.color === color)
    .map((m) => piece(m.captured, color === 'w' ? 'b' : 'w'))
    .join('')
  return `${avatar(color)}<div class="identity"><strong>${name}</strong><div class="captures">${captures}</div></div>
    <div class="clock" id="clock-${color}">${icon('Clock3')}<span></span></div>`
}

let timeout
export function toast(text) {
  $('toast').textContent = text
  clearTimeout(timeout)
  timeout = setTimeout(() => ($('toast').textContent = ''), 3200)
}

export function dialog(heading, body, callback) {
  const modal = $('modal')
  modal.innerHTML =
    '<div class="dialog-title"><h2>' +
    heading +
    '</h2>' +
    button('close', icon('X'), 'icon', 'Закрыть') +
    '</div>' +
    body
  modal.onclick = (e) => {
    const action = e.target.closest('button')?.dataset.action
    if (!action) return
    modal.close()
    if (action !== 'close') callback?.(action)
  }
  modal.showModal()
}
