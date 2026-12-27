/**
 * performance-page.js
 * The student's scores: totals, score by week, themes, and every graded exercise.
 */

import { exerciseTitle } from '../exercises/exercise-progress-labels.js'
import { showToast } from '../shared/toast.js'
import { themeLabel } from '../shared/theme-label.js'
import { button, emptyState, escapeHtml, pageHead, progressBar, statCard, table } from '../shared/ui-parts.js'
import { weekRange } from '../shared/week-format.js'
import { openStudentExercise } from './open-exercise.js'
import { performanceStats } from './performance-stats.js'

const HEAD = pageHead('Performance', 'Track your progress over time')
const COLUMNS = [{ label: 'Exercise', width: 34 }, { label: 'Week', width: 18 }, { label: 'Score', width: 16 }, { label: 'Percentage', width: 16, end: true }, { label: '', width: 16, end: true }]

const correct = (t) => `${t.correct} of ${t.attempted} correct`

/** Arguments of statCard() after the value. */
function trendNote(trend) {
  if (trend == null) return []
  if (trend === 0) return ['No change', '', 'from last month']
  return [`${trend > 0 ? 'Up' : 'Down'} ${Math.abs(trend)}%`, trend > 0 ? 'success' : '', 'from last month']
}

function weeksHtml(weeks) {
  return `<div class="ct-bars">${weeks.map((w) => `<div><span>${w.percent}%</span><i style="height: ${w.percent * 0.8}%"></i></div>`).join('')}</div>
    <div class="ct-bar-names">${weeks.map((w) => `<span>${w.label}</span>`).join('')}</div>`
}

function themesHtml(themes) {
  return `<div class="ct-theme-bars">${themes.map((t) => `<div><div class="ct-theme-row"><span>${escapeHtml(themeLabel(t.label))}</span><span>${correct(t)}</span></div>${progressBar((t.correct / t.attempted) * 100, themeLabel(t.label))}</div>`).join('')}</div>`
}

/** @param {HTMLElement} content */
export async function renderPerformancePage(content, apiClient, { studentId }) {
  const [assignments, analytics] = await Promise.all([
    apiClient.getStudentExercises(studentId),
    apiClient.getStudentThemeAnalytics(studentId).catch(() => null)
  ])
  const stats = performanceStats(assignments || [])
  if (!stats.graded.length) {
    content.innerHTML = HEAD + emptyState('No graded exercises yet', 'Your scores appear here when your teacher has graded an exercise.')
    return
  }
  const themes = (analytics?.themes || []).filter((t) => t.attempted > 0).sort((a, b) => b.correct / b.attempted - a.correct / a.attempted)
  const [best, weakest] = [themes[0], themes.at(-1)]
  const themeCard = (label, t) => statCard(label, t ? themeLabel(t.label) : 'None', t ? correct(t) : 'No themes yet')

  content.innerHTML = `${HEAD}
    <div class="ct-grid ct-student-stats" style="--min: 180px">
      ${statCard('Completed', stats.graded.length, `Of ${stats.total} exercise${stats.total === 1 ? '' : 's'}`)}
      ${statCard('Average score', `${stats.average ?? 0}%`, ...trendNote(stats.trend))}
      ${themeCard('Strongest', best)}${themeCard('Weakest', weakest)}
    </div>
    <div class="ct-grid ct-student-charts" style="--min: 400px; --gap: 20px">
      <div class="ct-card"><h2 class="ct-h2">Score by week</h2>${weeksHtml(stats.weeks)}</div>
      ${themes.length ? `<div class="ct-card ct-extra"><h2 class="ct-h2">Theme breakdown</h2>${themesHtml(themes)}</div>
      <div class="ct-card ct-on-phone ct-best-weakest"><div><span>Strongest</span><strong>${escapeHtml(themeLabel(best.label))}</strong></div><div><span>Weakest</span><strong>${escapeHtml(themeLabel(weakest.label))}</strong></div></div>` : ''}
    </div>
    <div class="ct-extra">${table(COLUMNS, stats.graded.map((a) => ({
      attrs: { 'data-id': a.id },
      cells: [escapeHtml(exerciseTitle({ name: a.exercise_name, week_start: a.week_start })), escapeHtml(weekRange(a.week_start, a.week_end)), `${Number(a.score) || 0} of ${a.total_puzzles}`, `${stats.percentOf(a)}%`, button('Review', { size: 44 })]
    })), { min: 640 })}</div>
    ${button('Show themes and all results', { size: 44, kind: 'quiet', className: 'ct-on-phone ct-show-more' })}`

  content.querySelector('.ct-show-more').addEventListener('click', () => content.classList.add('ct-show-all'))
  content.querySelectorAll('tr[data-id] button').forEach((btn) => btn.addEventListener('click', async () => {
    btn.disabled = true
    try {
      const id = btn.closest('tr').dataset.id
      await openStudentExercise(apiClient, stats.graded.find((a) => String(a.id) === id), { backLabel: 'Performance' })
    } catch (error) {
      showToast(error.message, 'error')
    } finally {
      btn.disabled = false
    }
  }))
}
