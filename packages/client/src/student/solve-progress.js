/**
 * solve-progress.js
 * What a student has solved in one exercise, and saving it. No DOM.
 *
 * Results are '1' (solved), '0' (wrong) or empty (open) per puzzle, comma separated. A puzzle is
 * wrong when the student leaves it after a wrong move, or opens its solution; it can still be
 * solved on a later visit. Hints are '1' where a hint or the solution was used.
 */

export function parseResults(text, count) {
  const parts = String(text || '').split(',')
  return Array.from({ length: count }, (_, i) => (parts[i] === '1' ? true : parts[i] === '0' ? false : null))
}

const formatResults = (results) => results.map((r) => (r === true ? '1' : r === false ? '0' : '')).join(',')

/** @returns {number} the first puzzle to work on: open ones, then wrong ones; -1 when all are solved */
export function nextUnsolved(results) {
  const open = results.indexOf(null)
  return open >= 0 ? open : results.indexOf(false)
}

export function isPastDeadline({ week_end: weekEnd }, now = new Date()) {
  return Boolean(weekEnd) && now > new Date(`${weekEnd.slice(0, 10)}T23:59:59`)
}

/** Locked exercises open for review only. */
export function isLocked(assignment, now = new Date()) {
  return Boolean(assignment.is_final) || ['graded', 'submitted'].includes(assignment.status) || isPastDeadline(assignment, now)
}

/**
 * @param {object} opts
 * @param {object} opts.assignment - the student's exercise row
 * @param {number} opts.count - number of puzzles
 * @param {(id, score, puzzleResults, puzzleHints) => Promise} opts.save
 * @param {(state: 'saving'|'saved'|'failed') => void} [opts.onState]
 */
export function createSolveProgress({ assignment, count, save, onState, now = new Date() }) {
  const locked = isLocked(assignment, now)
  const results = parseResults(assignment.puzzle_results, count)
  const hints = parseResults(assignment.puzzle_hints, count).map((h) => h === true)
  const tried = new Set() // puzzles with a wrong move on this visit
  const givenUp = new Set() // puzzles whose solution was opened on this visit
  let dirty = false
  let running = null

  const snapshot = () => ({
    score: results.filter((r) => r === true).length,
    puzzleResults: formatResults(results),
    puzzleHints: hints.map((h) => (h ? '1' : '0')).join(',')
  })

  // One save at a time; a change made meanwhile is sent when it returns.
  async function send() {
    while (dirty) {
      dirty = false
      onState?.('saving')
      const s = snapshot()
      try {
        await save(assignment.id, s.score, s.puzzleResults, s.puzzleHints)
      } catch {
        dirty = true
        onState?.('failed')
        return
      }
    }
    onState?.('saved')
  }

  const flush = () => {
    if (locked || !dirty) return running || Promise.resolve()
    running ||= send().finally(() => { running = null })
    return running
  }

  const set = (i, value) => {
    if (locked || results[i] === value) return
    results[i] = value
    dirty = true
    flush()
  }

  return {
    locked,
    results,
    solved(i) { if (!givenUp.has(i)) set(i, true) },
    wrongMove(i) { tried.add(i) },
    /** Saved together with the puzzle's result. */
    hint(i) { if (!locked) hints[i] = true },
    solutionShown(i) {
      if (locked || results[i] === true) return
      givenUp.add(i)
      hints[i] = true
      set(i, false)
    },
    leave(i) { if (results[i] === null && tried.has(i)) set(i, false) },
    /** @returns {object|null} what the server does not have yet */
    unsaved: () => (dirty ? snapshot() : null),
    retry: flush,
    settled: async () => { while (running) await running }
  }
}
