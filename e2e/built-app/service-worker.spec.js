/** The service worker caches the app, but must not answer for the server's own pages. */
import { expect, test } from '@playwright/test'

test('files and API pages still come from the server once the app is cached', async ({ page }) => {
  await page.goto('/')
  await page.evaluate(() => navigator.serviceWorker.ready)
  await page.reload()
  expect(await page.evaluate(() => Boolean(navigator.serviceWorker.controller))).toBe(true)
  await expect(page.locator('input[type="password"]')).toBeVisible()

  for (const url of ['/uploads/courses/missing.pdf', '/api/student-exercises/none/download']) {
    const response = await page.goto(url)
    expect(response.fromServiceWorker(), url).toBe(false)
    expect(response.headers()['content-type'], url).toContain('application/json') // the server's own error
  }
})
