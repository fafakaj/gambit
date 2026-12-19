// The same silhouettes are used on the board, in the colour selector and for captures.
const base = '<path d="M13 46H51L55 52V56H9V52Z"/><path d="M11 51H53" class="detail"/>'
const forms = {
  p: `<path d="M18 45Q24 40 25 32L22 30V27L26 25A10 10 0 1 1 38 25L42 27V30L39 32Q40 40 46 45L49 50V54H15V50Z"/>
    <path d="M23 30H41M18 46H46" class="detail"/>`,
  r:
    `<path d="M12 9H20V16H27V9H37V16H44V9H52V24L45 30V41L49 46H15L19 41V30L12 24Z"/>
    <path d="M13 24H51M19 30H45M19 41H45" class="detail"/>` + base,
  b:
    `<circle cx="32" cy="8" r="4"/><path d="M19 36C10 25 23 16 32 10C41 16 54 25 45 36L41 40L49 46H15L23 40Z"/>
    <path d="M23 39H41M19 34H45M27 27L37 17" class="detail"/>` + base,
  n:
    `<path d="M13 46Q14 39 25 34Q31 31 30 25L20 33L14 38L7 34L9 28L18 17L21 8L27 12L34 7L35 12C49 15 54 28 51 46Z"/>
    <path d="M34 14Q45 21 44 38M31 25L34 22M12 31L14 30" class="detail"/>
    <circle cx="22" cy="21" r="2" class="eye"/>` + base,
  q:
    `<path d="M16 46L18 39L9 17L23 27L21 12L32 25L43 12L41 27L55 17L46 39L48 46Z"/>
    <path d="M18 39Q32 35 46 39M17 34Q32 30 47 34" class="detail"/>
    <circle cx="9" cy="16" r="3.3"/><circle cx="21" cy="11" r="3.3"/><circle cx="43" cy="11" r="3.3"/><circle cx="55" cy="16" r="3.3"/>` +
    base,
  k:
    `<path d="M29 4H35V9H41V14H35V22H29V14H23V9H29Z"/>
    <path d="M17 46L19 39C1 21 19 14 32 23C45 14 63 21 45 39L47 46Z"/>
    <path d="M32 24V33M19 39Q32 34 45 39" class="detail"/>` + base,
}

export function piece(type, color) {
  return `<svg viewBox="0 0 64 64" aria-hidden="true" class="piece ${color}">${forms[type]}</svg>`
}

export function avatar(color) {
  const cat = color === 'b'
  const fur = cat ? '#3d4055' : '#dc6945'
  const light = cat ? '#777b99' : '#ffae65'
  return `<svg class="avatar" viewBox="0 0 48 48" aria-hidden="true">
    <rect width="48" height="48" rx="11" fill="${cat ? '#b9b3ed' : '#ffce94'}"/>
    <path d="M6 28L8 7L20 15H28L40 7L42 28L39 36L29 42H19L9 36Z" fill="${fur}"/>
    <path d="M11 12L12 21L17 17ZM37 12L36 21L31 17Z" fill="#ffb5a9"/>
    <path d="M6 28L17 18L24 30L31 18L42 28L37 36L24 41L11 36Z" fill="${light}"/>
    <path d="M6 29Q15 27 24 33Q33 27 42 29L36 38L24 43L12 38Z" fill="#fff3db"/>
    <path d="M14 26L18 27M30 27L34 26" stroke="#262336" stroke-width="3" stroke-linecap="round"/>
    <path d="M20 32Q24 30 28 32L24 36Z" fill="#262336"/>
  </svg>`
}
