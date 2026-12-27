/** Numbers of the student's performance page, from their exercise list. No DOM. */

import { weekNumber } from '../shared/week-format.js'

const WEEKS_SHOWN = 5
const percent = (right, total) => (total > 0 ? Math.round((right / total) * 100) : 0)
const sum = (rows, field) => rows.reduce((n, r) => n + (Number(r[field]) || 0), 0)
const scoreOf = (rows) => (sum(rows, 'total_puzzles') ? percent(sum(rows, 'score'), sum(rows, 'total_puzzles')) : null)

/** Change against last month in percentage points; null unless both months have scores. */
function monthTrend(graded, now) {
  const inMonth = (offset) => {
    const month = new Date(now.getFullYear(), now.getMonth() + offset, 1)
    const key = `${month.getFullYear()}-${String(month.getMonth() + 1).padStart(2, '0')}`
    return scoreOf(graded.filter((a) => (a.week_start || '').startsWith(key)))
  }
  const [current, previous] = [inMonth(0), inMonth(-1)]
  return current == null || previous == null ? null : current - previous
}

/** @param {Array} assignments - the student's exercise rows */
export function performanceStats(assignments, now = new Date()) {
  const graded = assignments.filter((a) => a.status === 'graded').sort((a, b) => (b.week_start || '').localeCompare(a.week_start || ''))
  const weeks = [...new Set(graded.map((a) => a.week_start).filter(Boolean))].slice(0, WEEKS_SHOWN).reverse()
  return {
    graded,
    total: assignments.length,
    average: scoreOf(graded),
    trend: monthTrend(graded, now),
    weeks: weeks.map((week) => ({ label: `W${weekNumber(week)}`, percent: scoreOf(graded.filter((a) => a.week_start === week)) || 0 })),
    percentOf: (a) => percent(a.score, a.total_puzzles)
  }
}
