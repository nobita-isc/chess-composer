/** What only a real browser gets right: focus, activation, stacked layers and page addresses. */

import { test, expect } from '@playwright/test'
import { openApp } from './open-pages.js'
import { SCREENS } from './screens.js'

const drawn = (board) => SCREENS.find((s) => s.board === board)
const topDialog = (page) => page.locator('.ct-dialog')

test('Enter in a prompt saves once and does not open it again', async ({ page }) => {
  let added = 0
  const screen = drawn('Courses')
  await openApp(page, { ...screen, api: { ...screen.api, 'POST /lessons/l2/content': () => { added++; return { id: 'new' } } } })
  await page.click('[data-add="quiz"]')
  await page.fill('#app-prompt-input', 'Q')
  await page.keyboard.press('Enter')
  await page.waitForTimeout(300)
  expect(added).toBe(1)
  await expect(topDialog(page)).toHaveCount(0)
})

test('Escape in the theme list closes the list, not the dialog', async ({ page }) => {
  const screen = drawn('Exercises')
  await openApp(page, screen)
  await page.getByRole('button', { name: 'Create exercise' }).click()
  await topDialog(page).getByRole('combobox', { name: 'Themes' }).click()
  await page.keyboard.press('Escape')
  await expect(topDialog(page)).toHaveCount(1)
  await page.keyboard.press('Escape')
  await expect(topDialog(page)).toHaveCount(0)
})

test('Tab stays inside the puzzle screen', async ({ page }) => {
  await openApp(page, drawn('Solve'))
  for (let i = 0; i < 25; i++) {
    await page.keyboard.press('Tab')
    expect(await page.evaluate(() => Boolean(document.activeElement.closest('.ct-solve')))).toBe(true)
  }
})

test('an unfinished quiz stays open when another item is deleted', async ({ page }) => {
  const screen = drawn('Courses')
  let items = screen.api['GET /lessons/l2/content']
  await openApp(page, { ...screen, api: { ...screen.api, 'GET /lessons/l2/content': () => items } })
  const { id } = items.find((i) => i.content_type === 'quiz')
  const quiz = page.locator(`[data-content-id="${id}"]`)
  await quiz.locator('[data-action="edit"]').click()
  await page.fill('[data-field="quiz_data"]', '[{"question":')
  const other = items.find((i) => i.id !== id)
  await page.route(`**/api/content/${other.id}`, (route) => { items = items.filter((i) => i !== other); return route.fulfill({ json: { success: true } }) })
  await page.locator(`[data-content-id="${other.id}"] [data-action="delete"]`).click()
  await topDialog(page).getByRole('button', { name: /^Delete/ }).click()
  await expect(page.locator(`[data-content-id="${other.id}"]`)).toHaveCount(0)
  await expect(page.locator('[data-field="quiz_data"]')).toHaveValue('[{"question":')
})

test('a lesson address opens that lesson', async ({ page }) => {
  const screen = drawn('Courses')
  const courseId = 'c2'
  const course = screen.api['GET /courses/c2']
  const lesson = course.lessons.at(-1)
  await openApp(page, { ...screen, storage: {}, ready: '#lesson-title', hash: `/courses/${courseId}/lessons/${lesson.id}`, api: { ...screen.api, [`GET /lessons/${lesson.id}/content`]: [] } })
  await expect(page.locator('#lesson-title')).toHaveValue(lesson.title)
  expect(page.url()).toContain(`/lessons/${lesson.id}`)
})

test('a slow answer does not change the address after leaving Courses', async ({ page }) => {
  const screen = drawn('Courses')
  await openApp(page, screen)
  let answer
  await page.route('**/api/lessons/l2/content', async (route) => {
    if (route.request().method() === 'POST') await new Promise((resolve) => { answer = resolve })
    return route.fulfill({ json: { success: true, data: route.request().method() === 'POST' ? { id: 'n' } : [] } })
  })
  await page.click('[data-add="quiz"]')
  await page.fill('#app-prompt-input', 'Q')
  await page.keyboard.press('Enter')
  await expect.poll(() => Boolean(answer)).toBe(true)
  await page.evaluate(() => { location.hash = '/videos' })
  await page.waitForTimeout(100)
  answer()
  await page.waitForTimeout(300)
  expect(page.url()).toContain('#/videos')
})
