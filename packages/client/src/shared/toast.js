/**
 * toast.js
 * Short message in the corner after an action.
 */

import { icon } from './ui-icons.js'
import { escapeHtml } from './ui-parts.js'

const LOOK = {
  success: { kind: 'success', icon: 'check' },
  error: { kind: 'danger', icon: 'alert' },
  info: { kind: 'info', icon: 'bulb' }
}

export function showToast(message, type = 'success') {
  const look = LOOK[type] || LOOK.info
  let stack = document.querySelector('.ct-toasts')
  if (!stack) {
    stack = document.createElement('div')
    stack.className = 'ct-toasts'
    stack.setAttribute('role', 'status')
    document.body.appendChild(stack)
  }
  const toast = document.createElement('div')
  toast.className = `ct-banner ct-banner--${look.kind} ct-toast`
  toast.innerHTML = `${icon(look.icon, 20)}<div>${escapeHtml(message)}</div>`
  stack.appendChild(toast)
  setTimeout(() => toast.remove(), 4000)
}
