import '@fontsource-variable/manrope'
import './style.css'
import { Match, restore, opposite } from './game.js'
import { Room } from './room.js'
import { Board } from './board.js'
import { piece, guide, roles } from './art.js'
import {
  $,
  icon,
  side,
  controls,
  timeLabel,
  button,
  setup,
  gamePanel,
  player,
  toast,
  dialog,
} from './ui.js'

const options = { mode: 'online', control: 4, color: 'random' }
const invitation = location.hash.match(/^#game=([a-f0-9-]{36})$/)?.[1]
let session,
  room,
  status,
  match = new Match(),
  flipped = false,
  review = null,
  rematch = null
let pending = null

function clearPending() {
  if (!pending) return
  clearTimeout(pending.timer)
  pending = null
}

// The host checks both the round and ply, so a retried move cannot apply twice.
function sendMove(packet) {
  clearTimeout(pending.timer)
  room.send(packet)
  pending.timer = setTimeout(() => {
    if (pending?.packet === packet && status === 'connected') sendMove(packet)
  }, 1500)
}
let sound = localStorage.getItem('gambit.sound') !== 'off'
let audio
const board = new Board(
  $('board'),
  (move) => action({ type: 'move', move }),
  (color, choose) => {
    dialog(
      'Превращение пешки',
      '<div class="promotions">' +
        ['q', 'r', 'b', 'n']
          .map((type) =>
            button(
              type,
              piece(type, color) + '<span>' + roles[type][0] + '</span>',
              '',
              roles[type].join(' · '),
            ),
          )
          .join('') +
        '</div>',
      choose,
    )
  },
)

function playSound() {
  if (!sound || !audio) return
  const osc = audio.createOscillator(),
    gain = audio.createGain()
  const t = audio.currentTime
  osc.frequency.value = match.chess.inCheck() ? 750 : 360
  osc.frequency.exponentialRampToValueAtTime(110, t + 0.09)
  gain.gain.value = 0.16
  gain.gain.exponentialRampToValueAtTime(0.001, t + 0.12)
  osc.connect(gain).connect(audio.destination)
  osc.start()
  osc.stop(t + 0.13)
}
document.addEventListener('pointerdown', () => {
  if (sound && window.AudioContext) {
    audio ??= new AudioContext()
    if (audio.state === 'suspended') audio.resume()
  }
})
function soundButton() {
  $('sound').innerHTML = icon(sound ? 'Volume2' : 'VolumeX')
  $('sound').title = sound ? 'Выключить звук' : 'Включить звук'
  $('sound').setAttribute('aria-label', $('sound').title)
}
soundButton()
$('sound').onclick = () => {
  sound = !sound
  localStorage.setItem('gambit.sound', sound ? 'on' : 'off')
  soundButton()
}
for (const [id, image] of [
  ['guide', 'PawPrint'],
  ['flip', 'ArrowDownUp'],
  ['settings', 'Settings'],
  ['help', 'CircleHelp'],
]) {
  $(id).innerHTML = icon(image)
  $(id).setAttribute('aria-label', $(id).title)
}
$('guide').onclick = () => dialog('Фигуры', guide())
$('flip').onclick = () => {
  flipped = !flipped
  render()
}
$('help').onclick = () =>
  dialog(
    'Как играть',
    `
  <p>Выберите время и цвет. Нажмите «Создать ссылку» и отправьте её другу. Оставьте вкладку открытой. Часы пойдут, когда друг присоединится.</p>
  <p>В режиме «За доской» оба игрока ходят на одном устройстве. Чтобы сразу начать такую партию с выбранным временем, сделайте ход на стартовой доске.</p>
  <p>Перетащите фигуру или нажмите на неё и на нужное поле. С клавиатуры используйте стрелки и Enter. Историю можно листать кнопками под ходами.</p>
  <p>Держите игру на экране. Браузер может приостановить свёрнутую вкладку. При возвращении игра сверит позицию. Часы продолжают идти.</p>`,
  )
function preferences() {
  for (const key of ['coords', 'hints'])
    document.body.classList.toggle('no-' + key, localStorage.getItem('gambit.' + key) === 'off')
}
preferences()
$('settings').onclick = () => {
  dialog(
    'Настройки доски',
    [
      ['coords', 'Координаты'],
      ['hints', 'Подсказки ходов'],
    ]
      .map(
        ([key, title]) =>
          `<label>${title}<input type="checkbox" name="${key}" ${document.body.classList.contains('no-' + key) ? '' : 'checked'}></label>`,
      )
      .join(''),
  )
  $('modal').onchange = (e) => {
    localStorage.setItem('gambit.' + e.target.name, e.target.checked ? 'on' : 'off')
    preferences()
  }
}

function save() {
  if (session)
    sessionStorage.setItem(
      'gambit.game',
      JSON.stringify({ session, state: pending?.before ?? match.snapshot(), flipped }),
    )
}
function home() {
  room?.close()
  room = null
  session = null
  sessionStorage.removeItem('gambit.game')
  history.replaceState(null, '', location.pathname)
  match = new Match()
  flipped = false
  clearPending()
  review = rematch = null
  render()
}

function connect() {
  const currentSession = session
  room = new Room(
    session,
    (next) => {
      if (currentSession !== session) return
      status = next
      if (!pending?.before) clearPending()
      if (status === 'connected' && pending?.before) sendMove(pending.packet)
      if (status === 'connected' && session.role === 'host') {
        match.start()
        publish()
      }
      render()
    },
    (data) => {
      if (currentSession === session) receive(data)
    },
  )
}

function start() {
  const [seconds, inc] = controls[options.control]
  match = new Match(seconds, inc)
  const color = options.color === 'random' ? (Math.random() < 0.5 ? 'w' : 'b') : options.color
  flipped = color === 'b'
  if (options.mode === 'local') {
    session = { role: 'local', color }
    match.start()
    render()
  } else {
    session = { role: 'host', color, id: crypto.randomUUID(), round: 1 }
    connect()
  }
}

function receive(data) {
  if (session.role === 'guest') {
    if (data.type === 'busy') {
      home()
      toast('Оба места уже заняты')
      return
    }
    if (data.type === 'again' && match.result) return again(true)
    if (data.type !== 'state' || !['w', 'b'].includes(data.color)) return
    const awaiting = pending?.before
    const ply = awaiting?.moves.length ?? match.moves.length
    const incoming = data.state?.moves?.length
    if (data.round < session.round || (data.round === session.round && incoming < ply)) return
    if (
      awaiting &&
      data.round === session.round &&
      incoming === ply &&
      !data.state?.result &&
      data.replyTo !== pending.packet.id &&
      data.protocol === 2
    )
      return
    const previousLength = match.moves.length
    let next
    try {
      next = restore(data.state, match)
    } catch {
      return
    }
    // Anchor the host clock to local wall time to accommodate different device clocks.
    if (next.since !== null && Number.isSafeInteger(data.now)) next.since += Date.now() - data.now
    if (session.color !== data.color || data.round !== session.round) {
      flipped = data.color === 'b'
      review = rematch = null
    }
    const moved = next.moves.length > previousLength
    if (awaiting && next.moves[ply] !== pending.packet.action.move)
      toast('Ход не подтверждён. Позиция обновлена.')
    session.color = data.color
    session.round = data.round
    match = next
    clearPending()
    if (moved) playSound()
    if (match.result) $('modal').close()
    render()
    return
  }
  if (data.type === 'sync') return publish()
  if (data.type === 'action') {
    if (data.ply === match.moves.length && data.round === session.round) {
      change(opposite(session.color), data.action, data.id)
    } else publish(data.id)
    return
  }
  if (data.type === 'leave' && !match.result) change(opposite(session.color), { type: 'resign' })
  if (data.type === 'again' && match.result) again(true)
}

function publish(replyTo = null) {
  if (session.role === 'host')
    room.send({
      type: 'state',
      protocol: 2,
      replyTo,
      state: match.snapshot(),
      now: Date.now(),
      color: opposite(session.color),
      round: session.round,
    })
}

function change(color, request, replyTo) {
  if (match.act(color, request) && request.type === 'move') playSound()
  if (match.result) $('modal').close()
  publish(replyTo)
  render()
}

function action(request) {
  if (!session) {
    if (invitation && location.hash) return
    const [seconds, inc] = controls[options.control]
    match = new Match(seconds, inc)
    session = { role: 'local', color: flipped ? 'b' : 'w' }
  }
  if (session.role === 'guest') {
    if (status !== 'connected' || pending) return
    const packet = {
      type: 'action',
      round: session.round,
      ply: match.moves.length,
      action: request,
      id: crypto.randomUUID(),
    }
    if (request.type === 'move') {
      pending = { packet, before: match.snapshot() }
      sendMove(packet)
      if (match.act(session.color, request)) playSound()
      render()
    } else {
      pending = { packet }
      room.send(packet)
    }
    return
  }
  const respond = ['accept', 'decline'].includes(request.type)
  const color =
    session.role === 'local' ? (respond ? opposite(match.offer) : match.chess.turn()) : session.color
  change(color, request)
}

function again(remote = false) {
  if (!match.result || pending) return
  if (session.role !== 'local') {
    if (status !== 'connected') return toast('Ждём подключения соперника')
    if (!remote && rematch === 'sent') return
    if (!remote) room.send({ type: 'again' })
    if (rematch !== (remote ? 'sent' : 'received')) {
      rematch = remote ? 'received' : 'sent'
      render()
      return
    }
    if (session.role === 'guest') return
  }
  session.color = opposite(session.color)
  session.round = (session.round || 0) + 1
  flipped = session.color === 'b'
  rematch = review = null
  match = new Match(match.seconds, match.increment)
  match.start()
  publish()
  render()
}

function formatTime(ms) {
  const secs = Math.ceil(ms / 1000)
  return [Math.floor(secs / 60), secs % 60].map((n) => String(n).padStart(2, '0')).join(':')
}
function clocks() {
  const [secs] = controls[options.control]
  for (const color of ['w', 'b']) {
    const node = $('clock-' + color)
    const time = session ? match.time(color) : secs * 1000
    const label = (session ? match.seconds : secs) ? formatTime(time) : '∞'
    const span = node.querySelector('span')
    if (span.textContent !== label) span.textContent = label
    node.classList.toggle(
      'active',
      !!session && match.since !== null && !match.result && color === match.chess.turn(),
    )
    node.classList.toggle('low', !!match.seconds && time <= 10000 && !!session)
  }
}
setInterval(() => {
  if (!session || match.since === null || match.result) return
  if (session.role !== 'guest' && match.expire()) {
    $('modal').close()
    publish()
    render()
  } else clocks()
}, 150)

function link() {
  return location.origin + location.pathname + '#game=' + session.id
}
function lobby() {
  if (!session)
    return (
      '<h1>' +
      icon('Link2') +
      'Вас пригласили</h1><p>Присоединитесь к партии по ссылке. После подключения начнётся игра.</p>' +
      button('join', icon('Swords') + 'Присоединиться', 'primary') +
      button('leave', 'Новая партия', 'secondary')
    )
  const waiting = session.role === 'host' && !session.token
  const ready = status === 'waiting'
  const slow = status === 'slow'
  return (
    '<h1>' +
    icon('Globe') +
    (ready
      ? 'Ждём соперника'
      : slow
        ? 'Нет связи'
        : status === 'relay'
          ? 'Пробуем через сервер…'
          : 'Подключение…') +
    '</h1>' +
    (waiting
      ? `<p>Вы играете за ${session.color === 'w' ? 'розовых' : 'чёрных'}. Время — ${timeLabel(match.seconds, match.increment)}. Отправьте ссылку другу и оставьте вкладку открытой.</p>
      <input id="url" aria-label="Ссылка на партию" readonly value="${link()}">${button('copy', icon('Copy') + 'Скопировать ссылку', 'primary')}`
      : '<p>Проверьте, что у создателя партии открыта вкладка с игрой.</p>') +
    (slow
      ? '<p>Откройте обе вкладки и проверьте ссылку. Если сеть блокирует подключение, смените Wi-Fi на мобильный интернет. Попытки продолжаются.</p>' +
        button('retry', 'Повторить', 'secondary')
      : '') +
    (status === 'reconnecting' ? '<p>Связь прервалась. Повторяем попытку…</p>' : '') +
    button('leave', 'Отмена', 'secondary')
  )
}

function render() {
  const online = session && session.role !== 'local'
  const inLobby =
    (!session && invitation && location.hash) || (online && (!session.color || match.since === null))
  const active = session && !inLobby
  const enabled =
    !inLobby &&
    !match.result &&
    !pending?.before &&
    review === null &&
    (!online || (status === 'connected' && match.chess.turn() === session.color))
  const current =
    review === null ? match : restore({ ...match.snapshot(), moves: match.moves.slice(0, review) })
  board.show(current.chess, flipped, enabled, current.details.at(-1))
  for (const [id, c] of [
    ['top', flipped ? 'w' : 'b'],
    ['bottom', flipped ? 'b' : 'w'],
  ]) {
    const name = online && session.color ? (c === session.color ? 'Вы' : 'Соперник') : side(c)
    $(id).innerHTML = player(c, name, current.details)
  }
  clocks()
  $('panel').innerHTML = inLobby
    ? lobby()
    : active
      ? gamePanel(
          match,
          session,
          review ?? match.moves.length,
          status === 'connected',
          rematch,
          !!pending?.before,
        )
      : setup(options)
  const list = document.querySelector('.history')
  if (list)
    list.scrollTop = Math.max(
      0,
      (list.querySelector('.current')?.offsetTop || 0) - list.clientHeight / 2,
    )
  save()
}

function download() {
  const result = !match.result
    ? '*'
    : match.result.winner === 'w'
      ? '1-0'
      : match.result.winner === 'b'
        ? '0-1'
        : '1/2-1/2'
  match.chess.setHeader('Result', result)
  match.chess.setHeader('Event', 'Gambit')
  const a = document.createElement('a')
  a.href = URL.createObjectURL(new Blob([match.chess.pgn()], { type: 'application/x-chess-pgn' }))
  a.download = 'gambit.pgn'
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 1000)
}

$('panel').onclick = async (e) => {
  const id = e.target.closest('button')?.dataset.action
  if (!id) return
  const [key, value] = id.split('-')
  if (['mode', 'color', 'time'].includes(key)) {
    if (key === 'time') options.control = Number(value)
    else options[key] = value
    if (key === 'color') flipped = value === 'b'
    render()
    return
  }
  switch (key) {
    case 'start':
      return start()
    case 'retry':
      return location.reload()
    case 'join':
      session = { role: 'guest', id: invitation, token: crypto.randomUUID() }
      return connect()
    case 'copy':
      try {
        await navigator.clipboard.writeText(link())
        toast('Ссылка скопирована')
      } catch {
        $('url')?.select()
        toast('Скопируйте выделенную ссылку')
      }
      return
    case 'ply':
      review = Number(value) === match.moves.length ? null : Number(value)
      return render()
    case 'pgn':
      return download()
    case 'again':
      return again()
    case 'offer':
    case 'accept':
    case 'decline':
      return action({ type: key })
    case 'resign':
      return dialog(
        'Сдаться?',
        '<p>Соперник выиграет партию.</p>' + button('yes', 'Сдаться', 'primary'),
        () => action({ type: 'resign' }),
      )
    case 'leave':
      if (!session || match.result || match.since === null) return home()
      return dialog(
        'Выйти из партии?',
        '<p>Текущая партия завершится.</p>' + button('yes', 'Выйти', 'primary'),
        () => {
          if (session.role === 'host') change(session.color, { type: 'resign' })
          else if (session.role === 'guest') room.send({ type: 'leave' })
          const old = room
          room = null
          home()
          setTimeout(() => old?.close(), 350)
        },
      )
  }
}

function init() {
  try {
    const saved = JSON.parse(sessionStorage.getItem('gambit.game'))
    if (
      saved &&
      (invitation
        ? saved.session.role === 'guest' && saved.session.id === invitation
        : saved.session.role !== 'guest')
    ) {
      match = restore(saved.state)
      session = saved.session
      flipped = saved.flipped
      if (session.role !== 'local') return connect()
    }
  } catch {
    return home()
  }
  render()
}
let lastWake = 0
function wake() {
  if (!room || document.hidden || Date.now() - lastWake < 300) return
  lastWake = Date.now()
  room.wake()
  if (status !== 'connected') return
  if (session.role === 'host') {
    if (match.expire()) render()
    publish()
  } else if (pending?.before) sendMove(pending.packet)
  else room.send({ type: 'sync' })
}
document.addEventListener('visibilitychange', wake)
document.addEventListener('resume', wake)
window.addEventListener('online', wake)
window.addEventListener('hashchange', () => location.reload())
window.addEventListener('pagehide', () => room?.close())
window.addEventListener('pageshow', (e) => {
  if (e.persisted) location.reload()
})
init()
