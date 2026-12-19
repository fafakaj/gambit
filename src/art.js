export const roles = {
  k: ['Король', 'Йорк'],
  q: ['Ферзь', 'Кошечка'],
  r: ['Ладья', 'Боксёр'],
  b: ['Слон', 'Тибетский терьер'],
  n: ['Конь', 'Пудель'],
  p: ['Пешка', 'Чихуахуа'],
}

export function piece(type, color) {
  const name = color + type
  const src = new URL(`./pieces/${name}.webp`, import.meta.url).href
  return `<img class="piece ${color}" data-role="${type}" src="${src}" alt="" draggable="false">`
}

export function avatar(color) {
  return `<div class="avatar ${color}">${piece('k', color)}</div>`
}

export function guide() {
  return (
    '<p>Розовые играют за белых и ходят первыми.</p><div class="guide">' +
    Object.entries(roles)
      .map(
        ([type, [role, animal]]) =>
          `<div>${piece(type, 'w')}<div><strong>${role}</strong><small>${animal}</small></div>${piece(type, 'b')}</div>`,
      )
      .join('') +
    '</div>'
  )
}
