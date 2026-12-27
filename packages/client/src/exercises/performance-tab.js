/**
 * performance-tab.js
 * Results of all students side by side.
 */

import { skillBadge } from './skill-levels.js'
import { emptyState, errorState, escapeHtml, table } from '../shared/ui-parts.js'

const COLUMNS = [
  { label: 'Student', width: 28 },
  { label: 'Level', width: 16 },
  { label: 'Exercises', width: 12, end: true },
  { label: 'Correct', width: 16, end: true },
  { label: 'Average score', width: 14, end: true },
  { label: 'Average rating', width: 14, end: true }
]

const orNone = (value, unit = '') => (value == null ? '<span class="ct-muted">None</span>' : `${escapeHtml(value)}${unit}`)

export async function renderPerformanceTab(content, apiClient) {
  try {
    const students = await apiClient.getStudents()
    if (!students.length) {
      content.innerHTML = emptyState('No students yet', 'Results show up here once students have graded exercises.')
      return
    }
    const results = await Promise.all(students.map((s) => apiClient.getStudentPerformance(s.id)))
    content.innerHTML = table(COLUMNS, results.map(({ student, performance: p }) => ({
      cells: [
        escapeHtml(student.name),
        skillBadge(student.skill_level),
        String(p.total_exercises),
        p.total_puzzles ? `${p.total_puzzles_solved} of ${p.total_puzzles}` : orNone(null),
        orNone(p.average_score, '%'),
        orNone(p.avg_rating)
      ]
    })), { min: 760 })
  } catch (error) {
    content.innerHTML = errorState(error.message)
  }
}
