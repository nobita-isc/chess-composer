/**
 * week-format.js
 * Dates and weeks as the screens show them. Input is YYYY-MM-DD, read as a local date.
 */

const SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
const LONG = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']

function parseDay(value) {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(value || '')
  return m ? new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])) : null
}

/** ISO 8601 week number, or null. */
export function weekNumber(weekStart) {
  const day = parseDay(weekStart)
  if (!day) return null
  const thursday = new Date(day)
  thursday.setDate(day.getDate() + 3 - ((day.getDay() + 6) % 7))
  const firstOfYear = new Date(thursday.getFullYear(), 0, 1)
  return 1 + Math.floor(Math.round((thursday - firstOfYear) / 86400000) / 7)
}

/** "Mar 16–22", "Feb 23–Mar 1"; with long names "March 16–22". */
export function weekRange(weekStart, weekEnd, { long = false } = {}) {
  const from = parseDay(weekStart)
  const to = parseDay(weekEnd)
  if (!from || !to) return ''
  const months = long ? LONG : SHORT
  const last = from.getMonth() === to.getMonth() ? to.getDate() : `${months[to.getMonth()]} ${to.getDate()}`
  return `${months[from.getMonth()]} ${from.getDate()}–${last}`
}

/** "Mar 18, 2026" from a timestamp or date string; '' when it is not a date. */
export function shortDate(value) {
  const date = parseDayOrTime(value)
  return date ? `${SHORT[date.getMonth()]} ${date.getDate()}, ${date.getFullYear()}` : ''
}

function parseDayOrTime(value) {
  if (value == null || value === '') return null
  const date = typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) ? parseDay(value) : new Date(value)
  return Number.isNaN(date?.getTime()) ? null : date
}
