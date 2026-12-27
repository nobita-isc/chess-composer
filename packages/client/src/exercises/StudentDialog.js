/**
 * StudentDialog.js
 * Dialog for creating/editing students
 */

import { openDialog } from '../shared/dialog.js';
import { escapeHtml } from '../shared/ui-parts.js';
const SKILL_LEVELS = [
  { value: 'beginner', label: 'Beginner' },
  { value: 'intermediate', label: 'Intermediate' },
  { value: 'advanced', label: 'Advanced' }
];

/**
 * Show the student dialog
 * @param {ApiClient} apiClient - API client instance
 * @param {object|null} student - Existing student data for editing
 * @returns {Promise<object|null>} - Created/updated student or null if cancelled
 */
export function showStudentDialog(apiClient, student = null) {
  const isEditing = !!student;

  return new Promise((resolve) => {
    let answer = null;
    const { el: dialog, close } = openDialog({
      title: isEditing ? 'Edit student' : 'Add student',
      width: 520,
      zIndex: 55000, // above the full-page screens
      onClose: () => resolve(answer),
      bodyHtml: `
        <form id="student-form" class="student-form">
          <div class="form-group">
            <label for="student-name">Name *</label>
            <input type="text" id="student-name" required
              value="${escapeHtml(student?.name || '')}"
              placeholder="Enter student name">
          </div>

          <div class="form-group">
            <label for="student-email">Email</label>
            <input type="email" id="student-email"
              value="${escapeHtml(student?.email || '')}"
              placeholder="student@example.com">
          </div>

          <div class="form-group">
            <label for="student-skill">Skill level</label>
            <select id="student-skill">
              ${SKILL_LEVELS.map(level => `
                <option value="${level.value}" ${student?.skill_level === level.value ? 'selected' : ''}>
                  ${level.label}
                </option>
              `).join('')}
            </select>
          </div>

          <div class="form-group">
            <label for="student-notes">Notes</label>
            <textarea id="student-notes" rows="3"
              placeholder="Optional notes about the student">${escapeHtml(student?.notes || '')}</textarea>
          </div>

          <div class="form-error" id="form-error"></div>

          <div class="dialog-actions">
            <button type="button" class="ct-btn cancel-btn">Cancel</button>
            <button type="submit" class="ct-btn ct-btn--primary save-btn">
              ${isEditing ? 'Save changes' : 'Add student'}
            </button>
          </div>
        </form>`
    });

    const closeDialog = (result) => {
      answer = result;
      close();
    };
    dialog.querySelector('.cancel-btn').addEventListener('click', () => closeDialog(null));

    dialog.querySelector('#student-form').addEventListener('submit', async (e) => {
      e.preventDefault();

      const name = dialog.querySelector('#student-name').value.trim();
      const email = dialog.querySelector('#student-email').value.trim();
      const skill_level = dialog.querySelector('#student-skill').value;
      const notes = dialog.querySelector('#student-notes').value.trim();

      const errorEl = dialog.querySelector('#form-error');
      const saveBtn = dialog.querySelector('.save-btn');

      if (!name) {
        errorEl.textContent = 'Name is required';
        return;
      }

      try {
        errorEl.textContent = '';
        saveBtn.disabled = true;
        saveBtn.textContent = 'Saving…';

        let result;
        if (isEditing) {
          result = await apiClient.updateStudent(student.id, {
            name,
            email: email || null,
            skill_level,
            notes: notes || null
          });
        } else {
          result = await apiClient.createStudent({
            name,
            email: email || null,
            skill_level,
            notes: notes || null
          });
        }

        closeDialog(result);
      } catch (error) {
        errorEl.textContent = error.message;
        saveBtn.disabled = false;
        saveBtn.textContent = isEditing ? 'Save changes' : 'Add student';
      }
    });

    dialog.querySelector('#student-name').focus();
  });
}


export default showStudentDialog;
