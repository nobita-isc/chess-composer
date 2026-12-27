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
