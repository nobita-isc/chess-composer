/** Choose which students get an exercise. */

import { showStudentDialog } from './StudentDialog.js'
import { skillBadge } from './skill-levels.js'
import { openDialog } from '../shared/dialog.js'
import { showToast } from '../shared/toast.js'
import { button, emptyState, errorState, escapeHtml, loadingState } from '../shared/ui-parts.js'

export async function showAssignDialog(apiClient, exerciseId, { openDialogs, onAssigned }) {
  const dialog = openDialog({ title: 'Assign to students', width: 480, bodyHtml: loadingState('Loading students…'), onClose: () => openDialogs.delete(dialog) })
  openDialogs.add(dialog)

  try {
    const students = await apiClient.getStudents()
    dialog.footer.hidden = false
    if (!students.length) {
      dialog.body.innerHTML = emptyState('No students yet', 'Add a student first.')
      dialog.footer.innerHTML = button('Add student', { kind: 'primary', icon: 'plus', attrs: { 'data-action': 'add' } })
      dialog.footer.querySelector('[data-action="add"]').addEventListener('click', async () => {
        dialog.close()
        if (await showStudentDialog(apiClient)) showAssignDialog(apiClient, exerciseId, { openDialogs, onAssigned })
      })
      return
    }

    dialog.body.innerHTML = `<div class="ct-choice-list">${students
      .map((s) => `<label class="ct-choice"><input type="checkbox" value="${escapeHtml(s.id)}"><span>${escapeHtml(s.name)}</span>${skillBadge(s.skill_level)}</label>`)
      .join('')}</div>`
    dialog.footer.innerHTML = button('Cancel', { attrs: { 'data-dialog-close': true } }) + button('Assign', { kind: 'primary', attrs: { 'data-action': 'assign' } })
    const assignBtn = dialog.footer.querySelector('[data-action="assign"]')
    assignBtn.addEventListener('click', async () => {
      const selected = [...dialog.body.querySelectorAll('input:checked')].map((i) => i.value)
      if (!selected.length) return showToast('Select at least one student', 'error')
      assignBtn.disabled = true
      try {
        const result = await apiClient.assignExercise(exerciseId, selected)
        if (result.errors?.length) showToast(`Assigned with warnings: ${result.errors[0]}`, 'error')
        else showToast(`Assigned to ${result.assigned.length} student${result.assigned.length === 1 ? '' : 's'}`)
        dialog.close()
        onAssigned()
      } catch (error) {
        assignBtn.disabled = false
        showToast(error.message, 'error')
      }
    })
  } catch (error) {
    dialog.body.innerHTML = errorState(error.message)
  }
}
