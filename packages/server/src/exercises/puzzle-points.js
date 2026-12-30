/**
 * puzzle-points.js
 * What each puzzle of an exercise is worth, and which answers still count.
 *
 * Results per puzzle: '1' solved, '0' wrong, '' open. Help: 0 none, 1 hint, 2 solution opened.
 * Wrongs: how many wrong moves the student played before the puzzle was settled.
 * The browser shows the same points: packages/client/src/student/puzzle-points.js.
 */

export const HINT = 1
export const SOLUTION = 2
const AFTER_HINT = 0.75
const AFTER_WRONG = 0.5
const MOST_WRONGS = 999

const wrongCount = (text) => (/^\d+$/.test(text || '') ? Math.min(Number(text), MOST_WRONGS) : 0)

/** @returns {Array<{ result: '1'|'0'|'', help: 0|1|2, wrongs: number }>} one entry per puzzle */
export function readAnswers({ results: resultsText, help: helpText, wrongs: wrongsText }, count) {
  const [results, help, wrongs] = [resultsText, helpText, wrongsText].map((text) => String(text || '').split(',').map((part) => part.trim()))
  return Array.from({ length: count }, (_, i) => ({
    result: ['0', '1'].includes(results[i]) ? results[i] : '',
    help: help[i] === '2' ? SOLUTION : help[i] === '1' ? HINT : 0,
    wrongs: wrongCount(wrongs[i])
  }))
}

/** The answers in a row of student_exercises. */
export const storedAnswers = (row) =>
  readAnswers({ results: row.puzzle_results, help: row.puzzle_hints, wrongs: row.puzzle_wrongs }, row.total_puzzles || 0)

export function pointsOf({ result, help, wrongs = 0 }) {
  if (result !== '1' || help === SOLUTION) return 0
  if (wrongs > 0) return AFTER_WRONG // a hint on top costs nothing more
  return help === HINT ? AFTER_HINT : 1
}

export const totalPoints = (answers) => answers.reduce((sum, answer) => sum + pointsOf(answer), 0)

/**
 * A puzzle with a result is settled; help and wrong moves are never taken back; an opened solution settles the puzzle.
 * A sent '0' without the solution comes from a page that still settled a puzzle after a wrong move:
 * it is one wrong move, and the puzzle stays open.
 */
export function mergeAttempt(stored, sent) {
  return stored.map((old, i) => {
    if (old.result) return old
    const help = Math.max(old.help, sent[i].help)
    const leftWrong = sent[i].result === '0' && sent[i].help !== SOLUTION
    const wrongs = Math.max(old.wrongs, sent[i].wrongs, leftWrong ? 1 : 0)
    return { result: help === SOLUTION ? '0' : sent[i].result === '1' ? '1' : '', help, wrongs }
  })
}

/** The teacher's marks win; a puzzle without a mark keeps what the student did. */
export const applyMarks = (stored, marks) => stored.map((old, i) => ({ ...old, result: marks[i].result || old.result }))

/** The columns of a student's exercise for these answers. */
export const asColumns = (answers) => ({
  score: totalPoints(answers),
  puzzle_results: answers.map((a) => a.result).join(','),
  puzzle_hints: answers.map((a) => a.help).join(','),
  puzzle_wrongs: answers.map((a) => a.wrongs).join(',')
})
