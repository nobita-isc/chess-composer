/**
 * action-menu.js
 * Small menu for row actions that do not fit as buttons. One menu is open at a time.
 */

import { escapeHtml } from './ui-parts.js'
import { icon } from './ui-icons.js'

let closeOpenMenu = null

/**
 * @param {HTMLElement} anchor - the button that opens the menu
 * @param {Array<{ label: string, icon?: string, danger?: boolean, disabled?: boolean, onSelect: () => void }>} items
 */
export function openActionMenu(anchor, items) {
  const wasOpenHere = anchor.getAttribute('aria-expanded') === 'true'
  if (closeOpenMenu) closeOpenMenu()
  if (wasOpenHere) return

  const menu = document.createElement('div')
  menu.className = 'ct-menu'
  menu.setAttribute('role', 'menu')
  menu.innerHTML = items
    .map((it, i) => `<button type="button" role="menuitem" data-index="${i}"${it.danger ? ' class="ct-menu-danger"' : ''}${it.disabled ? ' disabled' : ''}>${it.icon ? icon(it.icon, 16) : ''}${escapeHtml(it.label)}</button>`)
    .join('')
  document.body.appendChild(menu)

  const place = anchor.getBoundingClientRect()
  const { offsetWidth: w, offsetHeight: h } = menu
  menu.style.left = `${Math.max(8, Math.min(place.right - w, window.innerWidth - w - 8))}px`
  menu.style.top = `${place.bottom + h + 8 > window.innerHeight ? Math.max(8, place.top - h - 4) : place.bottom + 4}px`
  anchor.setAttribute('aria-expanded', 'true')

  const close = (returnFocus = false) => {
    menu.remove()
    anchor.setAttribute('aria-expanded', 'false')
    document.removeEventListener('pointerdown', onOutside, true)
    window.removeEventListener('scroll', onScroll, true)
    window.removeEventListener('hashchange', onScroll)
    closeOpenMenu = null
    if (returnFocus) anchor.focus()
  }
  const onOutside = (e) => { if (!menu.contains(e.target) && !anchor.contains(e.target)) close() }
  const onScroll = () => close()

  menu.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-index]')
    if (!btn) return
    e.stopPropagation()
    close(true)
    items[Number(btn.dataset.index)].onSelect()
  })
  menu.addEventListener('keydown', (e) => {
    const buttons = [...menu.querySelectorAll('button:not(:disabled)')]
    const at = buttons.indexOf(document.activeElement)
    if (e.key === 'Escape') { e.stopPropagation(); close(true) }
    else if (e.key === 'Tab') close()
    else if (e.key === 'ArrowDown') { e.preventDefault(); buttons[(at + 1) % buttons.length]?.focus() }
    else if (e.key === 'ArrowUp') { e.preventDefault(); buttons[(at - 1 + buttons.length) % buttons.length]?.focus() }
  })
  document.addEventListener('pointerdown', onOutside, true)
  window.addEventListener('scroll', onScroll, true)
  window.addEventListener('hashchange', onScroll)
  closeOpenMenu = close
  menu.querySelector('button:not(:disabled)')?.focus()
}
