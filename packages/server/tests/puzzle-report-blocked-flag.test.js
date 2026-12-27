/** The report list says whether each puzzle is blocked right now. */
import { describe, it, expect } from 'vitest'
import { PuzzleReportManager } from '../src/reports/PuzzleReportManager.js'

describe('getReports', () => {
  it('marks only the reports whose puzzle is blocked', async () => {
    const manager = new PuzzleReportManager()
    manager.db = { queryScalar: async () => 2, query: async () => [{ id: 1, puzzle_id: 'a' }, { id: 2, puzzle_id: 'b' }] }
    manager.blockedIdsCache.add('b')
    const { reports } = await manager.getReports()
    expect(reports.map((r) => r.blocked)).toEqual([false, true])
  })
})

describe('reportPuzzle', () => {
  const report = (id) => {
    const manager = new PuzzleReportManager()
    manager.db = { queryOne: async () => ({ id: 1 }) }
    return manager.reportPuzzle(id, 'duplicate')
  }

  it.each(['00sHx', 'custom_1766800000000_ab12cd', 'my-puzzle_1'])('accepts %s', async (id) => {
    expect(await report(id)).toEqual({ success: true, reportId: 1 })
  })

  it.each(["a'; DROP", '<b>abc</b>', 'a b c', 'x'.repeat(51), 12345, ''])('refuses %j', async (id) => {
    expect((await report(id)).success).toBe(false)
  })
})
