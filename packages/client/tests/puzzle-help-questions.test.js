// @vitest-environment jsdom
/** Help on a puzzle that still counts costs points, so the solve screen asks first. */
import { afterEach, expect, it, vi } from 'vitest'

vi.mock('../src/shared/interactive-puzzle-board.js', () => ({
  InteractivePuzzleBoard: class { init() {} destroy() {} getState() { return { isComplete: false, currentMoveIndex: 0 } } }
}))
const { openExercisePuzzleViewer } = await import('../src/exercises/ExercisePuzzleViewer.js')
const { createSolveProgress } = await import('../src/student/solve-progress.js')

const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1'
const exercise = { name: 'Test', puzzles: [1, 2].map((id) => ({ id, fen: START, moves: 'e2e4 e7e5', themes: '' })) }
const $ = (selector) => document.querySelector(selector)
const click = (action) => $(`[data-action="${action}"]`).click()
const tick = () => new Promise((resolve) => setTimeout(resolve, 0))
const open = (row = {}, save = vi.fn(async () => ({}))) => {
  const progress = createSolveProgress({ assignment: { id: 'a1', status: 'assigned', ...row }, count: 2, save })
  openExercisePuzzleViewer(exercise, { progress })
  return { progress, save }
}
afterEach(() => { for (let i = 0; i < 3; i++) document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' })); document.body.innerHTML = '' })

it.each(['hint', 'solution'])('%s: cancel costs nothing', async (kind) => {
  const { save } = open()
  click(kind)
  await vi.waitFor(() => click('cancel'))
  await tick()
  expect(save).not.toHaveBeenCalled()
  expect($('#epv-status').hidden).toBe(true)
})

it('records the help after a yes, and asks for a hint only once per puzzle', async () => {
  const { progress } = open()
  click('hint')
  await vi.waitFor(() => click('confirm'))
  await vi.waitFor(() => expect(progress.help).toEqual([1, 0]))
  click('next')
  click('prev')
  click('hint')
  await tick()
  expect($('[data-action="confirm"]')).toBeNull()
  expect($('#epv-status').textContent).toContain('Look for a move')
})

it('asks nothing when the puzzle no longer counts, or outside an exercise of a student', async () => {
  const { save } = open({ puzzle_results: '1,' })
  click('solution')
  await tick()
  expect($('#epv-status').textContent).toContain('Solution')
  expect(save).not.toHaveBeenCalled()
  document.body.innerHTML = ''
  openExercisePuzzleViewer(exercise, {})
  click('hint')
  await tick()
  expect($('#epv-status').textContent).toContain('Look for a move')
})

it('starts the puzzle on screen again when the teacher has reset it', async () => {
  const { progress } = open({ puzzle_results: '1,' }, vi.fn(async () => ({ puzzle_results: ',1', puzzle_hints: '0,0' })))
  expect($('#epv-status').textContent).toContain('You solved this puzzle')
  progress.solved(1)
  await progress.settled()
  expect($('#epv-status').hidden).toBe(true)
  expect(progress.counts(0)).toBe(true)
})
