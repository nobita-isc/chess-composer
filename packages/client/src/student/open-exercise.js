/** Open one of the student's exercises: to solve while it is open, to review afterwards. */

import { openExercisePuzzleViewer } from '../exercises/ExercisePuzzleViewer.js'
import { addToSyncQueue, clearSyncQueueItem, getSyncQueue } from '../shared/offline-storage.js'
import { flushSyncQueue, holdUrl } from '../shared/sync-manager.js'
import { showToast } from '../shared/toast.js'
import { createSolveProgress, isLocked, nextUnsolved } from './solve-progress.js'

/** The last save of the exercise that was open before; the next one must not start from older results. */
let closing = Promise.resolve()

/** Results that never reached the server, oldest first. */
async function waitingSaves(url) {
  try {
    return (await getSyncQueue()).filter((item) => item.url === url)
  } catch {
    return [] // no offline storage in this browser
  }
}

const drop = async (items) => { for (const item of items) await clearSyncQueueItem(item.id) }

/**
 * @param {object} apiClient
 * @param {object} assignment - row of the student's exercise list; its results may be out of date
 * @param {{ backLabel?: string, onClose?: () => void }} [opts]
 */
export async function openStudentExercise(apiClient, assignment, { backLabel = 'My exercises', onClose } = {}) {
  await closing
  await flushSyncQueue()
  const [exercise, rows] = await Promise.all([
    apiClient.getExercise(assignment.exercise_id),
    apiClient.getStudentExercises(assignment.student_id)
  ])
  if (!exercise?.puzzles?.length) throw new Error('This exercise has no puzzles')
  const row = rows.find((r) => r.id === assignment.id)
  if (!row) throw new Error('This exercise is no longer assigned to you')

  const url = `${apiClient.baseUrl}/student-exercises/${row.id}/attempt`
  const waiting = await waitingSaves(url)
  const newest = waiting.at(-1)?.body
  const closed = isLocked(row)
  if (newest && closed) {
    await drop(waiting)
    showToast('This exercise is closed. Answers that were not sent in time are not counted.', 'error')
  }
  const current = newest && !closed ? { ...row, puzzle_results: newest.puzzleResults, puzzle_hints: newest.puzzleHints } : row

  // While the exercise is open only this screen sends its results, so an older one can never land last.
  const release = holdUrl(url)
  let warned = false
  const progress = createSolveProgress({
    assignment: current,
    count: exercise.puzzles.length,
    save: async (id, score, puzzleResults, puzzleHints) => {
      const older = await waitingSaves(url)
      try {
        await apiClient.saveStudentAttempt(id, score, puzzleResults, puzzleHints)
      } catch (error) {
        // Kept on the device at once: the tab may close before the connection is back.
        await addToSyncQueue({ url, method: 'PUT', body: { score, puzzleResults, puzzleHints } })
          .then(() => drop(older))
          .catch(() => showToast('Your last answers could not be saved', 'error'))
        throw error
      }
      await drop(older).catch(() => {})
    },
    onState: (state) => {
      if (state === 'failed' && !warned) showToast('Your progress is not saved yet. Keep going, we will try again.', 'error')
      if (state === 'saved' && warned) showToast('Your progress is saved')
      if (state !== 'saving') warned = state === 'failed'
    }
  })
  const retry = () => progress.retry()
  window.addEventListener('online', retry)

  openExercisePuzzleViewer({ ...exercise, name: row.exercise_name || exercise.name, week_start: row.week_start }, {
    progress,
    backLabel,
    startIndex: progress.locked ? 0 : Math.max(0, nextUnsolved(progress.results)),
    onClose: () => {
      window.removeEventListener('online', retry)
      closing = progress.retry().finally(release)
      return closing.then(() => {
        if (progress.unsaved()) flushSyncQueue() // shows what is unsaved and keeps trying
        onClose?.()
      })
    }
  })
}
