/**
 * exercise-assignments-dialog.js
 * Every student who has the exercise, with their state and the grading actions.
 */

import { exerciseTitle } from './exercise-progress-labels.js'
import { openExercisePuzzleViewer } from './ExercisePuzzleViewer.js'
import { showGradeDialog } from './GradeDialog.js'
import { skillBadge } from './skill-levels.js'
import { openActionMenu } from '../shared/action-menu.js'
import { showAppConfirm } from '../shared/app-dialogs.js'
import { openDialog } from '../shared/dialog.js'
import { showToast } from '../shared/toast.js'
import { badge, button, emptyState, errorState, escapeHtml, loadingState, statCard } from '../shared/ui-parts.js'

const STATUS = {
  graded: () => badge('Graded', 'success', 'check'),
  submitted: () => badge('Submitted', 'info'),
  assigned: () => badge('Assigned', 'warning')
}

function assignmentRow(a) {
  const main = a.status === 'graded'
    ? button('Edit grade', { size: 32, attrs: { 'data-action': 'quick' } })
    : a.status === 'submitted'
      ? button('Grade', { size: 32, kind: 'primary', attrs: { 'data-action': 'player' } })
      : button('Quick grade', { size: 32, attrs: { 'data-action': 'quick' } })
  const note = a.status === 'graded' ? `${Number(a.score) || 0} of ${Number(a.total_puzzles) || 0} correct` : a.status === 'submitted' ? 'Waiting for a grade' : 'Not submitted'
  return `<div class="ct-list-row" data-id="${escapeHtml(a.id)}">
    <div class="ct-list-main"><div class="ct-list-title">${escapeHtml(a.student_name)} ${skillBadge(a.skill_level)}</div>
    <div class="ct-list-note">${(STATUS[a.status] || STATUS.assigned)()} ${note}</div></div>
    ${main}${button('', { size: 32, icon: 'more', kind: 'quiet', name: `More actions for ${a.student_name}`, attrs: { 'data-action': 'more', 'aria-haspopup': 'menu', 'aria-expanded': 'false' } })}
  </div>`
}

export async function showExerciseAssignments(apiClient, exerciseId, { openDialogs, onClose }) {
  let changed = false
  const dialog = openDialog({
    title: 'Grade exercise', width: 640, bodyHtml: loadingState(),
    onClose: () => { openDialogs.delete(dialog); if (changed) onClose() }
  })
  openDialogs.add(dialog)

  const reload = (message) => { changed = true; showToast(message); render() }

  const confirmThen = async (options, call, message) => {
    if (!(await showAppConfirm(options))) return
    try { await call(); reload(message) } catch (error) { showToast(error.message, 'error') }
  }

  const render = async () => {
    try {
      const [exercise, assignments] = await Promise.all([apiClient.getExercise(exerciseId), apiClient.getExerciseAssignments(exerciseId)])
      const graded = assignments.filter((a) => a.status === 'graded')
      const submitted = assignments.filter((a) => a.status === 'submitted')
      const average = graded.length
        ? `${Math.round(graded.reduce((sum, a) => sum + ((a.score || 0) / (a.total_puzzles || 1)) * 100, 0) / graded.length)}%`
        : 'None'

      dialog.el.querySelector('.ct-dialog-title').textContent = `Grade: ${exerciseTitle(exercise)}`
      dialog.body.innerHTML = `
        <div class="ct-grid" style="--min: 140px; --gap: 12px">
          ${statCard('Students', assignments.length, 'Assigned')}
          ${statCard('Graded', graded.length, `Of ${assignments.length} students`)}
          ${statCard('Average score', average, 'Graded only')}
        </div>
        ${assignments.length ? `<div class="ct-list">${assignments.map(assignmentRow).join('')}</div>` : emptyState('No students assigned yet', 'Assign the exercise from the row menu.')}`
      dialog.footer.hidden = false
      dialog.footer.innerHTML = button('Close', { attrs: { 'data-dialog-close': true } }) +
        (submitted.length ? button('Grade all submitted', { kind: 'primary', attrs: { 'data-action': 'all' } }) : '')

      const gradePuzzles = (list) => openExercisePuzzleViewer(exercise, { backLabel: 'Grade exercise', gradingMode: true, assignments: list, apiClient, onGraded: () => reload('Grades saved') })
      const quickGrade = async (a) => { if (await showGradeDialog(apiClient, a)) reload('Grade saved') }

      dialog.footer.querySelector('[data-action="all"]')?.addEventListener('click', () => gradePuzzles(submitted))
      dialog.body.querySelectorAll('[data-action]').forEach((btn) => btn.addEventListener('click', () => {
        const a = assignments.find((x) => String(x.id) === btn.closest('[data-id]').dataset.id)
        if (btn.dataset.action === 'player') return gradePuzzles([a])
        if (btn.dataset.action === 'quick') return quickGrade(a)
        openActionMenu(btn, [
          { label: 'View puzzles', icon: 'eye', onSelect: () => openExercisePuzzleViewer(exercise) },
          { label: 'Grade puzzles', icon: 'check', onSelect: () => gradePuzzles([a]) },
          { label: 'Quick grade', icon: 'edit', onSelect: () => quickGrade(a) },
          ...(a.is_final ? [] : [{
            label: 'Mark as final', icon: 'flag',
            onSelect: () => confirmThen({ title: 'Mark as final?', message: `${a.student_name} will no longer be able to solve or change this exercise. This cannot be undone.`, confirmLabel: 'Mark as final', kind: 'primary' }, () => apiClient.markStudentExerciseAsFinal(a.id), 'Marked as final')
          }]),
          { label: 'Reset score', icon: 'refresh', danger: true,
            onSelect: () => confirmThen({ title: 'Reset score?', message: `This clears ${a.student_name}'s score, answers and hints. The exercise goes back to assigned.`, confirmLabel: 'Reset score' }, () => apiClient.resetStudentExerciseScore(a.id), 'Score reset') }
        ])
      }))
    } catch (error) {
      dialog.body.innerHTML = errorState(error.message)
    }
  }
  await render()
}
