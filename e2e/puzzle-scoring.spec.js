/** Points of a weekly exercise: help and wrong moves cost points, each puzzle counts once, the teacher finalizes the score. */
import { test, expect } from './fixtures/auth-fixture.js'
import { clickMove, waitForBoardReady } from './helpers/board-actions.js'
import { PUZZLE_IDS, seedExercise } from './helpers/seed-exercise.js'

test('a hint, an opened solution and an open puzzle, up to the final score', async ({ browser, adminPage, baseURL }, info) => {
  await adminPage.goto('/#/exercises')
  const adminToken = await adminPage.evaluate(() => localStorage.getItem('chess_access_token'))
  const name = `Scoring ${Date.now()}`
  const seeded = await seedExercise(adminToken, { puzzleIds: [PUZZLE_IDS.SHORT, PUZZLE_IDS.SIMPLE, PUZZLE_IDS.ENPASSANT], name })

  const student = await (await browser.newContext({ baseURL })).newPage()
  await student.addInitScript((token) => localStorage.setItem('chess_access_token', token), seeded.studentToken)
  const status = student.locator('#epv-status')
  const openExercise = async () => {
    await student.goto('/#/my-exercises')
    await student.reload()
    await student.locator(`[data-exercise-id="${seeded.exerciseId}"]`).click()
    await student.waitForTimeout(1200) // the opponent moves first
    await waitForBoardReady(student)
  }
  const solveFirst = async () => { await clickMove(student, 'd7', 'e8'); await expect(status).toContainText('Puzzle solved') }

  // Cancel costs nothing; a used hint survives a reload before the puzzle is solved.
  await openExercise()
  await student.click('[data-action="hint"]')
  await student.click('[data-action="cancel"]')
  await expect(status).toBeHidden()
  await student.click('[data-action="hint"]')
  await expect(student.getByText('0.75 points instead of 1')).toBeVisible()
  const saved = student.waitForResponse((r) => r.url().endsWith('/attempt') && r.ok())
  await student.click('[data-action="confirm"]')
  await expect(status).toContainText('Look for a move')
  await saved
  await openExercise()
  await solveFirst()
  await expect(status).toContainText('With a hint: 0.75 points')

  await student.click('[data-action="next"]')
  await student.click('[data-action="solution"]')
  await student.click('[data-action="confirm"]')
  await expect(status).toContainText('Solution')

  // Both are settled: playing again changes nothing.
  await student.click('[data-action="prev"]')
  await expect(status).toContainText('You solved this puzzle with a hint')
  await student.waitForTimeout(1200)
  await solveFirst()
  await expect(status).toContainText('Your score does not change')
  await openExercise()
  await expect(student.locator('.pv-nav-text')).toHaveText('Puzzle 3 of 3')
  await student.click('[data-action="prev"]')
  await expect(status).toContainText('You opened the solution')

  await adminPage.reload()
  await adminPage.locator('tr', { hasText: name }).getByRole('button', { name: 'Grade', exact: true }).click()
  await expect(adminPage.getByText('2 of 3 done, 0.75 of 3 points')).toBeVisible()
  await adminPage.getByRole('button', { name: /^Results of/ }).click()
  await expect(adminPage.locator('.ct-dialog tbody tr').filter({ hasText: 'Puzzle 1' }).last()).toContainText('Solved with a hint')
  await adminPage.screenshot({ path: info.outputPath('results.png') })
  await adminPage.getByRole('button', { name: 'Finalize score' }).click()
  await expect(adminPage.getByText('1 puzzle is still open and counts 0')).toBeVisible()
  await adminPage.locator('[data-action="confirm"]').click()
  await expect(adminPage.getByText('Score finalized')).toBeVisible()

  await student.goto('/#/my-exercises')
  await student.reload()
  await expect(student.locator(`[data-exercise-id="${seeded.exerciseId}"]`)).toContainText('0.75 of 3 points')
})

test('wrong moves are counted over a reload, cost half a point, and the teacher sees them', async ({ browser, adminPage, baseURL }, info) => {
  await adminPage.goto('/#/exercises')
  const adminToken = await adminPage.evaluate(() => localStorage.getItem('chess_access_token'))
  const name = `Wrong moves ${Date.now()}`
  const seeded = await seedExercise(adminToken, { puzzleIds: [PUZZLE_IDS.SHORT, PUZZLE_IDS.SIMPLE], name })

  const student = await (await browser.newContext({ baseURL })).newPage()
  await student.addInitScript((token) => localStorage.setItem('chess_access_token', token), seeded.studentToken)
  const status = student.locator('#epv-status')
  const openExercise = async () => {
    await student.goto('/#/my-exercises')
    await student.reload()
    await expect(student.getByText('After a wrong move, one or more: 0.5 at most')).toBeVisible()
    await student.screenshot({ path: info.outputPath('my-exercises.png') })
    await student.locator(`[data-exercise-id="${seeded.exerciseId}"]`).click()
    await student.waitForTimeout(1200) // the opponent moves first
    await waitForBoardReady(student)
  }
  const wrongMove = async (count) => {
    const saved = student.waitForResponse((r) => r.url().endsWith('/attempt') && r.ok())
    await clickMove(student, 'd7', 'g4')
    await expect(status).toContainText(`${count} so far: this puzzle now gives 0.5 points at most`)
    expect((await (await saved).json()).data.puzzle_wrongs).toBe(`${parseInt(count, 10)},0`)
  }

  await openExercise()
  await wrongMove('1 wrong move')
  await wrongMove('2 wrong moves')
  await student.screenshot({ path: info.outputPath('wrong-move.png') })
  await student.setViewportSize({ width: 390, height: 844 })
  await student.screenshot({ path: info.outputPath('wrong-move-phone.png'), fullPage: true })
  await student.setViewportSize({ width: 1280, height: 720 })

  // Leaving does not settle the puzzle: it opens there again, and knows the wrong moves.
  await openExercise()
  await expect(student.locator('.pv-nav-text')).toHaveText('Puzzle 1 of 2')
  await expect(status).toContainText('2 wrong moves so far')
  await clickMove(student, 'd7', 'e8')
  await expect(status).toContainText('After 2 wrong moves: 0.5 points')

  await adminPage.reload()
  await adminPage.locator('tr', { hasText: name }).getByRole('button', { name: 'Grade', exact: true }).click()
  await expect(adminPage.getByText('1 of 2 done, 0.5 of 2 points')).toBeVisible()
  await adminPage.getByRole('button', { name: /^Results of/ }).click()
  const cells = adminPage.locator('.ct-dialog tbody tr').filter({ hasText: 'Puzzle 1' }).last().locator('td')
  await expect(cells).toHaveText(['Solved', '2', '0.5'])
  await adminPage.screenshot({ path: info.outputPath('results.png') })
})
