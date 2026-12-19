import assert from 'node:assert/strict'
import { chromium } from 'playwright'

const base = process.env.GAME_URL || 'http://localhost:4179/'
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM || undefined })
const errors = []
async function open(url, mobile = false) {
  const page = await browser.newPage(
    mobile ? { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true } : {},
  )
  if (process.env.RELAY_ONLY) {
    await page.addInitScript(() => {
      window.RTCPeerConnection = class extends RTCPeerConnection {
        constructor(options) {
          super({ ...options, iceTransportPolicy: 'relay', iceServers: [] })
        }
      }
    })
  }
  page.setDefaultTimeout(18000)
  page.on('pageerror', (err) => errors.push(err.message))
  await page.goto(url)
  await page.waitForSelector('[data-square="a1"]')
  assert.equal(await page.locator('.cell').count(), 64)
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
  return page
}
const btn = (page, name) =>
  page
    .locator('[data-action="' + name + '"]')
    .first()
    .click()
const square = (page, name) => page.locator('[data-square="' + name + '"]')
const move = async (page, code, touch = false) => {
  for (const pos of [code.slice(0, 2), code.slice(2, 4)]) {
    if (touch) await square(page, pos).tap()
    else await square(page, pos).click()
  }
}
const heading = (page, name) => page.locator('h1').filter({ hasText: name }).waitFor()

try {
  const local = await open(base)
  const lineup = { a1: 'r', b1: 'n', c1: 'b', d1: 'q', e1: 'k', a2: 'p' }
  assert.equal(await local.locator('#board img.piece').count(), 32)
  for (const [pos, role] of Object.entries(lineup)) {
    for (const color of ['b', 'w']) {
      const field = color === 'w' ? pos : pos[0] + (9 - Number(pos[1]))
      const image = square(local, field).locator('img.piece.' + color)
      assert.equal(await image.getAttribute('data-role'), role)
      assert.ok(
        await image.evaluate(async (img) => {
          await img.decode()
          return img.naturalWidth > 0
        }),
      )
    }
  }
  await local.locator('#guide').click()
  assert.equal(await local.locator('#modal .piece').count(), 12)
  await local.keyboard.press('Escape')
  console.log('Both sets loaded in the right positions and guide opened')
  await btn(local, 'mode-local')
  await btn(local, 'color-w')
  await btn(local, 'time-5')
  await btn(local, 'start')
  await square(local, 'f2').dragTo(square(local, 'f3'))
  await heading(local, 'Чёрные ходят')
  await move(local, 'e7e5')
  await move(local, 'g2g4')
  await move(local, 'd8h4')
  await heading(local, 'Победили чёрные')
  await local.reload()
  await heading(local, 'Победили чёрные')
  await btn(local, 'ply-0')
  await square(local, 'd8').locator('.piece').waitFor()
  await btn(local, 'again')
  await heading(local, 'Розовые ходят')
  await local.close()
  console.log('Local drag, mate, reload, history and rematch passed')
  const host = await open(base)
  await btn(host, 'color-w')
  await btn(host, 'start')
  await heading(host, 'Ждём соперника')
  const guest = await open(await host.locator('#url').inputValue(), true)
  await btn(guest, 'join')
  await heading(guest, 'Ход соперника')
  await heading(host, 'Ваш ход')
  if (process.env.RELAY_ONLY) {
    for (const page of [host, guest])
      assert.ok(
        await page.evaluate(() => JSON.parse(sessionStorage.getItem('gambit.game')).session.relay),
      )
  }
  console.log('Connected both players')
  await move(guest, 'e7e5', true)
  assert.equal(await guest.locator('.history button').count(), 0)
  await move(host, 'e2e4')
  await heading(guest, 'Ваш ход')
  await move(guest, 'e7e5', true)
  await heading(host, 'Ваш ход')
  await guest.reload()
  await guest.locator('.game-info').filter({ hasText: 'Онлайн' }).waitFor()
  await square(guest, 'e5').locator('.piece.b').waitFor()
  await move(host, 'g1f3')
  await heading(guest, 'Ваш ход')
  console.log('Two-way moves, touch, turn restrictions and guest reconnect passed')
  await host.reload()
  await host.locator('.game-info').filter({ hasText: 'Онлайн' }).waitFor()
  await btn(guest, 'offer')
  await btn(host, 'accept')
  await heading(guest, 'Ничья')
  await btn(host, 'again')
  await guest.getByText('Принять реванш').waitFor()
  await btn(guest, 'again')
  await heading(guest, 'Ваш ход')
  await move(guest, 'd2d4', true)
  await heading(host, 'Ваш ход')
  await btn(host, 'resign')
  await btn(host, 'yes')
  await heading(guest, 'Победили розовые')
  assert.deepEqual(errors, [])
  console.log('Host reconnect, draw, rematch with reversed colours and resignation passed')
} catch (error) {
  for (const ctx of browser.contexts())
    for (const p of ctx.pages()) {
      console.error(
        await p
          .locator('#panel')
          .innerText({ timeout: 1500 })
          .catch(() => ''),
        errors,
      )
    }
  throw error
} finally {
  await browser.close()
}
