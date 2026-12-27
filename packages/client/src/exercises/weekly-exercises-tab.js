/**
 * weekly-exercises-tab.js
 * This week's exercise on top, then every exercise with its grading state.
 */

import { showAssignDialog } from './assign-exercise-dialog.js'
import { showExerciseAssignments } from './exercise-assignments-dialog.js'
import { exerciseTitle, gradingBadge, gradingState } from './exercise-progress-labels.js'
import { openExercisePuzzleViewer } from './ExercisePuzzleViewer.js'
import { openPrintPreview, openPrintSolutions } from './PrintPreview.js'
import { openActionMenu } from '../shared/action-menu.js'
import { showAppConfirm, showAppPrompt } from '../shared/app-dialogs.js'
import { rowMoreButton } from '../shared/row-more-button.js'
import { showToast } from '../shared/toast.js'
import { button, emptyState, errorState, escapeHtml, progressBar, table } from '../shared/ui-parts.js'
import { weekNumber, weekRange } from '../shared/week-format.js'

const COLUMNS = [
  { label: 'Exercise', width: 30 },
  { label: 'Week', width: 16 },
  { label: 'Puzzles', width: 9, end: true },
  { label: 'Assigned', width: 10, end: true },
  { label: 'Graded', width: 15 },
  { label: 'Actions', width: 20, end: true }
]

function weekCard(week, exercise) {
  const range = `This week, ${escapeHtml(weekRange(week.week_start, week.week_end, { long: true }) || week.week_label)}`
  if (!exercise) {
    return `<div class="ct-card ct-week-card"><div><div class="ct-week-range">${range}</div><div class="ct-week-name">No exercise yet</div></div></div>`
  }
  const { assigned, graded, remaining, percent } = gradingState(exercise)
  const main = !assigned
    ? button('Assign students', { kind: 'primary', attrs: { 'data-week-action': 'assign' } })
    : remaining
      ? button(`Grade ${remaining} remaining`, { kind: 'primary', attrs: { 'data-week-action': 'grade' } })
      : button('Review grades', { attrs: { 'data-week-action': 'grade' } })
  return `<div class="ct-card ct-week-card">
    <div><div class="ct-week-range">${range}</div><div class="ct-week-name">${escapeHtml(exerciseTitle(exercise))}</div></div>
    <div class="ct-week-progress"><div><span>Graded</span><strong>${graded} of ${assigned} students</strong></div>${progressBar(percent, 'Graded')}</div>
    ${main}
  </div>`
}

function exerciseRow(ex) {
  const title = exerciseTitle(ex)
  const week = weekNumber(ex.week_start)
  return {
    attrs: { 'data-id': ex.id },
    cells: [
      `${escapeHtml(title)}${week && title !== `Week ${week}` ? `<div class="ct-table-sub">Week ${week}</div>` : ''}`,
      escapeHtml(weekRange(ex.week_start, ex.week_end) || ex.week_label),
      String(Number(ex.puzzle_count) || 0),
      String(Number(ex.total_assigned) || 0),
      gradingBadge(ex),
      `<div class="ct-row-actions">${rowMoreButton(title)}${button('Play', { size: 32, attrs: { 'data-action': 'play' } })}${button('Grade', { size: 32, attrs: { 'data-action': 'grade' } })}${button('', { size: 32, icon: 'print', name: `Print ${title}`, attrs: { 'data-action': 'print' } })}</div>`
    ]
  }
}

export async function renderWeeklyExercisesTab(content, apiClient, { refresh, openDialogs }) {
  const run = async (action, ex) => {
    try {
      if (action === 'play') openExercisePuzzleViewer(await apiClient.getExercise(ex.id))
      if (action === 'print') openPrintPreview(await apiClient.getExercise(ex.id))
      if (action === 'print-solutions') openPrintSolutions(await apiClient.getExercise(ex.id))
      if (action === 'grade') await showExerciseAssignments(apiClient, ex.id, { openDialogs, onClose: refresh })
      if (action === 'assign') await showAssignDialog(apiClient, ex.id, { openDialogs, onAssigned: refresh })
      if (action === 'rename') {
        const name = await showAppPrompt({ title: 'Rename exercise', defaultValue: ex.name || '', placeholder: 'Exercise name' })
        if (!name || name === ex.name) return
        await apiClient.updateExercise(ex.id, name)
        showToast('Exercise renamed')
        refresh()
      }
      if (action === 'delete') {
        const ok = await showAppConfirm({ title: 'Delete exercise?', message: 'This permanently deletes the exercise and all student assignments.', confirmLabel: 'Delete exercise', icon: 'delete' })
        if (!ok) return
        await apiClient.deleteExercise(ex.id)
        showToast('Exercise deleted')
        refresh()
      }
    } catch (error) {
      showToast(error.message, 'error')
    }
  }

  const openMore = (anchor, ex) => openActionMenu(anchor, [
    { label: 'Assign to students', icon: 'users', onSelect: () => run('assign', ex) },
    { label: 'Print solutions', icon: 'print', onSelect: () => run('print-solutions', ex) },
    { label: 'Rename', icon: 'edit', onSelect: () => run('rename', ex) },
    { label: 'Delete', icon: 'trash', danger: true, onSelect: () => run('delete', ex) }
  ])

  try {
    const [exercises, week] = await Promise.all([apiClient.getExercises(), apiClient.getCurrentWeek()])
    const thisWeek = exercises.find((ex) => ex.week_start === week.week_start)
    content.innerHTML = weekCard(week, thisWeek) + (exercises.length
      ? table(COLUMNS, exercises.map(exerciseRow), { min: 860 })
      : emptyState('No exercises yet', 'Create one from the puzzles on the Generate screen, or by theme.'))

    content.querySelector('[data-week-action]')?.addEventListener('click', (e) => run(e.currentTarget.dataset.weekAction, thisWeek))
    content.querySelectorAll('[data-action]').forEach((btn) => {
      const ex = exercises.find((x) => String(x.id) === btn.closest('tr').dataset.id)
      btn.addEventListener('click', () => (btn.dataset.action === 'more' ? openMore(btn, ex) : run(btn.dataset.action, ex)))
    })
  } catch (error) {
    content.innerHTML = errorState(error.message)
  }
}
