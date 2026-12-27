/** One student's results, for the teacher. */

import { openDialog } from '../shared/dialog.js'
import { emptyState, errorState, escapeHtml, loadingState, statCard, table } from '../shared/ui-parts.js'
import { scoreText } from '../student/puzzle-points.js'
import { shortDate } from '../shared/week-format.js'

const COLUMNS = [
  { label: 'Exercise', width: 40 },
  { label: 'Week of', width: 24 },
  { label: 'Score', width: 18 },
  { label: 'Percentage', width: 18, end: true }
]

export async function showStudentPerformance(apiClient, studentId, { openDialogs }) {
  const dialog = openDialog({ title: 'Student statistics', width: 720, bodyHtml: loadingState(), onClose: () => openDialogs.delete(dialog) })
  openDialogs.add(dialog)
  try {
    const { student, performance: p } = await apiClient.getStudentPerformance(studentId)
    dialog.el.querySelector('.ct-dialog-title').textContent = student.name
    dialog.body.innerHTML = `
      <div class="ct-grid" style="--min: 140px; --gap: 12px">
        ${statCard('Exercises', p.total_exercises, 'Graded')}
        ${statCard('Average score', p.average_score == null ? 'None' : `${p.average_score}%`, scoreText(p.total_puzzles_solved, p.total_puzzles))}
        ${statCard('Puzzle rating', p.avg_rating == null ? 'None' : p.avg_rating, 'Average')}
      </div>
      ${p.history.length
        ? table(COLUMNS, p.history.map((h) => ({ cells: [escapeHtml(h.exercise_name || 'Exercise'), escapeHtml(shortDate(h.week)), `${Number(h.score) || 0} of ${Number(h.total) || 0}`, `${Number(h.percentage) || 0}%`] })), { min: 480 })
        : emptyState('No graded exercises yet')}`
  } catch (error) {
    dialog.body.innerHTML = errorState(error.message)
  }
}
