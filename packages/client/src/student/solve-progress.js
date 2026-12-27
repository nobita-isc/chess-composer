/**
 * solve-progress.js
 * What a student has done in one exercise, and saving it. No DOM.
 *
 * Each puzzle counts once. It is settled when it is solved, when its solution is opened, or when
 * the student leaves it after a wrong move; playing it again changes nothing. The server keeps
 * the same rule, so what it answers wins over what this page thinks.
 */

import { HINT, parseHelp, parseResults, SOLUTION } from './puzzle-points.js'

/** @returns {number} the first open puzzle; -1 when all are settled */
export const nextOpen = (results) => results.indexOf(null)

export function isPastDeadline({ week_end: weekEnd }, now = new Date()) {
  return Boolean(weekEnd) && now > new Date(`${weekEnd.slice(0, 10)}T23:59:59`)
}

/** Locked exercises open for review only. */
export function isLocked(assignment, now = new Date()) {
  return Boolean(assignment.is_final) || ['graded', 'submitted'].includes(assignment.status) || isPastDeadline(assignment, now)
}

/** The row with answers laid over it that the server does not have yet; settled puzzles stay. */
export function withAnswers(row, { puzzleResults, puzzleHints }, count) {
  const [results, sent] = [row.puzzle_results, puzzleResults].map((text) => parseResults(text, count))
  const [help, sentHelp] = [row.puzzle_hints, puzzleHints].map((text) => parseHelp(text, count))
  results.forEach((result, i) => {
    if (result !== null) return
    help[i] = Math.max(help[i], sentHelp[i])
    results[i] = help[i] === SOLUTION ? false : sent[i]
  })
  return { ...row, puzzle_results: format(results), puzzle_hints: help.join(',') }
}

const mark = (result) => (result === null ? '' : result ? '1' : '0')
const format = (results) => results.map(mark).join(',')

/**
 * @param {object} opts
 * @param {object} opts.assignment - the student's exercise row
 * @param {number} opts.count - number of puzzles
 * @param {(id, answers: { puzzleResults: string, puzzleHints: string }) => Promise<object>} opts.save
 *   gets only the puzzles that changed, the others are empty; answers with the row as it is stored
 * @param {(state: 'saving'|'saved'|'failed') => void} [opts.onState]
 */
export function createSolveProgress({ assignment, count, save, onState, now = new Date() }) {
  const locked = isLocked(assignment, now)
  const results = parseResults(assignment.puzzle_results, count)
  const help = parseHelp(assignment.puzzle_hints, count)
  const tried = new Set() // puzzles with a wrong move on this visit
  let changed = new Set() // puzzles the server does not know the state of
  let running = null
  let onChange = null

  const answersOf = (puzzles) => ({
    puzzleResults: results.map((r, i) => (puzzles.has(i) ? mark(r) : '')).join(','),
    puzzleHints: help.map((h, i) => (puzzles.has(i) && h ? String(h) : '')).join(',')
  })

  /** Another tab may have settled a puzzle first, or the teacher has reset the exercise. */
  function takeOver(row) {
    if (row?.puzzle_results === undefined) return
    const stored = { results: parseResults(row.puzzle_results, count), help: parseHelp(row.puzzle_hints, count) }
    const different = results.flatMap((result, i) => (!changed.has(i) && (result !== stored.results[i] || help[i] !== stored.help[i]) ? [i] : []))
    different.forEach((i) => { results[i] = stored.results[i]; help[i] = stored.help[i] })
    if (different.length) onChange?.(different)
  }

  // One save at a time; a change made meanwhile is sent when it returns.
  async function send() {
    while (changed.size) {
      const sending = changed
      changed = new Set()
      onState?.('saving')
      try {
        takeOver(await save(assignment.id, answersOf(sending)))
      } catch {
        changed = new Set([...sending, ...changed])
        onState?.('failed')
        return
      }
    }
    onState?.('saved')
  }

  const flush = () => {
    if (locked || !changed.size) return running || Promise.resolve()
    running ||= send().finally(() => { running = null })
    return running
  }

  const counts = (i) => !locked && results[i] === null
  const change = (i, result, helped = help[i]) => {
    if (!counts(i)) return
    results[i] = result
    help[i] = Math.max(help[i], helped)
    changed.add(i)
    flush()
  }

  return {
    locked,
    results,
    help,
    /** What happens on this puzzle still changes the score. */
    counts,
    solved: (i) => change(i, true),
    wrongMove(i) { tried.add(i) },
    hint(i) { if (!help[i]) change(i, null, HINT) },
    solutionShown: (i) => change(i, false, SOLUTION),
    leave(i) { if (tried.has(i)) change(i, false) },
    /** @param {(puzzles: number[]) => void} listener - told when the server had something else */
    onServerChange(listener) { onChange = listener },
    /** @returns {object|null} what the server does not have yet */
    unsaved: () => (changed.size ? answersOf(changed) : null),
    retry: flush,
    settled: async () => { while (running) await running }
  }
}
