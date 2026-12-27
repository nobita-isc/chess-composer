/** profile-page.js - "My profile", for every role: photo and name, password, and what only an admin can change. */

import { avatar, updateAvatar } from '../shared/avatar.js'
import { passwordInput, setupPasswordToggles } from '../shared/password-field.js'
import { showToast } from '../shared/toast.js'
import { button, errorState, escapeHtml, loadingState, pageHead } from '../shared/ui-parts.js'
import { makeAvatar, PHOTO_TYPES } from './avatar-image.js'
import { loadMyProfile, myProfile, setMyProfile } from './my-profile.js'

const MAX_NAME = 50

const personalCard = (profile) => `
  <section class="ct-card ct-profile-card" aria-labelledby="profile-personal">
    <h2 class="ct-h2" id="profile-personal">Photo and name</h2>
    <div class="ct-profile-photo">
      ${avatar({ name: profile.display_name || profile.username, image: profile.avatar, className: 'ct-avatar--96' })}
      <div class="ct-stack">
        <div class="ct-actions">
          ${button('Change photo', { icon: 'upload', attrs: { 'data-action': 'photo' } })}
          ${button('Remove', { kind: 'danger-quiet', name: 'Remove photo', attrs: { 'data-action': 'remove-photo', hidden: !profile.avatar } })}
        </div>
        <div class="ct-note">JPEG, PNG or WebP. The middle of the picture is used.</div>
        <input type="file" accept="${PHOTO_TYPES.join(',')}" data-photo-file hidden>
      </div>
    </div>
    <form data-form="name" class="ct-profile-form">
      <div class="ct-field">
        <label for="profile-name">Display name</label>
        <input type="text" id="profile-name" class="ct-input" maxlength="${MAX_NAME}" autocomplete="nickname" placeholder="${escapeHtml(profile.username)}" value="${escapeHtml(profile.display_name)}" aria-describedby="profile-name-note">
        <div class="ct-note" id="profile-name-note">Shown in the app instead of your username.${profile.role === 'student' ? ' Your teacher still sees the name on your student record.' : ''}</div>
      </div>
      <div class="ct-field-error" role="alert" hidden></div>
      <div class="ct-actions">${button('Save name', { kind: 'primary', type: 'submit' })}</div>
    </form>
  </section>`

const passwordCard = (profile) => `
  <section class="ct-card ct-profile-card" aria-labelledby="profile-password">
    <h2 class="ct-h2" id="profile-password">Password</h2>
    <form data-form="password" class="ct-profile-form" novalidate>
      <input type="text" autocomplete="username" value="${escapeHtml(profile.username)}" hidden>
      <div class="ct-field"><label for="current-password">Current password</label>${passwordInput({ id: 'current-password', autocomplete: 'current-password', className: 'ct-input' })}</div>
      <div class="ct-field"><label for="new-password">New password</label>${passwordInput({ id: 'new-password', autocomplete: 'new-password', className: 'ct-input', describedBy: 'new-password-note' })}
        <div class="ct-note" id="new-password-note">At least 8 characters, with an uppercase letter, a lowercase letter and a number</div></div>
      <div class="ct-field"><label for="repeat-password">New password again</label>${passwordInput({ id: 'repeat-password', autocomplete: 'new-password', className: 'ct-input' })}</div>
      <div class="ct-field-error" role="alert" hidden></div>
      <div class="ct-note">You stay signed in here. Other devices are signed out within 15 minutes.</div>
      <div class="ct-actions">${button('Change password', { kind: 'primary', type: 'submit' })}</div>
    </form>
  </section>`

function accountCard({ username, role, student_name: student }) {
  const rows = [['Username', username], ['Role', role === 'admin' ? 'Administrator' : 'Student'], ...(role === 'student' ? [['Student record', student || 'None']] : [])]
  return `
  <section class="ct-card ct-profile-card" aria-labelledby="profile-account">
    <h2 class="ct-h2" id="profile-account">Account</h2>
    <dl class="ct-profile-facts">${rows.map(([label, value]) => `<div><dt>${label}</dt><dd>${escapeHtml(value)}</dd></div>`).join('')}</dl>
    <div class="ct-note">${role === 'admin' ? 'An admin can change these under Users.' : 'Ask your teacher to change these.'}</div>
  </section>`
}

/** Runs a form's work once at a time, and shows what went wrong under its fields. */
function onSubmit(form, work) {
  const error = form.querySelector('.ct-field-error')
  const submit = form.querySelector('[type="submit"]')
  form.addEventListener('submit', async (e) => {
    e.preventDefault()
    if (submit.disabled) return
    error.hidden = true
    submit.disabled = true
    try {
      await work()
    } catch (problem) {
      error.textContent = problem.message
      error.hidden = false
    } finally {
      submit.disabled = false
    }
  })
}

function bindPhoto(page, apiClient) {
  const picker = page.querySelector('[data-photo-file]')
  const change = page.querySelector('[data-action="photo"]')
  const remove = page.querySelector('[data-action="remove-photo"]')
  const save = async (work, message) => {
    change.disabled = remove.disabled = true
    try {
      setMyProfile(await work())
      showToast(message)
    } catch (error) {
      showToast(error.message, 'error')
    } finally {
      change.disabled = remove.disabled = false
      remove.hidden = !myProfile().avatar
      updateAvatar(page.querySelector('.ct-avatar--96'), shownPerson())
      if (remove.hidden && document.activeElement === document.body) change.focus()
    }
  }
  change.addEventListener('click', () => picker.click())
  picker.addEventListener('change', () => {
    const [file] = picker.files
    picker.value = '' // the same file may be chosen again
    if (file) save(async () => apiClient.setAvatar(await makeAvatar(file)), 'Photo changed')
  })
  remove.addEventListener('click', () => save(() => apiClient.removeAvatar(), 'Photo removed'))
}

const shownPerson = () => ({ name: myProfile().display_name || myProfile().username, image: myProfile().avatar })

/**
 * @param {HTMLElement} container
 * @param {import('../api/ApiClient.js').ApiClient} apiClient
 * @param {{ changePassword: (current: string, next: string) => Promise<void> }} authManager
 */
export async function renderProfilePage(container, apiClient, authManager) {
  container.innerHTML = `${pageHead('My profile', 'Your photo, name and password')}<div class="ct-profile">${loadingState()}</div>`
  const page = container.querySelector('.ct-profile')
  try {
    await loadMyProfile(apiClient)
  } catch (error) {
    page.innerHTML = errorState(error.message)
    return
  }
  const profile = myProfile()
  page.innerHTML = personalCard(profile) + passwordCard(profile) + accountCard(profile)
  setupPasswordToggles(page)
  bindPhoto(page, apiClient)

  const nameForm = page.querySelector('[data-form="name"]')
  onSubmit(nameForm, async () => {
    const input = nameForm.querySelector('#profile-name')
    setMyProfile(await apiClient.updateProfile({ display_name: input.value }))
    input.value = myProfile().display_name ?? ''
    updateAvatar(page.querySelector('.ct-avatar--96'), shownPerson())
    showToast('Name saved')
  })

  const passwordForm = page.querySelector('[data-form="password"]')
  onSubmit(passwordForm, async () => {
    const [current, next, again] = ['current', 'new', 'repeat'].map((id) => passwordForm.querySelector(`#${id}-password`).value)
    if (!current || !next) throw new Error('Enter your current and your new password')
    if (next !== again) throw new Error('The two new passwords are different')
    await authManager.changePassword(current, next)
    passwordForm.reset()
    showToast('Password changed')
  })
}
