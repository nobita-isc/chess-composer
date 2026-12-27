/** Create or edit a course, and choose which students get it. */

import { SKILL_LEVEL_LABELS } from '../exercises/skill-levels.js'
import { openDialog } from '../shared/dialog.js'
import { showToast } from '../shared/toast.js'
import { badge, button, emptyState, errorState, escapeHtml, loadingState } from '../shared/ui-parts.js'

/** @param {object|null} existing - the course to edit; a new one without it */
export function showCourseDialog(apiClient, onSaved, existing = null) {
  const dialog = openDialog({
    title: existing ? 'Edit course' : 'New course',
    bodyHtml: `
      <div class="ct-field"><label for="course-title">Title</label><input class="ct-input" id="course-title" type="text" value="${escapeHtml(existing?.title)}" placeholder="For example, Learn the Italian Game" autofocus><div class="ct-field-error" id="course-error" role="alert" hidden></div></div>
      <div class="ct-field"><label for="course-desc">Description</label><textarea class="ct-input" id="course-desc" rows="3" placeholder="What students will learn">${escapeHtml(existing?.description)}</textarea></div>
      <div class="ct-field"><label for="course-skill">Skill level</label><select class="ct-input" id="course-skill">${Object.entries(SKILL_LEVEL_LABELS)
        .map(([value, label]) => `<option value="${value}"${existing?.skill_level === value ? ' selected' : ''}>${label}</option>`).join('')}</select></div>`,
    footerHtml: button('Cancel', { attrs: { 'data-dialog-close': true } }) + button(existing ? 'Save changes' : 'Create course', { kind: 'primary', attrs: { 'data-action': 'save' } })
  })
  const $ = (selector) => dialog.el.querySelector(selector)
  const fail = (message) => { $('#course-error').hidden = false; $('#course-error').textContent = message }
  const saveBtn = $('[data-action="save"]')

  saveBtn.addEventListener('click', async () => {
    const data = { title: $('#course-title').value.trim(), description: $('#course-desc').value.trim(), skill_level: $('#course-skill').value }
    if (!data.title) return fail('Enter a title')
    saveBtn.disabled = true
    try {
      await (existing ? apiClient.updateCourse(existing.id, data) : apiClient.createCourse(data))
      showToast(existing ? 'Course saved' : 'Course created')
      dialog.close()
      onSaved()
    } catch (error) {
      saveBtn.disabled = false
      fail(error.message)
    }
  })
}

export async function showAssignDialog(apiClient, courseId) {
  const dialog = openDialog({ title: 'Assign course', width: 480, bodyHtml: loadingState('Loading students…') })
  try {
    const [students, assignments] = await Promise.all([apiClient.getStudents(), apiClient.getCourseAssignments(courseId)])
    const assigned = new Set(assignments.map((a) => a.student_id))
    if (!students.length) {
      dialog.body.innerHTML = emptyState('No students yet', 'Add students under Exercises, Students.')
      return
    }
    dialog.body.innerHTML = `<div class="ct-choice-list">${students.map((s) =>
      `<label class="ct-choice"><input type="checkbox" value="${escapeHtml(s.id)}"${assigned.has(s.id) ? ' checked disabled' : ''}><span>${escapeHtml(s.name)}</span>${assigned.has(s.id) ? badge('Already assigned') : ''}</label>`).join('')}</div>`
    dialog.footer.hidden = false
    dialog.footer.innerHTML = button('Cancel', { attrs: { 'data-dialog-close': true } }) + button('Assign', { kind: 'primary', attrs: { 'data-action': 'assign' } })
    const assignBtn = dialog.footer.querySelector('[data-action="assign"]')
    assignBtn.addEventListener('click', async () => {
      const selected = [...dialog.body.querySelectorAll('input:checked:not(:disabled)')].map((i) => i.value)
      if (!selected.length) return showToast('Select at least one student', 'error')
      assignBtn.disabled = true
      try {
        await apiClient.assignCourse(courseId, selected)
        showToast(`Assigned to ${selected.length} student${selected.length === 1 ? '' : 's'}`)
        dialog.close()
      } catch (error) {
        assignBtn.disabled = false
        showToast(error.message, 'error')
      }
    })
  } catch (error) {
    dialog.body.innerHTML = errorState(error.message)
  }
}
