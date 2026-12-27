/**
 * UserManagementPanel.js
 * Sign-in accounts for admins and students. Student profiles live under Exercises, Students.
 */

import { showAppAlert, showAppConfirm, showAppPrompt } from '../shared/app-dialogs.js'
import { openDialog } from '../shared/dialog.js'
import { showToast } from '../shared/toast.js'
import { icon } from '../shared/ui-icons.js'
import { badge, button, emptyState, errorState, escapeHtml, loadingState, pageHead, statCard, table } from '../shared/ui-parts.js'
import { shortDate } from '../shared/week-format.js'

const COLUMNS = [
  { label: 'Username', width: 26 },
  { label: 'Role', width: 14 },
  { label: 'Linked student', width: 22 },
  { label: 'Created', width: 18 },
  { label: 'Actions', width: 20, end: true }
]

function userRow(user) {
  const isStudent = user.role === 'student'
  return {
    attrs: { 'data-user-id': user.id },
    cells: [
      `<div class="ct-person"><span class="ct-avatar ct-avatar--${isStudent ? 'student' : 'admin'}" aria-hidden="true">${escapeHtml(user.username.charAt(0).toUpperCase())}</span>${escapeHtml(user.username)}</div>`,
      isStudent ? badge('Student', 'student') : badge('Admin', 'admin'),
      user.student_name ? escapeHtml(user.student_name) : '<span class="ct-muted">None</span>',
      escapeHtml(shortDate(user.created_at)),
      `<div class="ct-row-actions">${button('Edit', { size: 32, attrs: { 'data-action': 'edit' } })}${
        user.username !== 'admin' ? button('Delete', { size: 32, kind: 'danger', attrs: { 'data-action': 'delete' } }) : ''}</div>`
    ]
  }
}

/**
 * Render the user accounts page inside a container.
 * @returns {Function} cleanup function to call when navigating away
 */
export function renderUsersPage(container, apiClient) {
  container.innerHTML = `
    ${pageHead('User management', 'Manage admin and student accounts', button('Create user', { kind: 'primary', icon: 'plus', attrs: { id: 'create-user-btn' } }))}
    <div class="ct-grid" id="user-stats" style="--min: 240px"></div>
    <div id="user-list">${loadingState('Loading users…')}</div>
  `
  const listEl = container.querySelector('#user-list')

  const deleteUser = async (user) => {
    const confirmed = await showAppConfirm({ title: 'Delete user?', message: `Delete user "${user.username}"? This cannot be undone.`, confirmLabel: 'Delete user', icon: 'delete' })
    if (!confirmed) return
    try {
      await apiClient.deleteUser(user.id)
      showToast('User deleted')
      render()
    } catch (error) {
      showToast(error.message, 'error')
    }
  }

  const render = async () => {
    try {
      const [users, students] = await Promise.all([apiClient.getUsers(), apiClient.getStudents()])
      const count = (role) => users.filter((u) => u.role === role).length
      container.querySelector('#user-stats').innerHTML =
        statCard('Admins', count('admin'), 'Full access') + statCard('Students', count('student'), 'Own exercises and courses')
      listEl.innerHTML = users.length ? table(COLUMNS, users.map(userRow), { min: 760 }) : emptyState('No users yet')
      listEl.querySelectorAll('[data-action]').forEach((btn) => {
        const user = users.find((u) => String(u.id) === btn.closest('tr').dataset.userId)
        btn.addEventListener('click', () => {
          if (btn.dataset.action === 'edit') showEditUserDialog(apiClient, user, students, render)
          else deleteUser(user)
        })
      })
    } catch (error) {
      listEl.innerHTML = errorState(error.message)
    }
  }

  container.querySelector('#create-user-btn').addEventListener('click', () => showCreateUserDialog(apiClient, render))
  render()
  return () => {}
}

function showCreateUserDialog(apiClient, onSuccess) {
  const { el: dialog, close: closeDialog } = openDialog({
    title: 'Create user account',
    bodyHtml: `
      <form id="create-user-form" class="user-dialog-form" autocomplete="off">
        <div class="form-group">
          <label for="new-username">Username</label>
          <input type="text" id="new-username" placeholder="e.g. johndoe" autocomplete="off" required />
          <small>3 to 50 characters, letters, numbers, or underscores</small>
        </div>

        <div class="form-group">
          <label for="new-password">Password</label>
          <div class="ct-password">
            <input type="password" id="new-password" placeholder="Enter a strong password" autocomplete="new-password" required />
            <button type="button" data-target="new-password" aria-label="Show password" title="Show password">${icon('eye')}</button>
          </div>
          <small>Min 8 characters with uppercase, lowercase, and a number</small>
        </div>

        <div class="form-group">
          <label for="new-role">Role</label>
          <select id="new-role">
            <option value="student">Student</option>
            <option value="admin">Admin</option>
          </select>
        </div>

        <div class="form-group" id="student-link-group">
          <label for="new-student-id">Linked student</label>
          <select id="new-student-id">
            <option value="">Loading students…</option>
          </select>
          <small>Optional. Lets the student see their exercises and courses.</small>
          <button type="button" id="create-student-inline" class="ct-btn ct-btn--32">New student</button>
        </div>

        <div id="create-user-error" class="form-error" style="display: none;"></div>

        <div class="dialog-actions">
          <button type="button" id="cancel-create-user" class="ct-btn">Cancel</button>
          <button type="submit" id="submit-create-user" class="ct-btn ct-btn--primary">Create user</button>
        </div>
      </form>`
  });
  dialog.querySelector('#cancel-create-user').addEventListener('click', closeDialog);

  const roleSelect = dialog.querySelector('#new-role');
  const studentLinkGroup = dialog.querySelector('#student-link-group');

  roleSelect.addEventListener('change', () => {
    studentLinkGroup.style.display = roleSelect.value === 'student' ? '' : 'none';
  });

  const studentSelect = dialog.querySelector('#new-student-id');
  loadStudentsForSelect(apiClient, studentSelect);

  // Create new student inline
  dialog.querySelector('#create-student-inline').addEventListener('click', async () => {
    const name = await showAppPrompt({ title: 'New student', placeholder: 'Enter student name' });
    if (!name) return;
    try {
      const student = await apiClient.createStudent({ name, skill_level: 'beginner' });
      const option = document.createElement('option');
      option.value = student.id;
      option.textContent = student.name;
      option.selected = true;
      studentSelect.appendChild(option);
    } catch (err) {
      showAppAlert({ title: 'Error', message: `Failed to create student: ${err.message}` });
    }
  });

  // Password toggle
  setupPasswordToggles(dialog);

  const errorEl = dialog.querySelector('#create-user-error');

  dialog.querySelector('#create-user-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    errorEl.style.display = 'none';

    const username = dialog.querySelector('#new-username').value.trim();
    const password = dialog.querySelector('#new-password').value;
    const role = roleSelect.value;
    const studentId = dialog.querySelector('#new-student-id').value || null;

    if (!username || !password) {
      errorEl.textContent = 'Username and password are required';
      errorEl.style.display = 'block';
      return;
    }

    const submitBtn = dialog.querySelector('#submit-create-user');
    submitBtn.disabled = true;
    submitBtn.textContent = 'Creating…';

    try {
      const data = { username, password, role };
      if (role === 'student' && studentId) {
        data.student_id = studentId;
      }

      await apiClient.createUser(data);
      closeDialog();
      onSuccess();
    } catch (error) {
      errorEl.textContent = error.message || 'Failed to create user';
      errorEl.style.display = 'block';
      submitBtn.disabled = false;
      submitBtn.textContent = 'Create user';
    }
  });

  dialog.querySelector('#new-username').focus();
}

function showEditUserDialog(apiClient, user, students, onSuccess) {
  const { el: dialog, close: closeDialog } = openDialog({
    title: `Edit user: ${user.username}`,
    bodyHtml: `
      <form id="edit-user-form" class="user-dialog-form" autocomplete="off">
        <div class="form-group">
          <label for="edit-username">Username</label>
          <input type="text" id="edit-username" value="${escapeHtml(user.username)}" autocomplete="off" />
        </div>

        <div class="form-group">
          <label for="edit-password">New password</label>
          <div class="ct-password">
            <input type="password" id="edit-password" placeholder="Leave empty to keep current" autocomplete="new-password" />
            <button type="button" data-target="edit-password" aria-label="Show password" title="Show password">${icon('eye')}</button>
          </div>
          <small>Leave empty to keep the current password</small>
        </div>

        <div class="form-group">
          <label for="edit-role">Role</label>
          <select id="edit-role">
            <option value="student" ${user.role === 'student' ? 'selected' : ''}>Student</option>
            <option value="admin" ${user.role === 'admin' ? 'selected' : ''}>Admin</option>
          </select>
        </div>

        <div class="form-group" id="edit-student-link-group" style="display: ${user.role === 'student' ? '' : 'none'}">
          <label for="edit-student-id">Linked student</label>
          <select id="edit-student-id">
            <option value="">None</option>
            ${students.map(s => `
              <option value="${s.id}" ${s.id === user.student_id ? 'selected' : ''}>
                ${escapeHtml(s.name)}
              </option>
            `).join('')}
          </select>
        </div>

        <div id="edit-user-error" class="form-error" style="display: none;"></div>

        <div class="dialog-actions">
          <button type="button" id="cancel-edit-user" class="ct-btn">Cancel</button>
          <button type="submit" id="submit-edit-user" class="ct-btn ct-btn--primary">Save changes</button>
        </div>
      </form>`
  });
  dialog.querySelector('#cancel-edit-user').addEventListener('click', closeDialog);

  const roleSelect = dialog.querySelector('#edit-role');
  const studentLinkGroup = dialog.querySelector('#edit-student-link-group');

  roleSelect.addEventListener('change', () => {
    studentLinkGroup.style.display = roleSelect.value === 'student' ? '' : 'none';
  });

  setupPasswordToggles(dialog);

  const errorEl = dialog.querySelector('#edit-user-error');

  dialog.querySelector('#edit-user-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    errorEl.style.display = 'none';

    const data = {};
    const username = dialog.querySelector('#edit-username').value.trim();
    const password = dialog.querySelector('#edit-password').value;
    const role = roleSelect.value;
    const studentId = dialog.querySelector('#edit-student-id').value || null;

    if (username !== user.username) data.username = username;
    if (password) data.password = password;
    if (role !== user.role) data.role = role;
    if (role === 'student') {
      data.student_id = studentId;
    } else {
      data.student_id = null;
    }

    if (Object.keys(data).length === 0) {
      closeDialog();
      return;
    }

    const submitBtn = dialog.querySelector('#submit-edit-user');
    submitBtn.disabled = true;
    submitBtn.textContent = 'Saving…';

    try {
      await apiClient.updateUser(user.id, data);
      closeDialog();
      onSuccess();
    } catch (error) {
      errorEl.textContent = error.message || 'Failed to update user';
      errorEl.style.display = 'block';
      submitBtn.disabled = false;
      submitBtn.textContent = 'Save changes';
    }
  });

  dialog.querySelector('#edit-username').focus();
}

async function loadStudentsForSelect(apiClient, selectEl) {
  try {
    const students = await apiClient.getStudents();
    selectEl.innerHTML = '<option value="">None</option>';
    students.forEach(s => {
      const option = document.createElement('option');
      option.value = s.id;
      option.textContent = s.name;
      selectEl.appendChild(option);
    });
  } catch {
    selectEl.innerHTML = '<option value="">Failed to load students</option>';
  }
}

/** Show and hide buttons of the password fields */
function setupPasswordToggles(container) {
  container.querySelectorAll('.ct-password button').forEach((btn) => btn.addEventListener('click', () => {
    const input = container.querySelector(`#${btn.dataset.target}`)
    const show = input.type === 'password'
    input.type = show ? 'text' : 'password'
    btn.title = show ? 'Hide password' : 'Show password'
    btn.setAttribute('aria-label', btn.title)
    btn.innerHTML = icon(show ? 'eyeOff' : 'eye')
  }))
}
