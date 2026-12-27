/** My profile: photo, name and password through the real page and server. The account is made for each test. */
import { test, expect } from './fixtures/auth-fixture.js'

const PASSWORD = 'First-password-1'
const NEW = 'Second-password-2'
let username

test.beforeEach(async ({ adminPage: page }) => {
  username = `profile_${Date.now()}_${Math.floor(Math.random() * 1000)}`
  await page.goto('/#/users')
  const status = await page.evaluate(async ({ username, password }) => (await fetch('/api/users', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${localStorage.getItem('chess_access_token')}` },
    body: JSON.stringify({ username, password, role: 'admin' })
  })).status, { username, password: PASSWORD })
  expect(status).toBe(201)
})

async function signIn(page, password) {
  await page.goto('/')
  await page.fill('#login-username', username)
  await page.fill('#login-password', password)
  await page.click('#login-submit-btn')
}

/** A wide picture: red at the sides, green in the middle. */
const picture = (page) => page.evaluate(() => {
  const canvas = Object.assign(document.createElement('canvas'), { width: 1200, height: 400 })
  const context = canvas.getContext('2d')
  context.fillStyle = 'red'; context.fillRect(0, 0, 1200, 400)
  context.fillStyle = 'lime'; context.fillRect(400, 0, 400, 400)
  return canvas.toDataURL('image/png').split(',')[1]
})

test('photo, name and password', async ({ browser, adminPage, baseURL }) => {
  const errors = []
  const [here, phone] = await Promise.all([0, 1].map(async () => (await browser.newContext({ baseURL })).newPage()))
  here.on('pageerror', (e) => errors.push(e.message))
  for (const page of [here, phone]) { await signIn(page, PASSWORD); await page.locator('.ct-me').waitFor() }

  await here.getByRole('button', { name: /My profile|Administrator/ }).first().click()
  await expect(here.getByRole('heading', { name: 'My profile' })).toBeVisible()
  await here.setInputFiles('[data-photo-file]', { name: 'me.png', mimeType: 'image/png', buffer: Buffer.from(await picture(here), 'base64') })
  const inFrame = here.locator('.ct-sidebar [data-my-avatar] img')
  await expect(inFrame).toBeVisible()
  const colors = await inFrame.evaluate(async (img) => {
    await img.decode()
    const canvas = Object.assign(document.createElement('canvas'), { width: img.naturalWidth, height: img.naturalHeight })
    const context = canvas.getContext('2d'); context.drawImage(img, 0, 0)
    return [img.naturalWidth, img.naturalHeight, ...[8, 128, 248].map((x) => { const [r, g] = context.getImageData(x, 128, 1, 1).data; return g > 200 && r < 60 })]
  })
  expect(colors).toEqual([256, 256, true, true, true])

  await here.fill('#profile-name', 'Teacher Hà')
  await here.click('text=Save name')
  await expect(here.locator('.ct-sidebar [data-my-name]')).toHaveText('Teacher Hà')

  await here.fill('#current-password', 'wrong')
  await here.fill('#new-password', NEW)
  await here.fill('#repeat-password', NEW)
  await here.getByRole('button', { name: 'Change password' }).click()
  await expect(here.getByRole('alert').filter({ hasText: 'current password is wrong' })).toBeVisible()
  await here.fill('#current-password', PASSWORD)
  await here.getByRole('button', { name: 'Change password' }).click()
  await expect(here.getByText('Password changed')).toBeVisible()

  // Both access tokens end now: only the browser with the new password goes on.
  for (const page of [here, phone]) {
    await page.evaluate(() => {
      const key = 'chess_access_token'
      const [head, body] = localStorage.getItem(key).split('.')
      localStorage.setItem(key, `${head}.${body}.ended`)
    })
    await page.reload()
  }
  await expect(here.locator('.ct-sidebar [data-my-name]')).toHaveText('Teacher Hà')
  await expect(phone.locator('#login-form')).toBeVisible()
  await signIn(phone, NEW)
  await expect(phone.locator('.ct-sidebar [data-my-name]')).toHaveText('Teacher Hà')

  await adminPage.goto('/#/users')
  await adminPage.reload()
  const row = adminPage.locator('tr', { hasText: username })
  await expect(row.locator('.ct-avatar img')).toBeVisible()
  await expect(row).toContainText('Teacher Hà')

  await here.getByRole('button', { name: 'Remove photo' }).click()
  await expect(here.locator('.ct-sidebar [data-my-avatar]')).toHaveText('T')
  expect(errors).toEqual([])
})

test('a student reaches the page on a phone', async ({ studentPage: page }, info) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/')
  await page.getByRole('button', { name: 'My profile' }).click()
  await expect(page.getByRole('heading', { name: 'My profile' })).toBeVisible()
  await expect(page.getByText('Ask your teacher to change these.')).toBeVisible()
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390)
  await page.screenshot({ path: info.outputPath('phone.png'), fullPage: true })
})
