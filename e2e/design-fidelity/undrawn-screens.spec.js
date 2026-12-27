/**
 * Dialogs and pages without an artboard: each must open without errors. The screenshots are for looking at.
 */

import { test, expect } from '@playwright/test'
import { openApp } from './open-pages.js'
import { myCourse, solveExercise, studentExercises } from './sample-data.js'
import { DESKTOP, PHONE, SCREENS } from './screens.js'

const drawn = (board) => SCREENS.find((s) => s.board === board)
const STUDENTS = [{ id: 's1', name: 'Tanaka', email: 'tanaka@example.com', skill_level: 'beginner', created_at: '2026-01-10' }, { id: 's2', name: 'Suzuki', skill_level: 'intermediate', created_at: '2026-02-01' }]
const VIDEOS = [{ id: 'v1', title: 'How the knight forks', folder: 'Tactics', file_size: 48000000, usage_count: 2, created_at: '2026-03-01', file_path: '/uploads/a.mp4' }]
const GAMES = [
  { id: 'g1', white: 'Tanaka', black: 'Suzuki', result: '1-0', status: 'completed', created_at: '2026-03-17', white_accuracy: 91, black_accuracy: 74 },
  { id: 'g2', white: 'Mori', black: 'Tanaka', result: '0-1', status: 'pending', created_at: '2026-03-18' }
]
const THEMES = { 'GET /students': STUDENTS, 'GET /students/s1': STUDENTS[0], 'GET /students/s1/performance': { student: STUDENTS[0], performance: { total_exercises: 3, total_puzzles: 12, total_puzzles_solved: 9, average_score: 75, avg_rating: 1420 } }, 'GET /students/s2/performance': { student: STUDENTS[1], performance: { total_exercises: 3, total_puzzles: 12, total_puzzles_solved: 9, average_score: 75, avg_rating: 1420 } }, 'GET /students/s1/exercises': studentExercises }
const generated = async (page) => { await drawn('Generate').prepare(page); await page.locator('[data-action="view"]').first().click(); await page.waitForTimeout(1100) }

const FULL = { ...solveExercise, id: 'e12', name: 'Middlegame tactics' }
const ASSIGNED = ['Tanaka', 'Suzuki', 'Mori', 'Sato'].map((student_name, i) => ({ id: `se${i}`, student_id: `s${i}`, student_name, status: ['graded', 'submitted', 'assigned', 'submitted'][i], score: i >= 2 ? null : 4, total_puzzles: 6, puzzle_results: i >= 2 ? '' : '1,1,1,1,0,', puzzle_hints: i >= 2 ? '' : '0,1,0,0,2,0' }))
const grading = { 'GET /exercises/e0': FULL, 'GET /exercises/e0/assignments': ASSIGNED }
const openGrading = async (page) => { await page.getByRole('button', { name: 'Grade', exact: true }).first().click(); await page.locator('.ct-dialog [data-id]').first().waitFor() }

const FORK = '6k1/5p1p/4p3/4q3/3nN3/2Q3P1/PP3P1P/6K1 w - - 0 1'
const LESSON = structuredClone(myCourse)
const [VIDEO, , PUZZLE] = LESSON.lessons[0].content
Object.assign(VIDEO, { video_url: 'https://www.youtube.com/watch?v=aaaaaaaaaaa', description: '## Remember\n\n- A fork attacks **two** pieces\n- Look for checks first' })
Object.assign(PUZZLE, { puzzle_fen: FORK, puzzle_moves: 'e4d2 d4e2 g1f1 e2c3', puzzle_instruction: 'Win the queen.', puzzle_hints: '["Look at the king"]' })
const lesson = (course = LESSON) => ({ 'GET /my/courses/c2': course })
const openItem = (n) => async (page) => {
  await page.click('[data-course-id="c2"]')
  await page.locator('[data-go], .ct-lesson-page, .ct-quiz').first().waitFor({ state: 'attached' })
  if (n != null) await page.locator(`[data-go="${n}"]`).first().evaluate((el) => el.click())
  await page.waitForTimeout(200)
}

const OPEN = [
  ['grade-list', 'Exercises', grading, openGrading],
  ['grade-results', 'Exercises', grading, async (page) => { await openGrading(page); await page.getByRole('button', { name: 'Results of Suzuki' }).click() }],
  ['grade-dialog', 'Exercises', grading, async (page) => { await openGrading(page); await page.getByRole('button', { name: 'Quick grade' }).first().click() }],
  ['grade-player', 'Exercises', grading, async (page) => { await openGrading(page); await page.getByRole('button', { name: 'Grade all submitted' }).click(); await page.waitForTimeout(900) }],
  ['edit-fen', 'Reports', { 'GET /puzzles/PZL-4521': { id: 'PZL-4521', fen: FORK } }, (page) => page.getByRole('button', { name: 'Edit FEN' }).first().click()],
  ['lesson-video', 'StudentCourses', lesson(), openItem(0)],
  ['lesson-pdf', 'StudentCourses', lesson(), openItem(4)],
  ['lesson-puzzle', 'StudentCourses', lesson(), openItem(2)],
  ['lesson-puzzle-solving', 'StudentCourses', lesson(), async (page) => { await openItem(2)(page); await page.click('[data-action="solve"]'); await page.waitForTimeout(1200) }],
  ['lesson-phone', 'MobileCourses', lesson(), openItem(0)],
  ['lesson-quiz-phone', 'MobileCourses', lesson(), openItem(5)],
  ['generate-viewer', 'Generate', {}, generated],
  ['report-dialog', 'Generate', {}, async (page) => { await generated(page); await page.getByRole('button', { name: 'Report a problem' }).click() }],
  ['create-exercise', 'Exercises', {}, (page) => page.getByRole('button', { name: 'Create exercise' }).click()],
  ['exercise-menu', 'Exercises', {}, (page) => page.locator('.ct-more').first().click()],
  ['students-tab', 'Exercises', THEMES, async (page) => { await page.click('[data-tab="students"]'); await page.locator('#add-student-btn').waitFor() }],
  ['student-dialog', 'Exercises', THEMES, async (page) => { await page.click('[data-tab="students"]'); await page.click('#add-student-btn') }],
  ['performance-tab', 'Exercises', THEMES, async (page) => { await page.click('[data-tab="performance"]'); await page.waitForTimeout(300) }],
  ['create-puzzle', 'Reports', {}, (page) => page.click('#create-puzzle-btn')],
  ['create-puzzle-board', 'Reports', {}, async (page) => { await page.click('#create-puzzle-btn'); await page.click('.ct-dialog [data-tab="interactive"]'); await page.waitForTimeout(300) }],
  ['create-user', 'Users', { 'GET /students': STUDENTS }, (page) => page.click('#create-user-btn')],
  ['edit-user', 'Users', { 'GET /students': STUDENTS }, (page) => page.locator('[data-action="edit"]').first().click()],
  ['profile', 'Users', {}, () => {}, { hash: '/profile', ready: '.ct-profile-card' }],
  ['profile-phone', 'MobileCourses', {}, () => {}, { hash: '/profile', ready: '.ct-profile-card' }],
  ['composer', 'Courses', {}, async (page) => { await page.locator('.ct-item').last().locator('[data-action="edit"]').click(); await page.locator('#pc-board cg-board').waitFor() }],
  ['uploader', 'GameReview', { 'GET /game-analyses': GAMES }, (page) => page.getByRole('button', { name: /upload|add/i }).first().click()],
  ['games', 'GameReview', { 'GET /game-analyses': GAMES }, () => {}],
  ['videos', 'Courses', { 'GET /videos': VIDEOS, 'GET /videos/folders': ['Tactics'] }, (page) => page.waitForTimeout(300), { hash: '/videos', ready: '.ct-table' }],
  ['student-review', 'StudentExercises', { 'GET /exercises/e11': { ...solveExercise, id: 'e11', puzzles: solveExercise.puzzles.slice(0, 4) } }, async (page) => { await page.click('[data-exercise-id="e11"]'); await page.locator('.ct-solve cg-board').waitFor(); await page.waitForTimeout(900) }],
  ['student-games', 'StudentExercises', { 'GET /game-analyses': GAMES }, () => {}, { hash: '/analysis', ready: '.ct-table', view: PHONE }]
]

// The artboards show the admin's screens on a desktop only; on a phone everything must fit and stay reachable.
const ADMIN = SCREENS.filter((s) => s.role === 'admin').map((s) => [s.board.toLowerCase(), s.board, {}, undefined])
const ON_PHONES = [...ADMIN, ...OPEN.filter(([, board, , , more]) => drawn(board).role === 'admin' && !more?.view)]
  .map(([name, board, api, prepare, more]) => [`${name}-admin-phone`, board, api, prepare, { ...more, view: PHONE }])

ON_PHONES.push(
  ['more-sections-admin-phone', 'Users', {}, async (page) => {
    await page.getByRole('button', { name: 'More', exact: true }).last().click()
    await expect(page.getByRole('menuitem')).toHaveText(['Reports', 'Videos', 'Analysis'])
    await page.screenshot({ path: test.info().outputPath('menu.png') })
    await page.getByRole('menuitem', { name: 'Reports' }).click()
    await expect(page.getByRole('heading', { name: 'Puzzle reports' })).toBeVisible()
    await expect(page.locator('[data-more]')).toHaveAttribute('aria-current', 'true')
  }, { view: PHONE, api: { ...drawn('Users').api, ...drawn('Reports').api } }],
  ['chosen-lesson-admin-phone', 'Courses', { 'GET /lessons/l1/content': [] }, async (page) => {
    await page.locator('.ct-pane--lessons .ct-pane-link').first().click()
    await expect(page.getByLabel('Lesson title')).toBeInViewport()
  }, { view: PHONE }],
  ['failed-course-admin-phone', 'Courses', {}, async (page) => {
    await page.route('**/api/courses/*', (route) => route.fulfill({ status: 500, json: { success: false, error: 'No connection' } }))
    await page.locator('.ct-pane--courses .ct-pane-item:not([data-selected]) .ct-pane-link').first().click()
    await expect(page.getByText('No connection')).toBeInViewport()
    await page.waitForTimeout(500) // a scroll away would have ended by now
    await expect(page.getByText('No connection')).toBeInViewport()
  }, { view: PHONE }]
)

/** What a finger cannot reach: past the right edge and not in a part that scrolls sideways. */
const outside = (page) => page.evaluate(() => {
  const scrolls = (el) => { for (let p = el.parentElement; p && p !== document.body; p = p.parentElement) if (/auto|scroll/.test(getComputedStyle(p).overflowX) && p.scrollWidth > p.clientWidth) return true; return false }
  const seen = [...document.querySelectorAll('button, input, select, textarea, a, h1, h2, .ct-card')].filter((el) => el.checkVisibility({ visibilityProperty: true, opacityProperty: true }))
  return seen.filter((el) => { const { left, right, width } = el.getBoundingClientRect(); return width > 0 && (right > innerWidth + 1 || left < -1) && !scrolls(el) })
    .map((el) => `${el.tagName}.${el.className} ${(el.getAttribute('aria-label') || el.textContent).trim().slice(0, 30)}`)
})

/** An iPhone zooms into a field with smaller text. */
const smallFields = (page) => page.evaluate(() => [...document.querySelectorAll('input:not([type="radio"], [type="checkbox"], [type="range"], [type="file"]), select, textarea')]
  .filter((el) => el.checkVisibility({ visibilityProperty: true }) && parseFloat(getComputedStyle(el).fontSize) < 16)
  .map((el) => `${el.tagName}#${el.id}.${el.className} ${getComputedStyle(el).fontSize}`))

/** Row menus that lie on the text of their row. */
const coveredTitles = (page) => page.evaluate(() => [...document.querySelectorAll('.ct-pane-item')].filter((row) => {
  const menu = row.querySelector('.ct-more')
  return menu && getComputedStyle(menu).opacity !== '0' && row.querySelector('.ct-pane-text').getBoundingClientRect().right > menu.getBoundingClientRect().left
}).map((row) => row.textContent.trim().slice(0, 30)))

for (const [name, board, api, prepare, more = {}] of [...OPEN, ...ON_PHONES]) {
  test(`${name} opens @undrawn`, async ({ browser }, info) => {
    const screen = { ...drawn(board), ...more }
    const context = await browser.newContext({ viewport: screen.view || DESKTOP, hasTouch: name.endsWith('admin-phone'), isMobile: name.endsWith('admin-phone'), baseURL: info.project.use.baseURL })
    const page = await context.newPage()
    page.setDefaultTimeout(6000)
    await page.route(/youtube/, (route) => route.fulfill({ contentType: 'text/html', body: '' }))
    const errors = []
    page.on('pageerror', (e) => errors.push(e.message))
    try {
      const unanswered = await openApp(page, { ...screen, api: { ...screen.api, ...api }, prepare: prepare || screen.prepare })
      expect(errors, 'page errors').toEqual([])
      expect(unanswered, 'API calls without an answer').toEqual([])
      const squashed = await page.evaluate(() => [...document.querySelectorAll('.ct-tabs')].filter((el) => el.offsetParent && el.clientHeight < 32).length)
      expect(squashed, 'tabs pressed flat').toBe(0)
      if (screen.view === PHONE) {
        expect.soft(await outside(page), 'outside the screen').toEqual([])
        expect.soft(await page.evaluate(() => document.scrollingElement.scrollWidth), 'width of the page').toBeLessThanOrEqual(PHONE.width)
      }
      if (name.endsWith('admin-phone')) {
        expect(await page.evaluate(() => matchMedia('(hover: none)').matches), 'a screen without a mouse').toBe(true)
        expect.soft(await smallFields(page), 'fields an iPhone zooms into').toEqual([])
        expect.soft(await coveredTitles(page), 'titles under a row menu').toEqual([])
      }
      expect(await page.locator('body').innerText()).not.toMatch(/undefined|\[object Object\]|NaN/)
    } finally {
      await page.screenshot({ path: info.outputPath('app.png'), fullPage: name.endsWith('admin-phone') })
      await context.close()
    }
  })
}
