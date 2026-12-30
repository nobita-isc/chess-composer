/**
 * Every designed screen: how to open it in the app, and which differences are intended.
 * `ignore` matches by text; each entry needs its reason next to it.
 */

import {
  allStudentExercises, course, courses, exercises, generatedPuzzles, lessonContent, myCourse, myCourses, reports, reviewedGame,
  solveExercise, studentExercises, themeAnalytics, users
} from './sample-data.js'

export const DESKTOP = { width: 1440, height: 900 }
export const PHONE = { width: 390, height: 844 }

const MORE = /^M12 5v\.1M12 12v\.1M12 19v\.1/ // "More" menu on table rows: actions the design does not draw
const STATS = { totalPuzzles: 5400000, themes: ['fork', 'pin', 'backrankmate'].map((theme) => ({ theme, count: 10 })) }
const admin = (api) => ({ 'GET /themes/stats': STATS, ...api })
const student = (api) => ({ 'GET /students/s1/exercises': studentExercises, 'GET /exercises/e12': solveExercise, ...api })
const learning = student({ 'GET /my/courses': myCourses, 'GET /my/courses/c2': myCourse, 'GET /my/gamification': { total_xp: 280, current_streak: 0 } })
const scores = student({ 'GET /students/s1/exercises': allStudentExercises, 'GET /students/s1/theme-analytics': themeAnalytics })
const TREND = /^Up \d+%|^from last month$/ // the sample scores do not add up to the drawn change
/** How points are counted was added for the students after the artboards were approved; the rest is compared without it. */
const withoutPointRules = (page) => page.evaluate(() => document.querySelectorAll('.ct-point-rules').forEach((el) => el.remove()))
/** The artboards count "3 of 4 correct"; the app counts points, because a hint costs a quarter. Compared with the drawn word. */
const asDrawn = async (page) => {
  await withoutPointRules(page)
  await page.evaluate(() => document.querySelectorAll('.ct-score strong').forEach((el) => { el.textContent = el.textContent.replace('points', 'correct') }))
}
const EXTRAS = [/^Solution$/, /^M2 12s4-7/, /^Rated 1466/, /w - -|b - -/, /^M9 9h/] // kept from the old viewer: solution, rating, FEN

/** One move played, the queen picked up, and Next as drawn: the app leaves it usable so a puzzle can be skipped. */
const playOneMove = async (page) => {
  await page.click('.ct-current, [data-exercise-id="e12"]')
  const board = page.locator('.ct-solve cg-board')
  const click = async (square) => {
    const box = await board.boundingBox()
    await page.mouse.click(box.x + ((square.charCodeAt(0) - 97 + 0.5) * box.width) / 8, box.y + ((8 - Number(square[1]) + 0.5) * box.height) / 8)
  }
  await page.waitForTimeout(1100)
  await click('h4')
  await click('g6')
  await page.locator('.ct-solve-move', { hasText: 'Kg8' }).waitFor()
  await page.waitForTimeout(300)
  await click('f6')
  await withoutPointRules(page)
  await page.evaluate(() => { document.querySelector('[data-action="next"]').disabled = true })
}

export const SCREENS = [
  { board: 'Login', tag: '@shell', view: DESKTOP, hash: '/login', ready: '#login-form', ignore: [/^M2 12s4-7/] /* show password, kept from the old form */ },
  { board: 'MobileLogin', tag: '@shell', view: PHONE, hash: '/login', ready: '#login-form', ignore: [/^M2 12s4-7/] },
  {
    board: 'Generate', tag: '@admin', view: DESKTOP, role: 'admin', hash: '/generate', ready: '#generate-btn',
    api: admin({ 'POST /puzzles/generate': generatedPuzzles }),
    prepare: async (page) => { await page.locator('#results .ct-state').waitFor(); await page.click('#generate-btn'); await page.locator('.ct-puzzle-card').first().waitFor() }
  },
  {
    board: 'Exercises', tag: '@admin', view: DESKTOP, role: 'admin', hash: '/exercises', ready: '.ct-table',
    api: admin({ 'GET /exercises': exercises, 'GET /exercises/current-week': { week_start: '2026-03-16', week_end: '2026-03-22', has_exercise: true } }),
    ignore: [MORE]
  },
  {
    board: 'Reports', tag: '@admin', view: DESKTOP, role: 'admin', hash: '/reports', ready: '.ct-table',
    api: admin({ 'GET /reports': { reports, total: 4 }, 'GET /reports/stats': { totalReports: 24, pendingReports: 7, dismissedReports: 5, blockedPuzzles: 12 } }),
    ignore: [MORE, /^3 this week$/, /^5 dismissed$/ /* no weekly count in the data */, /^Show dismissed reports$/, /^true$/ /* existing filter, kept below the table */]
  },
  {
    board: 'Users', tag: '@admin', view: DESKTOP, role: 'admin', hash: '/users', ready: '.ct-table',
    api: admin({ 'GET /users': [...users, ...Array.from({ length: 10 }, (_, i) => ({ ...users[1], id: `x${i}` })), { ...users[0], id: 'a2', username: 'b' }], 'GET /students': [] }),
    prepare: (page) => page.evaluate(() => [...document.querySelectorAll('.ct-table tbody tr')].slice(3).forEach((r) => r.remove())), // 14 accounts counted, 3 drawn
    ignore: [/^8 active this week$/, /^Own exercises and courses$/ /* activity is not recorded */]
  },
  {
    board: 'Courses', tag: '@admin', view: DESKTOP, role: 'admin', hash: '/courses', ready: '.ct-item',
    storage: { 'cm-selection': JSON.stringify({ courseId: 'c2', lessonId: 'l2' }) },
    api: admin({ 'GET /courses': courses, 'GET /courses/c2': course, 'GET /lessons/l2/content': lessonContent }),
    ignore: [MORE]
  },
  {
    board: 'GameReview', tag: '@review', view: DESKTOP, role: 'admin', hash: '/analysis', ready: '[data-row]', boardAsOne: true,
    api: admin({ 'GET /game-analyses': [reviewedGame], 'GET /game-analyses/g1': reviewedGame }),
    prepare: async (page) => { await page.click('[data-action="open"]'); await page.click('[data-ply="7"]'); await page.waitForFunction(() => !document.querySelector('.ct-eval-white').getAnimations().length) }
  },
  { board: 'StudentExercises', tag: '@student', view: DESKTOP, role: 'student', hash: '/my-exercises', ready: '.ct-current', api: student({}), prepare: asDrawn },
  { board: 'MobileExercises', tag: '@student', view: PHONE, role: 'student', hash: '/my-exercises', ready: '.ct-current', api: student({ 'GET /students/s1/exercises': studentExercises.slice(0, 3) }), prepare: asDrawn },
  { board: 'Solve', tag: '@student', view: DESKTOP, role: 'student', hash: '/my-exercises', ready: '.ct-current', api: student({ 'PUT /student-exercises/a-e12/attempt': {} }), boardAsOne: true, prepare: playOneMove, ignore: EXTRAS },
  { board: 'MobileSolve', tag: '@student', view: PHONE, role: 'student', hash: '/my-exercises', ready: '.ct-current', api: student({ 'PUT /student-exercises/a-e12/attempt': {} }), boardAsOne: true, prepare: playOneMove, ignore: EXTRAS.slice(2) },
  { board: 'StudentCourses', tag: '@student', view: DESKTOP, role: 'student', hash: '/courses', ready: '.ct-course', api: learning },
  { board: 'MobileCourses', tag: '@student', view: PHONE, role: 'student', hash: '/courses', ready: '.ct-course', api: learning },
  {
    board: 'LessonPlayer', tag: '@student', view: DESKTOP, role: 'student', hash: '/courses', ready: '.ct-course', api: learning, boardAsOne: true,
    prepare: async (page) => {
      await page.click('[data-course-id="c2"]')
      await page.locator('.ct-quiz-option').nth(1).click()
      await page.evaluate(() => document.querySelectorAll('.ct-lesson-group')[2].remove()) // 20 items counted, two lessons drawn
    }
  },
  {
    board: 'Performance', tag: '@student', view: DESKTOP, role: 'student', hash: '/performance', ready: '.ct-bars', api: scores, ignore: [TREND],
    prepare: (page) => page.evaluate(() => [...document.querySelectorAll('tbody tr')].slice(3).forEach((r) => r.remove())) // 8 graded, 3 drawn
  },
  { board: 'MobileStats', tag: '@student', view: PHONE, role: 'student', hash: '/performance', ready: '.ct-bars', api: scores, ignore: [TREND, /^Show themes and all results$/] }
]
