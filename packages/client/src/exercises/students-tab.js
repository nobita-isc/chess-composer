/**
 * students-tab.js
 * Student profiles: add, edit, statistics, delete.
 */

import { showStudentDialog } from './StudentDialog.js'
import { SKILL_LEVEL_LABELS, skillBadge } from './skill-levels.js'
import { showStudentPerformance } from './student-performance-dialog.js'
import { showAppConfirm } from '../shared/app-dialogs.js'
import { showToast } from '../shared/toast.js'
import { button, emptyState, errorState, escapeHtml, table } from '../shared/ui-parts.js'

const COLUMNS = [
  { label: 'Student', width: 34 },
  { label: 'Email', width: 26 },
  { label: 'Level', width: 16 },
  { label: 'Actions', width: 24, end: true }
]

function studentRow(s) {
  return {
    attrs: { 'data-id': s.id },
    cells: [
      `<div class="ct-person"><span class="ct-avatar ct-avatar--student" aria-hidden="true">${escapeHtml((s.name || '?').charAt(0).toUpperCase())}</span>${escapeHtml(s.name)}</div>`,
      s.email ? escapeHtml(s.email) : '<span class="ct-muted">No email</span>',
      SKILL_LEVEL_LABELS[s.skill_level] ? skillBadge(s.skill_level) : '<span class="ct-muted">Not set</span>',
      `<div class="ct-row-actions">${button('Statistics', { size: 32, attrs: { 'data-action': 'performance' } })}${button('Edit', { size: 32, attrs: { 'data-action': 'edit' } })}${button('Delete', { size: 32, kind: 'danger', attrs: { 'data-action': 'delete' } })}</div>`
    ]
  }
}

export async function renderStudentsTab(content, apiClient, { refresh, openDialogs }) {
  const run = async (action, id) => {
    try {
      if (action === 'performance') return await showStudentPerformance(apiClient, id, { openDialogs })
      if (action === 'edit') {
        if (!(await showStudentDialog(apiClient, await apiClient.getStudent(id)))) return
        showToast('Student updated')
      }
      if (action === 'delete') {
        const ok = await showAppConfirm({ title: 'Delete student?', message: 'This permanently deletes the student and all their exercise assignments.', confirmLabel: 'Delete student', icon: 'delete' })
        if (!ok) return
        await apiClient.deleteStudent(id)
        showToast('Student deleted')
      }
      refresh()
    } catch (error) {
      showToast(error.message, 'error')
    }
  }

  try {
    const students = await apiClient.getStudents()
    content.innerHTML = `
      <div class="ct-actions ct-actions--end">${button('Add student', { icon: 'plus', attrs: { id: 'add-student-btn' } })}</div>
      ${students.length ? table(COLUMNS, students.map(studentRow), { min: 720 }) : emptyState('No students yet', 'Add a student to assign exercises to them.')}`
    content.querySelector('#add-student-btn').addEventListener('click', async () => {
      if (await showStudentDialog(apiClient)) {
        showToast('Student added')
        refresh()
      }
    })
    content.querySelectorAll('[data-action]').forEach((btn) => btn.addEventListener('click', () => run(btn.dataset.action, btn.closest('tr').dataset.id)))
  } catch (error) {
    content.innerHTML = errorState(error.message)
  }
}
