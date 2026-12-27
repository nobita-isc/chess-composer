/**
 * puzzle-points.js
 * What each puzzle of an exercise is worth and how it went, in words. No DOM.
 * The server decides the score: packages/server/src/exercises/puzzle-points.js has the same rule.
 */

export const HINT = 1
export const SOLUTION = 2

const split = (text, count) => { const parts = String(text || '').split(','); return Array.from({ length: count }, (_, i) => (parts[i] || '').trim()) }

/** @returns {Array<true|false|null>} solved, wrong, open */
export const parseResults = (text, count) => split(text, count).map((r) => (r === '1' ? true : r === '0' ? false : null))

/** @returns {Array<0|1|2>} no help, hint, solution opened */
export const parseHelp = (text, count) => split(text, count).map((h) => (h === '2' ? SOLUTION : h === '1' ? HINT : 0))

export function pointsOf(result, help) {
  if (result !== true || help === SOLUTION) return 0
  return help === HINT ? 0.75 : 1
}

export const totalPoints = (results, help) => results.reduce((sum, result, i) => sum + pointsOf(result, help[i]), 0)

/** "2.75 of 4 points" */
export const scoreText = (score, total) => `${Number(score) || 0} of ${Number(total) || 0} point${Number(total) === 1 ? '' : 's'}`

/** How a puzzle went. @returns {{ text: string, kind: string, icon: string|null }} kind of badge() */
export function outcome(result, help) {
  if (help === SOLUTION) return { text: 'Solution opened', kind: 'danger', icon: 'eye' }
  if (result === true) return help === HINT ? { text: 'Solved with a hint', kind: 'info', icon: 'bulb' } : { text: 'Solved', kind: 'success', icon: 'check' }
  if (result === false) return { text: help === HINT ? 'Wrong, with a hint' : 'Wrong', kind: 'danger', icon: 'close' }
  return { text: help === HINT ? 'Open, hint used' : 'Open', kind: 'neutral', icon: null }
}

/** Results, help and points of a row of student_exercises. */
export function readRow(row) {
  const count = Number(row.total_puzzles) || 0
  const results = parseResults(row.puzzle_results, count)
  const help = parseHelp(row.puzzle_hints, count)
  return { results, help, done: results.filter((r) => r !== null).length, points: totalPoints(results, help) }
}
