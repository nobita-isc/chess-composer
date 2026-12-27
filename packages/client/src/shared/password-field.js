/** password-field.js - A password input with a button that shows what was typed. */

import { icon } from './ui-icons.js'
import { escapeHtml } from './ui-parts.js'

export function passwordInput({ id, autocomplete, placeholder = '', className = '', required = false, describedBy }) {
  return `<div class="ct-password">
    <input type="password" id="${id}"${className ? ` class="${className}"` : ''} autocomplete="${autocomplete}" placeholder="${escapeHtml(placeholder)}"${required ? ' required' : ''}${describedBy ? ` aria-describedby="${describedBy}"` : ''} />
    <button type="button" data-target="${id}" aria-label="Show password" title="Show password">${icon('eye')}</button>
  </div>`
}

/** Makes the show buttons of all password inputs inside container work. */
export function setupPasswordToggles(container) {
  container.querySelectorAll('.ct-password button').forEach((btn) => btn.addEventListener('click', () => {
    const input = container.querySelector(`#${btn.dataset.target}`)
    const show = input.type === 'password'
    input.type = show ? 'text' : 'password'
    btn.title = show ? 'Hide password' : 'Show password'
    btn.setAttribute('aria-label', btn.title)
    btn.innerHTML = icon(show ? 'eyeOff' : 'eye')
  }))
}
