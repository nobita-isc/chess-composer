// @vitest-environment jsdom
import { beforeEach, expect, it, vi } from 'vitest'

const PROFILE = { username: 'mai', role: 'student', display_name: '<b>Mai</b>', avatar: null, student_name: 'Nguyen Mai' }
let page, client, auth, frame
const submit = (form) => page.querySelector(`[data-form="${form}"]`).dispatchEvent(new Event('submit', { cancelable: true }))
const error = (form) => page.querySelector(`[data-form="${form}"] .ct-field-error`)
const type = (id, value) => { page.querySelector(`#${id}`).value = value }

beforeEach(async () => {
  vi.resetModules() // the profile is kept in a module
  document.body.innerHTML = '<div id="frame"></div><div id="page"></div>'
  client = {
    getProfile: vi.fn(async () => PROFILE),
    updateProfile: vi.fn(async ({ display_name: name }) => ({ ...PROFILE, display_name: name.trim() || null }))
  }
  auth = { changePassword: vi.fn(async () => {}) }
  const { phoneHeadHtml, sidebarHtml, showMyProfile } = await import('../src/core/app-frame.js')
  frame = document.querySelector('#frame')
  frame.innerHTML = sidebarHtml({ items: [], active: 'profile', username: 'mai', roleLabel: 'Student' }) + phoneHeadHtml({ title: 'My exercises', subtitle: 'Hi,', greets: true, username: 'mai', active: 'exercises' })
  showMyProfile(frame, client)
  page = document.querySelector('#page')
  await (await import('../src/profile/profile-page.js')).renderProfilePage(page, client, auth)
})

it('shows the name as text, in the frame too, and asks for the profile once', () => {
  expect(document.querySelector('b')).toBeNull()
  expect(page.querySelector('#profile-name').value).toBe('<b>Mai</b>')
  expect(frame.querySelector('[data-my-name]').textContent).toBe('<b>Mai</b>')
  expect(frame.querySelector('[data-phone-subtitle]').textContent).toBe('Hi, <b>Mai</b>')
  expect(page.textContent).toContain('Nguyen Mai')
  expect(client.getProfile).toHaveBeenCalledTimes(1)
})

it('changes the name everywhere; without one the username shows', async () => {
  for (const [typed, shown] of [[' Linh ', 'Linh'], ['', 'mai']]) {
    type('profile-name', typed)
    submit('name')
    await vi.waitFor(() => expect(frame.querySelector('[data-my-name]').textContent).toBe(shown))
    expect(frame.querySelector('[data-my-avatar]').textContent).toBe(shown[0].toUpperCase())
    await vi.waitFor(() => expect(page.querySelector('[data-form="name"] [type="submit"]').disabled).toBe(false))
  }
})

it('sends no password when the two new ones differ, and shows what the server says', async () => {
  type('current-password', 'old'); type('new-password', 'New-password-1'); type('repeat-password', 'New-password-2')
  submit('password')
  await vi.waitFor(() => expect(error('password').textContent).toMatch(/different/))
  expect(auth.changePassword).not.toHaveBeenCalled()

  auth.changePassword.mockRejectedValueOnce(new Error('The current password is wrong'))
  await vi.waitFor(() => expect(page.querySelector('[data-form="password"] [type="submit"]').disabled).toBe(false))
  type('repeat-password', 'New-password-1')
  submit('password')
  await vi.waitFor(() => expect(error('password').textContent).toMatch(/current password is wrong/))
  expect(page.querySelector('#new-password').value).toBe('New-password-1')

  submit('password')
  await vi.waitFor(() => expect(page.querySelector('#new-password').value).toBe(''))
  expect(auth.changePassword).toHaveBeenLastCalledWith('old', 'New-password-1')
  expect(error('password').hidden).toBe(true)
})
