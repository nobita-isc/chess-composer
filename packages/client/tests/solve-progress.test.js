import { describe, expect, it, vi } from 'vitest'
import { createSolveProgress, isLocked, nextUnsolved, parseResults } from '../src/student/solve-progress.js'

const NOW = new Date('2026-03-18T10:00:00')
const open = { id: 'a1', status: 'assigned', is_final: 0, week_end: '2026-03-22' }
const start = (assignment, count = 3, save = vi.fn().mockResolvedValue({})) =>
  ({ save, progress: createSolveProgress({ assignment, count, save, now: NOW }) })

describe('saving a student\'s progress', () => {
  it('saves a solved puzzle at once, with the others left open', async () => {
    const { save, progress } = start(open)
    progress.solved(1)
    await progress.settled()
    expect(save).toHaveBeenCalledWith('a1', 1, ',1,', '0,0,0')
  })

  it('continues from what was saved before', async () => {
    const { save, progress } = start({ ...open, puzzle_results: '1,,', puzzle_hints: '1,0,0' })
    expect(nextUnsolved(progress.results)).toBe(1)
    progress.solved(1)
    await progress.settled()
    expect(save).toHaveBeenCalledWith('a1', 2, '1,1,', '1,0,0')
  })

  it.each([
    ['marked final', { is_final: 1 }],
    ['graded', { status: 'graded' }],
    ['waiting for a grade', { status: 'submitted' }],
    ['past its deadline', { week_end: '2026-03-17' }]
  ])('never saves an exercise that is %s', async (_, change) => {
    const { save, progress } = start({ ...open, ...change })
    expect(progress.locked).toBe(true)
    progress.hint(0)
    progress.solved(0)
    progress.leave(0)
    await progress.settled()
    expect(save).not.toHaveBeenCalled()
  })

  it('stays open through the last day', () => {
    expect(isLocked({ ...open, week_end: '2026-03-18' }, new Date('2026-03-18T23:00:00'))).toBe(false)
    expect(isLocked({ ...open, week_end: '2026-03-18' }, new Date('2026-03-19T00:00:01'))).toBe(true)
  })

  it('counts a puzzle as wrong only after a wrong move', async () => {
    const { save, progress } = start(open)
    progress.leave(0)
    await progress.settled()
    expect(save).not.toHaveBeenCalled()
    progress.wrongMove(1)
    progress.leave(1)
    await progress.settled()
    expect(save).toHaveBeenLastCalledWith('a1', 0, ',0,', '0,0,0')
  })

  it('lets a wrong puzzle be solved later', async () => {
    const { save, progress } = start({ ...open, puzzle_results: '0,,' })
    progress.solved(0)
    await progress.settled()
    expect(save).toHaveBeenLastCalledWith('a1', 1, '1,,', '0,0,0')
  })

  it('does not count moves copied from the solution', async () => {
    const { save, progress } = start(open)
    progress.solutionShown(0)
    progress.solved(0)
    await progress.settled()
    expect(save).toHaveBeenLastCalledWith('a1', 0, '0,,', '1,0,0')
  })

  it('keeps a solved puzzle solved when its solution is opened later', async () => {
    const { progress } = start({ ...open, puzzle_results: '1,,' })
    progress.solutionShown(0)
    expect(progress.results[0]).toBe(true)
  })

  it('saves again when more was solved during a save', async () => {
    let finish
    const save = vi.fn().mockImplementationOnce(() => new Promise((r) => { finish = r })).mockResolvedValue({})
    const { progress } = start(open, 3, save)
    progress.solved(0)
    progress.solved(1)
    expect(save).toHaveBeenCalledTimes(1)
    finish({})
    await progress.settled()
    expect(save).toHaveBeenLastCalledWith('a1', 2, '1,1,', '0,0,0')
  })

  it('reports a failed save and sends the result on retry', async () => {
    const save = vi.fn().mockRejectedValueOnce(new Error('offline')).mockResolvedValue({})
    const { progress } = start(open, 3, save)
    progress.solved(0)
    await progress.settled()
    expect(progress.unsaved()).toEqual({ score: 1, puzzleResults: '1,,', puzzleHints: '0,0,0' })
    await progress.retry()
    expect(progress.unsaved()).toBeNull()
  })

  it('reads damaged saved text as not solved', () => {
    expect(parseResults('1,x', 3)).toEqual([true, null, null])
    expect(parseResults(null, 2)).toEqual([null, null])
  })
})
