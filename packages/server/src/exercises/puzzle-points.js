/**
 * puzzle-points.js
 * What each puzzle of an exercise is worth, and which answers still count.
 *
 * Results per puzzle: '1' solved, '0' wrong, '' open. Help: 0 none, 1 hint, 2 solution opened.
 * The browser shows the same points: packages/client/src/student/puzzle-points.js.
 */

export const HINT = 1
export const SOLUTION = 2
const AFTER_HINT = 0.75

/** @returns {Array<{ result: '1'|'0'|'', help: 0|1|2 }>} one entry per puzzle */
export function readAnswers(resultsText, helpText, count) {
  const [results, help] = [resultsText, helpText].map((text) => String(text || '').split(',').map((part) => part.trim()))
  return Array.from({ length: count }, (_, i) => ({
    result: ['0', '1'].includes(results[i]) ? results[i] : '',
    help: help[i] === '2' ? SOLUTION : help[i] === '1' ? HINT : 0
  }))
}

export function pointsOf({ result, help }) {
  if (result !== '1' || help === SOLUTION) return 0
  return help === HINT ? AFTER_HINT : 1
}

export const totalPoints = (answers) => answers.reduce((sum, answer) => sum + pointsOf(answer), 0)

/** A puzzle with a result is settled; help is never taken back; an opened solution settles the puzzle. */
export function mergeAttempt(stored, sent) {
  return stored.map((old, i) => {
    if (old.result) return old
    const help = Math.max(old.help, sent[i].help)
    return { result: help === SOLUTION ? '0' : sent[i].result, help }
  })
}

/** The teacher's marks win; a puzzle without a mark keeps what the student did. */
export const applyMarks = (stored, marks) => stored.map((old, i) => ({ ...old, result: marks[i].result || old.result }))

/** The columns of a student's exercise for these answers. */
export const asColumns = (answers) => ({
  score: totalPoints(answers),
  puzzle_results: answers.map((a) => a.result).join(','),
  puzzle_hints: answers.map((a) => a.help).join(',')
})
