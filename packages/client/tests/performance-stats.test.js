import { describe, it, expect } from 'vitest'
import { performanceStats } from '../src/student/performance-stats.js'

const NOW = new Date('2026-03-18T10:00:00')
const row = (week_start, score, total_puzzles, status = 'graded') => ({ week_start, score, total_puzzles, status })

describe('performance numbers', () => {
  it('average weighs every puzzle the same and leaves out ungraded work', () => {
    const s = performanceStats([row('2026-03-02', 1, 2), row('2026-03-09', 8, 8), row('2026-03-16', 0, 5, 'assigned')], NOW)
    expect([s.graded.length, s.total, s.average]).toEqual([2, 3, 90])
  })
  it('compares this month with last month only when both have scores', () => {
    expect(performanceStats([row('2026-03-02', 3, 4), row('2026-02-02', 2, 4)], NOW).trend).toBe(25)
    expect(performanceStats([row('2026-03-02', 3, 4), row('2026-01-26', 2, 4)], NOW).trend).toBeNull()
  })
  it('joins two exercises of one week and shows the last five weeks, oldest first', () => {
    const weeks = ['2026-01-26', '2026-02-02', '2026-02-09', '2026-02-16', '2026-02-23', '2026-03-02'].map((w) => row(w, 1, 2))
    const s = performanceStats([...weeks, row('2026-03-02', 2, 2)], NOW)
    expect(s.weeks.map((w) => w.label)).toEqual(['W6', 'W7', 'W8', 'W9', 'W10'])
    expect(s.weeks.at(-1).percent).toBe(75)
  })
  it('has no average without grades', () => {
    expect(performanceStats([row('2026-03-02', null, 4, 'assigned')], NOW)).toMatchObject({ average: null, trend: null, weeks: [] })
  })
})
