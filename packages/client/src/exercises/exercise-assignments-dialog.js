/**
 * exercise-assignments-dialog.js
 * Every student who has the exercise, with their state and the grading actions.
 */

import { exerciseTitle } from './exercise-progress-labels.js'
import { openExercisePuzzleViewer } from './ExercisePuzzleViewer.js'
import { showGradeDialog } from './GradeDialog.js'
import { showExerciseResults } from './exercise-results-dialog.js'
import { skillBadge } from './skill-levels.js'
import { openActionMenu } from '../shared/action-menu.js'
import { showAppConfirm } from '../shared/app-dialogs.js'
import { openDialog } from '../shared/dialog.js'
import { readRow, scoreText } from '../student/puzzle-points.js'
import { showToast } from '../shared/toast.js'
import { badge, button, emptyState, errorState, escapeHtml, loadingState, statCard } from '../shared/ui-parts.js'

const STATUS = {
  graded: () => badge('Graded', 'success', 'check'),
  submitted: () => badge('Submitted', 'info'),
  assigned: () => badge('Assigned', 'warning')
}

function assignmentRow(a) {
  const { results, done, points, started } = readRow(a)
  const allDone = done === results.length && a.status !== 'graded'
  const main = started
    ? button('Results', { size: 32, kind: allDone ? 'primary' : undefined, name: `Results of ${a.student_name}`, attrs: { 'data-action': 'results' } })
    : a.status === 'graded'
    ? button('Edit grade', { size: 32, attrs: { 'data-action': 'quick' } })
    : a.status === 'submitted'
      ? button('Grade', { size: 32, kind: 'primary', attrs: { 'data-action': 'player' } })
      : button('Quick grade', { size: 32, attrs: { 'data-action': 'quick' } })
  const soFar = started ? `${done} of ${results.length} done, ${scoreText(points, results.length)}` : ''
  const note = a.status === 'graded' ? scoreText(a.score, a.total_puzzles) : soFar || (a.status === 'submitted' ? 'Waiting for a grade' : 'Not started')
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

      const gradePuzzles = async (list) => {
        try {
          // The students may have gone on since this list was drawn.
          const newest = (await apiClient.getExerciseAssignments(exerciseId)).filter((row) => list.some((a) => a.id === row.id))
          openExercisePuzzleViewer(exercise, { backLabel: 'Grade exercise', gradingMode: true, assignments: newest, apiClient, onGraded: () => reload('Grades saved') })
        } catch (error) {
          showToast(error.message, 'error')
        }
      }
      const showResults = async (a) => {
        try {
          const newest = (await apiClient.getExerciseAssignments(exerciseId)).find((row) => row.id === a.id)
          if (!newest) throw new Error('This student no longer has the exercise')
          showExerciseResults(apiClient, newest, { onFinalized: () => reload('Score finalized'), onGradeByHand: () => gradePuzzles([newest]) })
        } catch (error) {
          showToast(error.message, 'error')
        }
      }
      const quickGrade = async (a) => { if (await showGradeDialog(apiClient, a)) reload('Grade saved') }

      dialog.footer.querySelector('[data-action="all"]')?.addEventListener('click', () => gradePuzzles(submitted))
      dialog.body.querySelectorAll('[data-action]').forEach((btn) => btn.addEventListener('click', () => {
        const a = assignments.find((x) => String(x.id) === btn.closest('[data-id]').dataset.id)
        if (btn.dataset.action === 'player') return gradePuzzles([a])
        if (btn.dataset.action === 'quick') return quickGrade(a)
        if (btn.dataset.action === 'results') return showResults(a)
        openActionMenu(btn, [
          { label: 'Results', icon: 'chart', onSelect: () => showResults(a) },
          { label: 'View puzzles', icon: 'eye', onSelect: () => openExercisePuzzleViewer(exercise) },
          { label: 'Grade puzzles', icon: 'check', onSelect: () => gradePuzzles([a]) },
          { label: 'Quick grade', icon: 'edit', onSelect: () => quickGrade(a) },
          ...(a.is_final ? [] : [{
            label: 'Close for the student', icon: 'flag',
            onSelect: () => confirmThen({ title: 'Close for the student?', message: `${a.student_name} can no longer earn points in this exercise. Only resetting the score opens it again.`, confirmLabel: 'Close exercise', kind: 'primary' }, () => apiClient.markStudentExerciseAsFinal(a.id), 'Closed for the student')
          }]),
          { label: 'Reset score', icon: 'refresh', danger: true,
            onSelect: () => confirmThen({ title: 'Reset score?', message: `This clears ${a.student_name}'s score, answers, hints and wrong moves. The exercise can then be solved again for points.`, confirmLabel: 'Reset score' }, () => apiClient.resetStudentExerciseScore(a.id), 'Score reset') }
        ])
      }))
    } catch (error) {
      dialog.body.innerHTML = errorState(error.message)
    }
  }
  await render()
}
