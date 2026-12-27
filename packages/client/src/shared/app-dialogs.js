/**
 * app-dialogs.js
 * Confirm, prompt and alert in the app's own style.
 */

import { openDialog } from './dialog.js'
import { button, escapeHtml } from './ui-parts.js'

const ABOVE_OTHER_DIALOGS = 65000

function ask({ title, bodyHtml, footerHtml, wire }) {
  return new Promise((resolve) => {
    let answer
    const dialog = openDialog({ title, width: 440, zIndex: ABOVE_OTHER_DIALOGS, bodyHtml, footerHtml, onClose: () => resolve(answer) })
    wire(dialog, (value) => { answer = value; dialog.close() })
  })
}

/**
 * @param {{ title: string, message: string, confirmLabel?: string, kind?: 'danger-fill'|'primary' }} options
 * @returns {Promise<boolean>}
 */
export async function showAppConfirm({ title, message, confirmLabel = 'Confirm', kind = 'danger-fill' }) {
  return (await ask({
    title,
    bodyHtml: `<p class="ct-dialog-text">${escapeHtml(message)}</p>`,
    footerHtml: button('Cancel', { attrs: { 'data-dialog-close': true, 'data-action': 'cancel' } }) + button(confirmLabel, { kind, attrs: { 'data-action': 'confirm' } }),
    wire: ({ el }, done) => el.querySelector('[data-action="confirm"]').addEventListener('click', () => done(true))
  })) === true
}

/** @returns {Promise<string|null>} the trimmed text, or null when cancelled or empty */
export async function showAppPrompt({ title, message = '', placeholder = '', defaultValue = '' }) {
  const answer = await ask({
    title,
    bodyHtml: `${message ? `<p class="ct-dialog-text">${escapeHtml(message)}</p>` : ''}<input type="text" id="app-prompt-input" class="ct-input" aria-label="${escapeHtml(title)}" placeholder="${escapeHtml(placeholder)}" value="${escapeHtml(defaultValue)}" autofocus>`,
    footerHtml: button('Cancel', { attrs: { 'data-dialog-close': true, 'data-action': 'cancel' } }) + button('Save', { kind: 'primary', attrs: { 'data-action': 'confirm' } }),
    wire: ({ el }, done) => {
      const input = el.querySelector('#app-prompt-input')
      input.select()
      const save = () => done(input.value.trim() || null)
      el.querySelector('[data-action="confirm"]').addEventListener('click', save)
      input.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); save() } }) // else the same key press also activates the button that gets the focus back
    }
  })
  return answer ?? null
}

/** @returns {Promise<void>} */
export async function showAppAlert({ title, message }) {
  await ask({
    title,
    bodyHtml: `<p class="ct-dialog-text">${escapeHtml(message)}</p>`,
    footerHtml: button('OK', { kind: 'primary', attrs: { 'data-dialog-close': true, 'data-action': 'ok' } }),
    wire: () => {}
  })
}
