// @vitest-environment jsdom
/** Grading in the puzzle screen: each student keeps their own marks, also when it opens above a dialog. */
import { afterEach, describe, expect, it, vi } from 'vitest'

vi.mock('../src/shared/interactive-puzzle-board.js', () => ({
  InteractivePuzzleBoard: class { init() {} destroy() {} getState() { return {} } }
}))
const { openExercisePuzzleViewer } = await import('../src/exercises/ExercisePuzzleViewer.js')
const { openDialog } = await import('../src/shared/dialog.js')
const { asExercisePuzzle } = await import('../src/views/GenerateView.js')

const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1'
const exercise = { name: 'Test', puzzles: [1, 2].map((id) => ({ id, fen: START, moves: 'e2e4 e7e5', themes: '' })) }
const ASSIGNMENTS = [{ id: 'a', student_name: 'Mori', puzzle_results: '' }, { id: 'b', student_name: 'Sato', puzzle_results: '1,' }]
const press = (key) => document.dispatchEvent(new KeyboardEvent('keydown', { key }))
const saved = (client, n) => vi.waitFor(() => expect(client.gradeExercise).toHaveBeenCalledTimes(n))
const tick = () => new Promise((resolve) => setTimeout(resolve, 0))
const open = (client, onGraded) => openExercisePuzzleViewer(exercise, { gradingMode: true, assignments: ASSIGNMENTS, apiClient: client, onGraded })
const api = (save = async () => {}) => ({ gradeExercise: vi.fn(save) })

afterEach(() => { press('Escape'); press('Escape'); document.body.innerHTML = '' })

describe('grading several students', () => {
  it('saves each grade for the student on screen and keeps the marks apart', async () => {
    const client = api()
    open(client)
    press('c')
    await saved(client, 1)
    await tick()
    document.querySelector('[data-student="b"]').click()
    expect(document.querySelector('.pv-nav-text').textContent).toBe('Puzzle 2 of 2') // the first one without a grade
    press('x')
    await saved(client, 2)
    expect(client.gradeExercise.mock.calls).toEqual([['a', 1, undefined, '1,'], ['b', 1, undefined, '1,0']]) // no notes sent: written feedback stays
  })

  it('answers keys above the dialog it was opened from, and closes before it', async () => {
    const client = api()
    const onGraded = vi.fn()
    openDialog({ title: 'Grade exercise' })
    open(client, onGraded)
    press('c')
    await saved(client, 1)
    await tick()
    press('Escape')
    expect(document.querySelector('.pv-overlay')).toBeNull()
    expect(document.querySelector('.ct-overlay')).not.toBeNull()
    expect(onGraded).toHaveBeenCalledTimes(1)
  })

  it('takes a mark back when the server refuses it, and then reports nothing as graded', async () => {
    const onGraded = vi.fn()
    open(api(async () => { throw new Error('no') }), onGraded)
    press('c')
    await vi.waitFor(() => expect(document.querySelector('#epv-status').textContent).toContain('not saved'))
    expect(document.querySelector('[data-student="a"]').textContent).toContain('0 of 2')
    press('Escape')
    expect(onGraded).not.toHaveBeenCalled()
  })
})

describe('closing while a grade is being saved', () => {
  const closeDuring = async (settle) => {
    const onGraded = vi.fn()
    let finish
    open(api(() => new Promise((resolve, reject) => { finish = { resolve, reject } })), onGraded)
    press('c')
    press('Escape')
    expect(onGraded).not.toHaveBeenCalled()
    settle(finish)
    await tick()
    return onGraded
  }

  it('reports the grade when it arrives', async () => {
    expect(await closeDuring((f) => f.resolve())).toHaveBeenCalledTimes(1)
  })

  it('says so when it fails', async () => {
    expect(await closeDuring((f) => f.reject(new Error('server down')))).not.toHaveBeenCalled()
    expect(document.body.textContent).toContain('The last grade was not saved: server down')
  })
})

describe('asExercisePuzzle', () => {
  it('turns the written solution into board moves', () => {
    const puzzle = asExercisePuzzle({ fen: START, rating: 1500, themes: ['fork'], solutionLine: ['e4', 'e5', 'Nf3'] })
    expect(puzzle.moves).toBe('e2e4 e7e5 g1f3')
  })
})
