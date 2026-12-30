/** Open one of the student's exercises: to solve while it is open, to review afterwards. */

import { openExercisePuzzleViewer } from '../exercises/ExercisePuzzleViewer.js'
import { addToSyncQueue, clearSyncQueueItem, getSyncQueue } from '../shared/offline-storage.js'
import { flushSyncQueue, holdUrl } from '../shared/sync-manager.js'
import { showToast } from '../shared/toast.js'
import { createSolveProgress, isLocked, nextOpen, withAnswers } from './solve-progress.js'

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

const refused = (error) => [400, 404].includes(error?.status)

/** Wrong moves of one exercise that the server has not confirmed, kept over a reload. */
function wrongStore(assignmentId) {
  const key = `chess_wrong_moves_${assignmentId}`
  return {
    load() {
      try {
        const saved = JSON.parse(localStorage.getItem(key))
        // Before wrong moves were counted this was a list of puzzles with at least one.
        return (Array.isArray(saved) ? Object.fromEntries(saved.map((i) => [i, 1])) : saved) || {}
      } catch { return {} }
    },
    store(wrongs) {
      try {
        if (Object.keys(wrongs).length) localStorage.setItem(key, JSON.stringify(wrongs))
        else localStorage.removeItem(key)
      } catch { /* no storage in this browser */ }
    }
  }
}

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
  const closed = isLocked(row)
  if (waiting.length && closed) {
    await drop(waiting)
    showToast('This exercise is closed. Answers that were not sent in time are not counted.', 'error')
  }
  const count = exercise.puzzles.length
  const current = closed ? row : waiting.reduce((shown, { body }) => withAnswers(shown, body, count), row)

  // While the exercise is open only this screen sends its results, so an older one can never land last.
  const release = holdUrl(url)
  let warned = false
  let queued = null // what this visit has put in the queue; every new failure holds at least the same answers
  const progress = createSolveProgress({
    assignment: current,
    count,
    wrongStore: wrongStore(row.id),
    save: async (id, answers) => {
      const send = (body) => apiClient.saveStudentAttempt(id, body)
      try {
        // Older answers first, and each leaves the device only when the server has taken or refused it.
        for (const item of await waitingSaves(url)) {
          await send(item.body).catch((error) => { if (!refused(error)) throw error })
          await clearSyncQueueItem(item.id)
        }
        return await send(answers)
      } catch (error) {
        // Kept on the device at once: the tab may close before the connection is back.
        await addToSyncQueue({ url, method: 'PUT', body: answers }).then(async (added) => {
          if (queued !== null) await clearSyncQueueItem(queued)
          queued = added
        }).catch(() => showToast('Your last answers could not be saved', 'error'))
        throw error
      }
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
    startIndex: progress.locked ? 0 : Math.max(0, nextOpen(progress.results)),
    onClose: () => {
      window.removeEventListener('online', retry)
      closing = progress.retry().finally(release)
      return closing.then(() => {
        flushSyncQueue() // sends what still waits, or shows it and keeps trying
        onClose?.()
      })
    }
  })
}
