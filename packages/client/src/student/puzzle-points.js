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

/** @returns {number[]} wrong moves before the puzzle was settled */
export const parseWrongs = (text, count) => split(text, count).map((w) => (/^\d+$/.test(w) ? Number(w) : 0))

/** What the student is told, word for word the rule of pointsOf(). */
export const POINT_RULES = 'Solved without a wrong move: 1 point. With a hint: 0.75. After a wrong move, one or more: 0.5 at most. Solution opened or not solved: 0.'

export const wrongMoves = (count) => `${count} wrong move${count === 1 ? '' : 's'}`

export function pointsOf(result, help, wrongs = 0) {
  if (result !== true || help === SOLUTION) return 0
  if (wrongs > 0) return 0.5
  return help === HINT ? 0.75 : 1
}

export const totalPoints = (results, help, wrongs = []) => results.reduce((sum, result, i) => sum + pointsOf(result, help[i], wrongs[i]), 0)

/** "2.75 of 4 points" */
export const scoreText = (score, total) => `${Number(score) || 0} of ${Number(total) || 0} point${Number(total) === 1 ? '' : 's'}`

/** How a puzzle went. @returns {{ text: string, kind: string, icon: string|null }} kind of badge() */
export function outcome(result, help, wrongs = 0) {
  if (wrongs > 0 && help !== SOLUTION && result !== false) {
    const tried = `${wrongMoves(wrongs)}${help === HINT ? ' and a hint' : ''}`
    return result ? { text: `Solved after ${tried}`, kind: 'warning', icon: 'check' } : { text: `Open, ${tried}`, kind: 'neutral', icon: null }
  }
  if (help === SOLUTION) return { text: 'Solution opened', kind: 'danger', icon: 'eye' }
  if (result === true) return help === HINT ? { text: 'Solved with a hint', kind: 'info', icon: 'bulb' } : { text: 'Solved', kind: 'success', icon: 'check' }
  if (result === false) return { text: help === HINT ? 'Wrong, with a hint' : 'Wrong', kind: 'danger', icon: 'close' }
  return { text: help === HINT ? 'Open, hint used' : 'Open', kind: 'neutral', icon: null }
}

/** Results, help, wrong moves and points of a row of student_exercises. started: something was played or opened. */
export function readRow(row) {
  const count = Number(row.total_puzzles) || 0
  const results = parseResults(row.puzzle_results, count)
  const help = parseHelp(row.puzzle_hints, count)
  const wrongs = parseWrongs(row.puzzle_wrongs, count)
  const started = results.some((r, i) => r !== null || help[i] > 0 || wrongs[i] > 0)
  return { results, help, wrongs, started, done: results.filter((r) => r !== null).length, points: totalPoints(results, help, wrongs) }
}
