/**
 * dialog.js
 * One dialog frame: title, close button, scrolling body, footer. Escape and the backdrop close it.
 */

import { button, escapeHtml } from './ui-parts.js'

let lastId = 0

/** Dialogs and full-page screens stack in the order they open; only the last one answers keys. */
export const isTopLayer = (el) => [...document.querySelectorAll('.ct-overlay, .pv-overlay')].at(-1) === el

/** Tab and Shift+Tab go round inside a dialog or a full-page screen. */
export function keepTabInside(box, e) {
  if (e.key !== 'Tab') return
  const stops = [...box.querySelectorAll('button, a[href], input, select, textarea, video, iframe, [tabindex="0"]')].filter((x) => !x.disabled && x.getClientRects().length)
  if (!stops.length) return
  const edge = e.shiftKey ? stops[0] : stops.at(-1)
  const now = document.activeElement
  if (now === edge || (e.shiftKey && now === box) || !box.contains(now)) {
    e.preventDefault()
    ;(e.shiftKey ? stops.at(-1) : stops[0]).focus()
  }
}

/**
 * @param {object} opts - { title, bodyHtml, footerHtml, width, zIndex, onClose, className }
 * @returns {{ el: HTMLElement, body: HTMLElement, footer: HTMLElement, close: () => void }}
 */
export function openDialog({ title, bodyHtml = '', footerHtml = '', width = 520, zIndex = 1000, onClose, className = '' }) {
  const before = document.activeElement
  const titleId = `ct-dialog-title-${++lastId}`
  const el = document.createElement('div')
  el.className = `ct-overlay ${className}`
  el.style.zIndex = String(zIndex)
  el.innerHTML = `
    <div class="ct-dialog" role="dialog" aria-modal="true" aria-labelledby="${titleId}" tabindex="-1" style="--width: ${width}px">
      <header class="ct-dialog-head"><h2 class="ct-dialog-title" id="${titleId}">${escapeHtml(title)}</h2>${button('', { icon: 'close', kind: 'quiet', name: 'Close', attrs: { 'data-dialog-close': true } })}</header>
      <div class="ct-dialog-body">${bodyHtml}</div>
      <footer class="ct-dialog-foot"${footerHtml ? '' : ' hidden'}>${footerHtml}</footer>
    </div>`
  document.body.appendChild(el)
  const box = el.querySelector('.ct-dialog')
  let open = true

  const close = () => {
    if (!open) return
    open = false
    document.removeEventListener('keydown', onKey)
    el.remove()
    onClose?.()
    if (before?.isConnected) before.focus()
  }
  const onKey = (e) => {
    if (!isTopLayer(el)) return
    if (e.key === 'Escape') { e.preventDefault(); close(); return }
    keepTabInside(box, e)
  }
  document.addEventListener('keydown', onKey)
  el.addEventListener('pointerdown', (e) => { if (e.target === el) close() })
  el.addEventListener('click', (e) => { if (e.target.closest('[data-dialog-close]')) close() })
  ;(box.querySelector('[autofocus]') || box).focus()

  return { el, body: el.querySelector('.ct-dialog-body'), footer: el.querySelector('.ct-dialog-foot'), close }
}
