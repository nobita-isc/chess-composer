/**
 * LoginView.js
 * Sign in: a puzzle on the left, the form on the right. Phones show the form only.
 */

import { authManager } from './AuthManager.js'
import { crownMark, icon } from '../shared/ui-icons.js'
import { button } from '../shared/ui-parts.js'
import { positionBoard } from '../shared/position-board.js'

const PUZZLE_FEN = '6k1/5p1p/4p3/4q3/3n4/2Q3P1/PP1N1P1P/6K1 b - - 0 1'

export function renderLoginView(container, onLoginSuccess) {
  container.innerHTML = `
    <div class="ct-login">
      <div class="ct-login-brand">
        <div class="ct-login-name">${crownMark(32)}Chess Trainer</div>
        <div class="ct-login-measure">${positionBoard(PUZZLE_FEN, { flipped: true, lastMove: ['e4', 'd2'], label: 'Chess puzzle, Black to move' })}</div>
        <div class="ct-login-measure">
          <div class="ct-login-lead">Black to move. Can you find the fork?</div>
          <div class="ct-login-text">Create puzzles, assign them to students and follow their progress.</div>
        </div>
      </div>
      <main class="ct-login-main">
        <div class="ct-login-name ct-login-name--phone">${crownMark(32)}Chess Trainer</div>
        <form id="login-form" class="ct-login-form" novalidate>
          <div><h1>Welcome back</h1><div class="ct-subtitle">Sign in to your account to continue</div></div>
          <div class="ct-field">
            <label for="login-username">Username</label>
            <input type="text" id="login-username" class="ct-input ct-input--44" name="username" autocomplete="username" placeholder="Enter your username" autofocus>
          </div>
          <div class="ct-field">
            <label for="login-password">Password</label>
            <div class="ct-password">
              <input type="password" id="login-password" class="ct-input ct-input--44" name="password" autocomplete="current-password" placeholder="Enter your password">
              <button type="button" id="login-pw-toggle" aria-label="Show password" title="Show password">${icon('eye')}</button>
            </div>
          </div>
          <div id="login-error" class="ct-field-error" role="alert" hidden></div>
          ${button('Sign in', { kind: 'primary', size: 44, type: 'submit', attrs: { id: 'login-submit-btn' } })}
        </form>
      </main>
    </div>`

  const form = container.querySelector('#login-form')
  const errorEl = container.querySelector('#login-error')
  const submitBtn = container.querySelector('#login-submit-btn')
  const pwToggle = container.querySelector('#login-pw-toggle')
  const pwInput = container.querySelector('#login-password')

  const showError = (message) => {
    errorEl.innerHTML = `${icon('alert', 16)}<span></span>`
    errorEl.querySelector('span').textContent = message
    errorEl.hidden = false
  }

  pwToggle.addEventListener('click', () => {
    const show = pwInput.type === 'password'
    pwInput.type = show ? 'text' : 'password'
    pwToggle.innerHTML = icon(show ? 'eyeOff' : 'eye')
    const name = show ? 'Hide password' : 'Show password'
    pwToggle.title = name
    pwToggle.setAttribute('aria-label', name)
  })

  form.addEventListener('submit', async (e) => {
    e.preventDefault()
    errorEl.hidden = true

    const username = form.querySelector('#login-username').value.trim()
    const password = pwInput.value
    if (!username || !password) {
      showError('Please enter both username and password')
      return
    }

    submitBtn.disabled = true
    submitBtn.textContent = 'Signing in…'
    try {
      onLoginSuccess(await authManager.login(username, password))
    } catch (error) {
      showError(error.message || 'Login failed. Please try again.')
      submitBtn.disabled = false
      submitBtn.textContent = 'Sign in'
    }
  })
}
