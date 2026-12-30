/**
 * solve-progress.js
 * What a student has done in one exercise, and saving it. No DOM.
 *
 * Each puzzle counts once. It is settled when it is solved or when its solution is opened; playing
 * it again changes nothing. Until then every wrong move is counted and saved at once, and the
 * student may leave and come back. The server keeps the same rule, so what it answers wins over
 * what this page thinks.
 */

import { HINT, parseHelp, parseResults, parseWrongs, SOLUTION } from './puzzle-points.js'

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
export function withAnswers(row, { puzzleResults, puzzleHints, puzzleWrongs }, count) {
  const [results, sent] = [row.puzzle_results, puzzleResults].map((text) => parseResults(text, count))
  const [help, sentHelp] = [row.puzzle_hints, puzzleHints].map((text) => parseHelp(text, count))
  const [wrongs, sentWrongs] = [row.puzzle_wrongs, puzzleWrongs].map((text) => parseWrongs(text, count))
  results.forEach((result, i) => {
    if (result !== null) return
    // "Wrong" without the solution was sent by a page from before wrong moves were counted: one wrong move.
    const leftWrong = sent[i] === false && sentHelp[i] !== SOLUTION
    help[i] = Math.max(help[i], sentHelp[i])
    wrongs[i] = Math.max(wrongs[i], sentWrongs[i], leftWrong ? 1 : 0)
    results[i] = help[i] === SOLUTION ? false : sent[i] || null
  })
  return { ...row, puzzle_results: format(results), puzzle_hints: help.join(','), puzzle_wrongs: wrongs.join(',') }
}

const mark = (result) => (result === null ? '' : result ? '1' : '0')
const format = (results) => results.map(mark).join(',')

/**
 * @param {object} opts
 * @param {object} opts.assignment - the student's exercise row
 * @param {number} opts.count - number of puzzles
 * @param {(id, answers: { puzzleResults: string, puzzleHints: string, puzzleWrongs: string }) => Promise<object>} opts.save
 *   gets only the puzzles that changed, the others are empty; answers with the row as it is stored
 * @param {{ load: () => Record<string, number>, store: (wrongs: Record<string, number>) => void }} [opts.wrongStore]
 *   keeps wrong moves the server has not confirmed, by puzzle, when the page is closed or loaded again during a save
 * @param {(state: 'saving'|'saved'|'failed') => void} [opts.onState]
 */
export function createSolveProgress({ assignment, count, save, onState, wrongStore, now = new Date() }) {
  const locked = isLocked(assignment, now)
  const results = parseResults(assignment.puzzle_results, count)
  const help = parseHelp(assignment.puzzle_hints, count)
  const wrongs = parseWrongs(assignment.puzzle_wrongs, count)
  let changed = new Set() // puzzles the server does not know the state of
  const unconfirmed = new Set() // puzzles with wrong moves the server has not answered with
  const storeWrongs = () => wrongStore?.store(Object.fromEntries([...unconfirmed].map((i) => [i, wrongs[i]])))
  let running = null
  let onChange = null

  const answersOf = (puzzles) => ({
    puzzleResults: results.map((r, i) => (puzzles.has(i) ? mark(r) : '')).join(','),
    puzzleHints: help.map((h, i) => (puzzles.has(i) && h ? String(h) : '')).join(','),
    puzzleWrongs: wrongs.map((w, i) => (puzzles.has(i) && w ? String(w) : '')).join(',')
  })

  /** Another tab may have settled a puzzle first, or the teacher has reset the exercise. */
  function takeOver(row) {
    if (row?.puzzle_results === undefined) return
    const stored = { results: parseResults(row.puzzle_results, count), help: parseHelp(row.puzzle_hints, count), wrongs: row.puzzle_wrongs === undefined ? wrongs : parseWrongs(row.puzzle_wrongs, count) }
    const different = results.flatMap((result, i) => (!changed.has(i) && (result !== stored.results[i] || help[i] !== stored.help[i] || wrongs[i] !== stored.wrongs[i]) ? [i] : []))
    const reopened = different.filter((i) => results[i] !== null && stored.results[i] === null)
    different.forEach((i) => { results[i] = stored.results[i]; help[i] = stored.help[i]; wrongs[i] = stored.wrongs[i] })
    if (different.length) onChange?.(different, reopened)
  }

  // One save at a time; a change made meanwhile is sent when it returns.
  async function send() {
    while (changed.size) {
      const sending = changed
      changed = new Set()
      onState?.('saving')
      try {
        const row = await save(assignment.id, answersOf(sending))
        takeOver(row)
        if (row?.puzzle_wrongs !== undefined) { // a server from before this column confirms nothing
          sending.forEach((i) => { if (!changed.has(i)) unconfirmed.delete(i) })
          storeWrongs()
        }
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

  // Wrong moves of an earlier visit that never got an answer.
  for (const [key, count] of Object.entries(wrongStore?.load() || {})) {
    const i = Number(key)
    if (!counts(i) || !(count > wrongs[i])) continue
    wrongs[i] = count
    unconfirmed.add(i)
    changed.add(i)
  }
  storeWrongs()
  flush()

  return {
    locked,
    results,
    help,
    /** Wrong moves per puzzle before it was settled. */
    wrongs,
    /** What happens on this puzzle still changes the score. */
    counts,
    solved: (i) => change(i, true),
    wrongMove(i) {
      if (!counts(i)) return
      wrongs[i]++
      unconfirmed.add(i)
      storeWrongs()
      change(i, null)
    },
    hint(i) { if (!help[i]) change(i, null, HINT) },
    solutionShown: (i) => change(i, false, SOLUTION),
    /** @param {(puzzles: number[], reopened: number[]) => void} listener - told when the server had something else */
    onServerChange(listener) { onChange = listener },
    /** @returns {object|null} what the server does not have yet */
    unsaved: () => (changed.size ? answersOf(changed) : null),
    retry: flush,
    settled: async () => { while (running) await running }
  }
}
