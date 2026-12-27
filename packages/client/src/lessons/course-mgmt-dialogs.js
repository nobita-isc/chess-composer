/** Create or edit a course, and choose which students get it. */

import { SKILL_LEVEL_LABELS } from '../exercises/skill-levels.js'
import { showAppConfirm } from '../shared/app-dialogs.js'
import { openDialog } from '../shared/dialog.js'
import { showToast } from '../shared/toast.js'
import { button, emptyState, errorState, escapeHtml, loadingState } from '../shared/ui-parts.js'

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

/** Every student with a check mark: checked ones have the course. */
export async function showAssignDialog(apiClient, courseId) {
  const dialog = openDialog({ title: 'Assign course', width: 480, bodyHtml: loadingState('Loading students…') })
  try {
    const [students, assignments] = await Promise.all([apiClient.getStudents(), apiClient.getCourseAssignments(courseId)])
    let assigned = new Set(assignments.map((a) => a.student_id))
    if (!students.length) {
      dialog.body.innerHTML = emptyState('No students yet', 'Add students under Exercises, Students.')
      return
    }
    dialog.body.innerHTML = `<p class="ct-dialog-text">Checked students have this course.</p><div class="ct-choice-list">${students.map((s) =>
      `<label class="ct-choice"><input type="checkbox" value="${escapeHtml(s.id)}"${assigned.has(s.id) ? ' checked' : ''}><span>${escapeHtml(s.name)}</span></label>`).join('')}</div>`
    dialog.footer.hidden = false
    dialog.footer.innerHTML = button('Cancel', { attrs: { 'data-dialog-close': true } }) + button('Save', { kind: 'primary', attrs: { 'data-action': 'save' } })
    const saveBtn = dialog.footer.querySelector('[data-action="save"]')
    const boxes = [...dialog.body.querySelectorAll('input')]
    const added = () => boxes.filter((box) => box.checked && !assigned.has(box.value)).map((box) => box.value)
    const removed = () => boxes.filter((box) => !box.checked && assigned.has(box.value)).map((box) => box.value)
    const update = () => { saveBtn.disabled = !added().length && !removed().length }
    dialog.body.addEventListener('change', update)
    update()

    saveBtn.addEventListener('click', async () => {
      const [add, remove] = [added(), removed()]
      if (remove.length && !(await showAppConfirm({
        title: 'Remove course?',
        message: `${students.filter((s) => remove.includes(s.id)).map((s) => s.name).join(', ')} can no longer open this course. Their progress is kept and comes back if you assign it again.`,
        confirmLabel: 'Remove course'
      }))) return
      for (const el of [saveBtn, ...boxes]) el.disabled = true
      try {
        if (add.length) await apiClient.assignCourse(courseId, add)
        await Promise.all(remove.map((id) => apiClient.unassignCourse(courseId, id)))
        showToast('Assignments saved')
        dialog.close()
      } catch (error) {
        showToast(error.message, 'error')
        const now = await apiClient.getCourseAssignments(courseId).catch(() => null) // a part may have been saved
        if (!now) return dialog.close()
        assigned = new Set(now.map((a) => a.student_id))
        for (const box of boxes) box.disabled = false
        update()
      }
    })
  } catch (error) {
    dialog.body.innerHTML = errorState(error.message)
  }
}
