/** A student's answers are saved while solving and are still there after closing the exercise. */
import { test, expect } from '@playwright/test'
import { seedExercise, PUZZLE_IDS } from './helpers/seed-exercise.js'
import { clickMove, waitForBoardReady } from './helpers/board-actions.js'
import fs from 'fs'
import path from 'path'
import { fileURLToPath } from 'url'

const AUTH_STATE = path.join(path.dirname(fileURLToPath(import.meta.url)), '.auth/state.json')

test('a solved puzzle is kept after closing and reloading', async ({ page }) => {
  const { adminToken } = JSON.parse(fs.readFileSync(AUTH_STATE, 'utf-8'))
  const seeded = await seedExercise(adminToken, { puzzleIds: [PUZZLE_IDS.SHORT, PUZZLE_IDS.SIMPLE], name: 'E2E Progress' })
  await page.addInitScript((token) => localStorage.setItem('chess_access_token', token), seeded.studentToken)
  await page.goto('/#/my-exercises')
  const card = page.locator(`[data-exercise-id="${seeded.exerciseId}"]`)
  await expect(card).toContainText('0 of 2 solved')
  await card.click()
  await page.waitForTimeout(1200)
  await waitForBoardReady(page)

  const saved = page.waitForResponse((r) => r.url().includes('/attempt') && r.request().method() === 'PUT')
  await clickMove(page, 'd7', 'e8')
  expect((await saved).ok()).toBe(true)
  await page.locator('.ct-solve-back').click()
  await expect(card).toContainText('1 of 2 solved')

  await page.reload()
  await expect(card).toContainText('1 of 2 solved')
  await card.click()
  await expect(page.locator('.pv-nav-text')).toHaveText('Puzzle 2 of 2')
})
