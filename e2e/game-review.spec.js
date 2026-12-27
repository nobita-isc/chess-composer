/** The review of a saved game: move list, evaluation bar, and lines of one's own with the real engine. */
import { expect, test } from '@playwright/test'
import fs from 'fs'
import { Chess } from 'chess.js'
import { API_BASE } from './helpers/ports.js'

const PGN = `1. e4 e5 2. Nf3 Nc6 3. Bb5 a6 4. Ba4 Nf6 5. O-O Be7 6. Re1 b5 7. Bb3 d6 8. c3 O-O 9. h3 Nb8 10. d4 Nbd7 11. Nbd2 Bb7 12. Bc2 Re8 13. Nf1 Bf8 14. Ng3 g6 15. a4 c5 16. d5 c4 17. Bg5 h6 18. Be3 Nc5 19. Qd2 h5 20. Bg5 Be7 *`

/** As an earlier version saved it: no evaluation and no reply lines. */
function savedAnalysis(pgn) {
  const game = new Chess()
  game.loadPgn(pgn)
  const moves = game.history({ verbose: true }).map((m, i) => ({
    ply: i + 1, san: m.san, color: m.color, uci: m.from + m.to, fenBefore: m.before, fenAfter: m.after,
    bestUci: m.from + m.to, bestSan: m.san, bestLineSan: [m.san], winBefore: 52, winAfter: 52, winWhiteAfter: m.color === 'w' ? 52 : 48, swing: 0, accuracyPct: 100, classification: i < 16 ? 'book' : 'good'
  }))
  return { accuracyWhite: 100, accuracyBlack: 100, counts: { white: {}, black: {} }, keyMoments: [], moves }
}

async function openReview(page, pgn) {
  const { adminToken } = JSON.parse(fs.readFileSync(new URL('./.auth/state.json', import.meta.url), 'utf-8'))
  const headers = { Authorization: `Bearer ${adminToken}` }
  const [game] = (await (await page.request.post(`${API_BASE}/game-analyses`, { headers, data: { pgn } })).json()).data
  const saved = await page.request.put(`${API_BASE}/game-analyses/${game.id}/analysis`, { headers, data: { analysis: savedAnalysis(pgn), accuracyWhite: 100, accuracyBlack: 100, engine: 'test', depth: 14 } })
  expect(saved.ok()).toBeTruthy()
  await page.addInitScript((token) => localStorage.setItem('chess_access_token', token), adminToken)
  await page.goto('/#/analysis')
  await page.locator(`[data-row="${game.id}"], [data-id="${game.id}"]`).first().locator('[data-action="open"]').click()
  await expect(page.locator('.ct-eval')).toBeVisible()
}

/** Click the squares of a move, from White's side. */
async function play(page, from, to) {
  const box = await page.locator('.ct-review cg-board').boundingBox()
  for (const square of [from, to]) {
    await page.mouse.click(box.x + (square.charCodeAt(0) - 96.5) * box.width / 8, box.y + (8.5 - Number(square[1])) * box.height / 8)
  }
}

test('a move deep in the list stays where it is when it is clicked', async ({ page }) => {
  await openReview(page, PGN)
  const list = page.locator('.ct-moves')
  await list.evaluate((el) => { el.scrollTop = el.scrollHeight })
  const before = await list.evaluate((el) => el.scrollTop)
  expect(before).toBeGreaterThan(100)
  await page.locator('[data-ply="37"]').click()
  await expect(page.locator('[data-ply="37"]')).toHaveAttribute('aria-current', 'true')
  expect(await list.evaluate((el) => el.scrollTop)).toBe(before)
})

test('another move than the game starts a rated line; the game stays as it was', async ({ page }) => {
  await openReview(page, PGN)
  await page.locator('[data-ply="2"]').click()
  await play(page, 'd1', 'h5')
  const line = page.locator('.ct-line')
  await expect(line).toContainText('2. Qh5')
  await expect(line.locator('.ct-rate')).toHaveCount(1, { timeout: 20000 })
  await play(page, 'e8', 'e7') // throws the game away: mate in one
  await expect(line.locator('.ct-rate')).toHaveCount(2, { timeout: 20000 })
  const comment = page.locator('.ct-verdict')
  await expect(comment).toContainText('Đối thủ đáp lại mạnh nhất bằng Qxe5#')
  await expect(comment).toContainText('bạn bị chiếu hết sau 1 nước')
  await expect(page.locator('.ct-eval')).toHaveAttribute('aria-label', 'White mates in 1')

  await play(page, 'h5', 'e5')
  await expect(page.locator('.ct-eval')).toHaveAttribute('aria-label', 'Checkmate, White wins', { timeout: 20000 })
  await page.keyboard.press('Home')
  await page.keyboard.press('ArrowRight')
  await expect(page.locator('[data-ply="1"]')).toHaveAttribute('aria-current', 'true')
  await page.getByRole('button', { name: 'Remove this line' }).click()
  await expect(line).toHaveCount(0)
  await expect(page.locator('.ct-move')).toHaveCount(40)
})

test('a pawn on the last rank becomes the chosen piece, or goes back', async ({ page }) => {
  await openReview(page, '[SetUp "1"]\n[FEN "8/P6k/8/8/8/8/8/K7 w - - 0 1"]\n\n1. Kb1 Kg6 *')
  await play(page, 'a7', 'a8')
  await expect(page.getByRole('dialog', { name: 'Promote to' })).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(page.locator('.ct-line')).toHaveCount(0)
  await play(page, 'a7', 'a8')
  await page.getByRole('button', { name: 'Knight' }).click()
  await expect(page.locator('.ct-line')).toContainText('1. a8=N')
})
