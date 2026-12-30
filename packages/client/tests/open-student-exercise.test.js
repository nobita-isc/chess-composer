// @vitest-environment jsdom
/** A student's answers survive failed saves and quick reopening, and older results never replace newer ones. */
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { asColumns, mergeAttempt, readAnswers, storedAnswers } from '../../server/src/exercises/puzzle-points.js'

let queue = []
let viewer
let nextId = 1
vi.mock('../src/shared/offline-storage.js', () => ({
  getSyncQueue: async () => [...queue],
  addToSyncQueue: async (item) => { const id = `q${nextId++}`; queue.push({ id, ...item }); return id },
  clearSyncQueueItem: async (id) => { queue = queue.filter((i) => i.id !== id) }
}))
vi.mock('../src/exercises/ExercisePuzzleViewer.js', () => ({ openExercisePuzzleViewer: (exercise, opts) => { viewer = opts } }))
vi.mock('../src/shared/toast.js', () => ({ showToast: vi.fn() }))
const { openStudentExercise } = await import('../src/student/open-exercise.js')
const { flushSyncQueue, initSyncManager } = await import('../src/shared/sync-manager.js')

const listed = { id: 'a1', student_id: 's1', exercise_id: 'e1', status: 'assigned', puzzle_results: null, puzzle_hints: null, total_puzzles: 3 }
const URL = '/api/student-exercises/a1/attempt'

/** A server that keeps answers by the real rules. */
function server({ row = {}, online = true } = {}) {
  const state = { online, row: { ...listed, ...row } }
  const save = async ({ puzzleResults: results, puzzleHints: help, puzzleWrongs: wrongs }) => {
    if (!state.online) throw new TypeError('Failed to fetch')
    Object.assign(state.row, asColumns(mergeAttempt(storedAnswers(state.row), readAnswers({ results, help, wrongs }, 3))))
    return { ...state.row }
  }
  return {
    state,
    baseUrl: '/api',
    getExercise: async () => ({ puzzles: [{}, {}, {}] }),
    getStudentExercises: async () => [{ ...state.row }],
    saveStudentAttempt: vi.fn((id, answers) => save(answers)),
    send: vi.fn((item) => save(item.body))
  }
}
const waiting = (puzzleResults, puzzleHints = null) => ({ id: 'old', url: URL, method: 'PUT', body: { puzzleResults, puzzleHints } })
const useSender = (api, signedIn = true) => initSyncManager({ isSignedIn: () => signedIn, send: api.send })

beforeEach(async () => { localStorage.clear(); queue = []; viewer = null; useSender(server(), false); await flushSyncQueue() })

describe('openStudentExercise', () => {
  it('starts from what the server has, not from the list drawn before', async () => {
    const api = server()
    await openStudentExercise(api, listed)
    viewer.progress.solved(0)
    viewer.progress.solved(1)
    viewer.onClose() // the list is not drawn again yet
    await openStudentExercise(api, listed)
    viewer.progress.solved(2)
    await viewer.progress.settled()
    expect(api.state.row.puzzle_results).toBe('1,1,1')
  })

  it('keeps answers on the device as soon as a save fails, without waiting for the screen to close', async () => {
    const api = server({ online: false })
    await openStudentExercise(api, listed)
    viewer.progress.solved(0)
    await viewer.progress.settled()
    viewer.progress.solved(1)
    await viewer.progress.settled()
    expect(queue.map((i) => i.body.puzzleResults)).toEqual(['1,1,'])
  })

  it('drops the waiting answers once newer ones are saved', async () => {
    const api = server({ online: false })
    await openStudentExercise(api, listed)
    viewer.progress.solved(0)
    await viewer.progress.settled()
    api.state.online = true
    viewer.progress.solved(1)
    await viewer.onClose()
    expect(queue).toEqual([])
    expect(api.state.row.puzzle_results).toBe('1,1,')
  })

  it('sends waiting answers before it opens, and continues from them', async () => {
    const api = server()
    queue = [waiting('1,,')]
    useSender(api)
    await openStudentExercise(api, listed)
    expect(api.state.row.puzzle_results).toBe('1,,')
    expect(viewer.startIndex).toBe(1)
    expect(queue).toEqual([])
  })

  it('never drops help that is still waiting when a newer answer is saved', async () => {
    queue = [waiting(',,', '2,,')] // the solution of puzzle 1 was opened; sending it on opening failed
    const api = server()
    await openStudentExercise(api, listed)
    expect(viewer.progress.counts(0)).toBe(false)
    viewer.progress.solved(1)
    await viewer.progress.settled()
    expect(api.state.row).toMatchObject({ score: 1, puzzle_results: '0,1,', puzzle_hints: '2,0,0' })
    expect(queue).toEqual([])
  })

  it('keeps waiting help while the connection is down, and sends it when the exercise closes', async () => {
    queue = [waiting(',,', '2,,')]
    const api = server({ online: false })
    await openStudentExercise(api, listed)
    viewer.progress.solved(1)
    await viewer.progress.settled()
    expect(queue.map((i) => i.body.puzzleHints)).toEqual(['2,,', ',,'])
    api.state.online = true
    useSender(api)
    await viewer.onClose()
    await vi.waitFor(() => expect(queue).toEqual([]))
    expect(api.state.row).toMatchObject({ puzzle_results: '0,1,', puzzle_hints: '2,0,0' })
  })

  it('sends what still waits when it closes, also when nothing was played', async () => {
    const api = server()
    await openStudentExercise(api, listed)
    queue = [waiting('1,,')]
    useSender(api)
    await viewer.onClose()
    await vi.waitFor(() => expect(queue).toEqual([]))
    expect(api.state.row.puzzle_results).toBe('1,,')
  })

  it('knows the wrong moves of the visit before, and opens at that puzzle again', async () => {
    const api = server()
    await openStudentExercise(api, listed)
    viewer.progress.wrongMove(0)
    viewer.progress.wrongMove(0)
    await viewer.onClose()
    await openStudentExercise(api, listed)
    expect(viewer.startIndex).toBe(0)
    viewer.progress.solved(0)
    await viewer.progress.settled()
    expect(api.state.row).toMatchObject({ score: 0.5, puzzle_results: '1,,', puzzle_wrongs: '2,0,0' })
  })

  it('keeps wrong moves when the page is loaded again while a save hangs', async () => {
    const api = server()
    const { saveStudentAttempt } = api
    api.saveStudentAttempt = vi.fn(() => new Promise(() => {}))
    await openStudentExercise(api, listed)
    viewer.progress.wrongMove(0)
    await vi.waitFor(() => expect(api.saveStudentAttempt).toHaveBeenCalled())
    viewer.progress.wrongMove(1)
    viewer.progress.wrongMove(1)
    api.saveStudentAttempt = saveStudentAttempt
    await openStudentExercise(api, listed) // the first page is gone, nothing was answered
    expect(viewer.progress.wrongs).toEqual([1, 2, 0])
    await viewer.progress.settled()
    expect(api.state.row.puzzle_wrongs).toBe('1,2,0')
    expect(localStorage.length).toBe(0)
  })

  it('counts a wrong move that the page from before only remembered', async () => {
    localStorage.setItem('chess_wrong_moves_a1', '[1]')
    const api = server()
    await openStudentExercise(api, listed)
    await viewer.progress.settled()
    expect(api.state.row.puzzle_wrongs).toBe('0,1,0')
    expect(localStorage.length).toBe(0)
  })

  it('does not bring old results back when the teacher resets while it is open', async () => {
    const api = server({ row: { puzzle_results: '0,1,', puzzle_hints: '2,1,0' } })
    await openStudentExercise(api, { ...listed })
    Object.assign(api.state.row, { puzzle_results: null, puzzle_hints: null })
    viewer.progress.solved(2)
    await viewer.progress.settled()
    expect(api.state.row).toMatchObject({ score: 1, puzzle_results: ',,1' })
    expect(viewer.progress.results).toEqual([null, null, true])
  })

  it('leaves its own waiting answers alone while it is open', async () => {
    const api = server({ online: false })
    await openStudentExercise(api, listed)
    viewer.progress.solved(0)
    await viewer.progress.settled()
    useSender(api)
    await flushSyncQueue()
    expect(api.send).not.toHaveBeenCalled()
    await viewer.onClose()
  })

  it('shows the teacher\'s marks when the exercise was graded meanwhile', async () => {
    queue = [waiting('1,1,1')]
    await openStudentExercise(server({ row: { status: 'graded', puzzle_results: '1,0,0' } }), listed)
    expect(viewer.progress.results).toEqual([true, false, false])
    expect(queue).toEqual([])
  })
})

describe('sending waiting answers', () => {
  it('removes what was sent or refused for good, and keeps the rest, also for another student', async () => {
    const answers = { other: { status: 403 }, a: null, b: { status: 400 }, c: { status: 500 } }
    queue = Object.keys(answers).map((id) => ({ ...waiting('1,,'), id, url: id }))
    initSyncManager({ isSignedIn: () => true, send: async ({ url }) => { if (answers[url]) throw answers[url] } })
    await flushSyncQueue()
    expect(queue.map((i) => i.id)).toEqual(['other', 'c'])
    expect(document.getElementById('sync-badge').textContent).toBe('1 unsaved') // only their own
  })
})
