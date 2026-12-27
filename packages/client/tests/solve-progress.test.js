import { describe, expect, it, vi } from 'vitest'
import { parseResults, pointsOf } from '../src/student/puzzle-points.js'
import { createSolveProgress, isLocked, nextOpen } from '../src/student/solve-progress.js'
import { pointsOf as serverPointsOf } from '../../server/src/exercises/puzzle-points.js'

const NOW = new Date('2026-03-18T10:00:00')
const open = { id: 'a1', status: 'assigned', is_final: 0, week_end: '2026-03-22' }
const start = (assignment, count = 3, save = vi.fn().mockResolvedValue({})) =>
  ({ save, progress: createSolveProgress({ assignment, count, save, now: NOW }) })

describe('saving a student\'s progress', () => {
  it('saves a solved puzzle at once, with the others left open', async () => {
    const { save, progress } = start(open)
    progress.solved(1)
    await progress.settled()
    expect(save).toHaveBeenCalledWith('a1', { puzzleResults: ',1,', puzzleHints: ',,' })
  })

  it('continues from what was saved before', async () => {
    const { save, progress } = start({ ...open, puzzle_results: '1,,', puzzle_hints: '1,0,0' })
    expect(nextOpen(progress.results)).toBe(1)
    progress.solved(1)
    await progress.settled()
    expect(save).toHaveBeenCalledWith('a1', { puzzleResults: ',1,', puzzleHints: ',,' }) // only what changed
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
    expect(save).toHaveBeenLastCalledWith('a1', { puzzleResults: ',0,', puzzleHints: ',,' })
  })

  it('saves a hint at once, before the puzzle is solved', async () => {
    const { save, progress } = start(open)
    progress.hint(1)
    await progress.settled()
    expect(save).toHaveBeenCalledWith('a1', { puzzleResults: ',,', puzzleHints: ',1,' })
    expect(progress.counts(1)).toBe(true)
  })

  it('counts each puzzle once: a settled one can be played again, but nothing changes', async () => {
    const { save, progress } = start({ ...open, puzzle_results: '0,1,', puzzle_hints: '0,0,0' })
    progress.solved(0)
    progress.hint(1)
    progress.solutionShown(1)
    progress.wrongMove(1)
    progress.leave(1)
    await progress.settled()
    expect(save).not.toHaveBeenCalled()
    expect(progress.results).toEqual([false, true, null])
  })

  it('gives nothing for moves copied from the solution', async () => {
    const { save, progress } = start(open)
    progress.solutionShown(0)
    progress.solved(0)
    await progress.settled()
    expect(save.mock.calls).toEqual([['a1', { puzzleResults: '0,,', puzzleHints: '2,,' }]])
  })

  it('takes over what the server has, but not over a change made meanwhile', async () => {
    let finish
    const save = vi.fn().mockImplementationOnce(() => new Promise((r) => { finish = r })).mockResolvedValue({})
    const { progress } = start(open, 3, save)
    const heard = vi.fn()
    progress.onServerChange(heard)
    progress.solved(0)
    progress.solved(2)
    finish({ puzzle_results: '1,0,', puzzle_hints: '0,2,0' }) // puzzle 2 was opened in another tab
    await progress.settled()
    expect(progress.results).toEqual([true, false, true])
    expect(progress.help).toEqual([0, 2, 0])
    expect(heard).toHaveBeenCalledWith([1], [])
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
    expect(save).toHaveBeenLastCalledWith('a1', { puzzleResults: ',1,', puzzleHints: ',,' })
  })

  it('reports a failed save and sends the result on retry', async () => {
    const save = vi.fn().mockRejectedValueOnce(new Error('offline')).mockResolvedValue({})
    const { progress } = start(open, 3, save)
    progress.solved(0)
    await progress.settled()
    expect(progress.unsaved()).toEqual({ puzzleResults: '1,,', puzzleHints: ',,' })
    await progress.retry()
    expect(progress.unsaved()).toBeNull()
  })

  it('forgets a wrong move once the puzzle is settled, also when the teacher opens it again', async () => {
    const save = vi.fn().mockResolvedValue({})
    const { progress } = start(open, 3, save)
    progress.wrongMove(0)
    progress.solved(0)
    progress.wrongMove(0) // playing it again
    await progress.settled()
    save.mockResolvedValue({ puzzle_results: ',1,', puzzle_hints: '0,0,0' }) // reset meanwhile
    progress.solved(1)
    await progress.settled()
    progress.leave(0) // only looked at
    await progress.settled()
    expect(save).toHaveBeenCalledTimes(2)
    expect(progress.results).toEqual([null, true, null])
  })

  it('counts a reload after a wrong move as leaving the puzzle', async () => {
    let stored = []
    const triedStore = { load: () => stored, store: (puzzles) => { stored = puzzles } }
    const visit = (assignment, save = vi.fn().mockResolvedValue({})) => ({ save, progress: createSolveProgress({ assignment, count: 3, save, triedStore, now: NOW }) })
    visit(open).progress.wrongMove(1)
    const { save, progress } = visit(open) // the page was loaded again
    await progress.settled()
    expect(save.mock.calls).toEqual([['a1', { puzzleResults: ',0,', puzzleHints: ',,' }]])
    expect(stored).toEqual([])
    visit(open).progress.wrongMove(2)
    expect(visit({ ...open, status: 'graded' }).save).not.toHaveBeenCalled()
  })

  it('gives the same points as the server', () => {
    for (const [mark, result] of [['1', true], ['0', false], ['', null]]) for (const help of [0, 1, 2]) expect(pointsOf(result, help)).toBe(serverPointsOf({ result: mark, help }))
  })

  it('reads damaged saved text as not solved', () => {
    expect(parseResults('1,x', 3)).toEqual([true, null, null])
    expect(parseResults(null, 2)).toEqual([null, null])
  })
})
