/**
 * app-frame.js
 * Sidebar for both roles, and the student's phone header and tab bar.
 */

import { crownMark, icon } from '../shared/ui-icons.js'
import { button, escapeHtml } from '../shared/ui-parts.js'

export const ADMIN_NAV = [
  { route: 'generate', path: '/generate', id: 'nav-generate', label: 'Generate', icon: 'bolt' },
  { route: 'exercises', path: '/exercises', id: 'exercises-btn', label: 'Exercises', icon: 'book' },
  { route: 'courses', path: '/courses', id: 'nav-courses', label: 'Courses', icon: 'course' },
  { route: 'reports', path: '/reports', id: 'admin-btn', label: 'Reports', icon: 'flag' },
  { route: 'users', path: '/users', id: 'users-btn', label: 'Users', icon: 'users' },
  { route: 'videos', path: '/videos', id: 'nav-videos', label: 'Videos', icon: 'video' },
  { route: 'analysis', path: '/analysis', id: 'nav-analysis', label: 'Analysis', icon: 'chart' }
]

export const STUDENT_NAV = [
  { route: 'exercises', path: '/my-exercises', label: 'My exercises', short: 'Exercises', icon: 'book' },
  { route: 'courses', path: '/courses', label: 'Courses', icon: 'course' },
  { route: 'performance', path: '/performance', label: 'Performance', short: 'Stats', icon: 'chart' },
  { route: 'analysis', path: '/analysis', label: 'Analysis', icon: 'search' }
]

const current = (item, active) => (item.route === active ? ' aria-current="page"' : '')

export function sidebarHtml({ items, active, username, roleLabel }) {
  const name = username || '?'
  return `<div class="ct-sidebar-inner">
    <div class="ct-brand">${crownMark(28)}Chess Trainer</div>
    <nav class="ct-nav" aria-label="Main">${items
      .map((it) => `<button type="button" class="ct-nav-item"${it.id ? ` id="${it.id}"` : ''} data-route="${it.route}"${current(it, active)}>${icon(it.icon, 20)}${it.label}</button>`)
      .join('')}</nav>
    <div class="ct-sidebar-user">
      <span class="ct-avatar" aria-hidden="true">${escapeHtml(name.charAt(0).toUpperCase())}</span>
      <div class="ct-sidebar-name">${escapeHtml(name)}<div class="ct-sidebar-role">${escapeHtml(roleLabel)}</div></div>
      <button type="button" class="ct-logout" data-logout aria-label="Log out" title="Log out">${icon('logout', 20)}</button>
    </div>
  </div>`
}

export function phoneHeadHtml(title, subtitle) {
  return `<header class="ct-phone-head"><div><h1 class="ct-title">${escapeHtml(title)}</h1><div class="ct-subtitle" data-phone-subtitle>${escapeHtml(subtitle)}</div></div>${button('', { icon: 'logout', size: 44, name: 'Log out', kind: 'quiet', attrs: { 'data-logout': true } })}</header>`
}

export function phoneTabsHtml(items, active) {
  return `<nav class="ct-phone-tabs" aria-label="Main">${items
    .map((it) => `<button type="button" class="ct-phone-tab" data-route="${it.route}"${current(it, active)}>${icon(it.icon, 22)}${it.short || it.label}</button>`)
    .join('')}</nav>`
}

export function setCurrentRoute(rootEl, route) {
  rootEl.querySelectorAll('[data-route]').forEach((el) => {
    if (el.dataset.route === route) el.setAttribute('aria-current', 'page')
    else el.removeAttribute('aria-current')
  })
}

/** Wire every nav and log out control inside rootEl. */
export function bindFrame(rootEl, items, { onNavigate, onLogout }) {
  rootEl.querySelectorAll('[data-route]').forEach((el) => {
    const item = items.find((it) => it.route === el.dataset.route)
    if (item) el.addEventListener('click', () => onNavigate(item.path))
  })
  rootEl.querySelectorAll('[data-logout]').forEach((el) => el.addEventListener('click', onLogout))
}
