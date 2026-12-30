// @vitest-environment jsdom
/** The teacher sees how each puzzle went and makes the points the grade. */
import { afterEach, expect, it, vi } from 'vitest'
import { showExerciseResults } from '../src/exercises/exercise-results-dialog.js'

const row = { id: 'a1', student_name: '<i>Mori</i>', status: 'assigned', score: 1.75, total_puzzles: 5, puzzle_results: '1,1,0,0,', puzzle_hints: '0,1,2,0,1', puzzle_wrongs: '0,0,1,0,3' }
const $ = (selector) => document.querySelector(selector)
const open = (more = {}, finalizeExerciseScore = vi.fn(async () => {})) => {
  const onFinalized = vi.fn()
  showExerciseResults({ finalizeExerciseScore }, { ...row, ...more }, { onFinalized, onGradeByHand: vi.fn() })
  return { onFinalized, finalizeExerciseScore }
}
afterEach(() => { document.body.innerHTML = '' })

it('lists result and points of every puzzle', () => {
  open()
  expect([...document.querySelectorAll('tbody tr')].map((tr) => [...tr.querySelectorAll('td')].map((td) => td.textContent))).toEqual([
    ['Solved', '0', '1'], ['Solved with a hint', '0', '0.75'], ['Solution opened', '1', '0'], ['Wrong', '0', '0'], ['Open, hint used', '3', '0']
  ])
  expect(document.body.textContent).toContain('1.75 of 5')
  expect($('i')).toBeNull()
})

it('gives half a point after wrong moves', () => {
  open({ puzzle_results: '1,1,,,', puzzle_hints: '0,1,0,0,0', puzzle_wrongs: '4,1,0,0,0' })
  expect([...document.querySelectorAll('tbody tr')].slice(0, 2).map((tr) => tr.lastElementChild.textContent)).toEqual(['0.5', '0.5'])
  expect(document.body.textContent).toContain('1 of 5')
})

it('asks before it finalizes with open puzzles, and does nothing on cancel', async () => {
  const { onFinalized, finalizeExerciseScore } = open()
  $('[data-action="finalize"]').click()
  await vi.waitFor(() => expect(document.body.textContent).toContain('1 puzzle is still open and counts 0'))
  $('[data-action="cancel"]').click()
  await vi.waitFor(() => expect($('[data-action="finalize"]').disabled).toBe(false))
  expect(finalizeExerciseScore).not.toHaveBeenCalled()
  $('[data-action="finalize"]').click()
  await vi.waitFor(() => $('[data-action="confirm"]').click())
  await vi.waitFor(() => expect(onFinalized).toHaveBeenCalled())
  expect(finalizeExerciseScore).toHaveBeenCalledWith('a1')
})

it('finalizes at once when all is done, and stays open with the reason when refused', async () => {
  const { onFinalized } = open({ puzzle_results: '1,1,0,0,1' }, vi.fn(async () => { throw new Error('This exercise is already graded') }))
  $('[data-action="finalize"]').click()
  await vi.waitFor(() => expect($('.ct-field-error').textContent).toBe('This exercise is already graded'))
  expect(onFinalized).not.toHaveBeenCalled()
})

it('offers no second finalizing, and says when the score is not the sum of the puzzles', () => {
  open({ status: 'graded', score: 4 })
  expect($('[data-action="finalize"]')).toBeNull()
  expect(document.body.textContent).toContain('4 of 5')
  expect(document.body.textContent).toContain('The puzzles give 1.75 of 5 points')
})
