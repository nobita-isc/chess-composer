/**
 * app-frame.js
 * Sidebar for both roles, and the student's phone header and tab bar. On a phone the admin's sidebar
 * becomes a bar at the top and tabs at the bottom (admin-phone.css); items with `more` go into a menu there.
 */

import { loadMyProfile, myProfile, onMyProfile } from '../profile/my-profile.js'
import { openActionMenu } from '../shared/action-menu.js'
import { avatar, updateAvatar } from '../shared/avatar.js'
import { crownMark, icon } from '../shared/ui-icons.js'
import { button, escapeHtml } from '../shared/ui-parts.js'

export const ADMIN_NAV = [
  { route: 'generate', path: '/generate', id: 'nav-generate', label: 'Generate', icon: 'bolt' },
  { route: 'exercises', path: '/exercises', id: 'exercises-btn', label: 'Exercises', icon: 'book' },
  { route: 'courses', path: '/courses', id: 'nav-courses', label: 'Courses', icon: 'course' },
  { route: 'reports', path: '/reports', id: 'admin-btn', label: 'Reports', icon: 'flag', more: true },
  { route: 'users', path: '/users', id: 'users-btn', label: 'Users', icon: 'users' },
  { route: 'videos', path: '/videos', id: 'nav-videos', label: 'Videos', icon: 'video', more: true },
  { route: 'analysis', path: '/analysis', id: 'nav-analysis', label: 'Analysis', icon: 'chart', more: true }
]

export const STUDENT_NAV = [
  { route: 'exercises', path: '/my-exercises', label: 'My exercises', short: 'Exercises', icon: 'book' },
  { route: 'courses', path: '/courses', label: 'Courses', icon: 'course' },
  { route: 'performance', path: '/performance', label: 'Performance', short: 'Stats', icon: 'chart' },
  { route: 'analysis', path: '/analysis', label: 'Analysis', icon: 'search' }
]

const PROFILE = { route: 'profile', path: '/profile' }

const current = (item, active) => (item.route === active ? ' aria-current="page"' : '')

/** The profile may not have loaded yet; the frame then shows the username until it has. */
const shownName = (username) => myProfile()?.display_name || username || '?'
const myAvatar = (username) => avatar({ name: shownName(username), image: myProfile()?.avatar, mine: true })

export function sidebarHtml({ items, active, username, roleLabel }) {
  return `<div class="ct-sidebar-inner">
    <div class="ct-brand">${crownMark(28)}Chess Trainer</div>
    <nav class="ct-nav" aria-label="Main">${items
      .map((it) => `<button type="button" class="ct-nav-item${it.more ? ' ct-nav-item--more' : ''}"${it.id ? ` id="${it.id}"` : ''} data-route="${it.route}"${current(it, active)}>${icon(it.icon, 20)}${it.label}</button>`)
      .join('')}${items.some((it) => it.more) ? `<button type="button" class="ct-nav-item ct-nav-more" data-more${items.some((it) => it.more && it.route === active) ? ' aria-current="true"' : ''} aria-haspopup="menu" aria-expanded="false">${icon('more', 20)}More</button>` : ''}</nav>
    <div class="ct-sidebar-user">
      <button type="button" class="ct-me" data-route="profile"${current(PROFILE, active)} title="My profile">
        ${myAvatar(username)}
        <span class="ct-sidebar-name"><span data-my-name>${escapeHtml(shownName(username))}</span><span class="ct-sidebar-role">${escapeHtml(roleLabel)}</span></span>
      </button>
      <button type="button" class="ct-logout" data-logout aria-label="Log out" title="Log out">${icon('logout', 20)}</button>
    </div>
  </div>`
}

/** @param {{ title: string, subtitle: string, greets?: boolean, username: string, active: string }} opts - greets: the name follows the subtitle */
export function phoneHeadHtml({ title, subtitle, greets, username, active }) {
  return `<header class="ct-phone-head"><div><h1 class="ct-title">${escapeHtml(title)}</h1><div class="ct-subtitle" data-phone-subtitle${greets ? ` data-my-name="${escapeHtml(subtitle)} "` : ''}>${escapeHtml(greets ? `${subtitle} ${shownName(username)}` : subtitle)}</div></div><div class="ct-actions"><button type="button" class="ct-phone-me" data-route="profile"${current(PROFILE, active)} aria-label="My profile">${myAvatar(username)}</button>${button('', { icon: 'logout', size: 44, name: 'Log out', kind: 'quiet', attrs: { 'data-logout': true } })}</div></header>`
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
  const more = rootEl.querySelector('[data-more]')
  if (rootEl.querySelector('.ct-nav-item--more[aria-current]')) more?.setAttribute('aria-current', 'true')
  else more?.removeAttribute('aria-current')
}

/**
 * Shows the own name and photo inside rootEl as soon as they are known, and again when they change.
 * @returns {() => void} stops it
 */
export function showMyProfile(rootEl, apiClient) {
  const stop = onMyProfile(({ display_name: name, username, avatar: image }) => {
    rootEl.querySelectorAll('[data-my-name]').forEach((el) => { el.textContent = el.dataset.myName + (name || username) }) // the value stands before the name
    rootEl.querySelectorAll('[data-my-avatar]').forEach((el) => updateAvatar(el, { name: name || username, image }))
  })
  loadMyProfile(apiClient).catch(() => {}) // the username stays
  return stop
}

/** Wire every nav and log out control inside rootEl. */
export function bindFrame(rootEl, items, { onNavigate, onLogout }) {
  rootEl.querySelectorAll('[data-route]').forEach((el) => {
    const item = [...items, PROFILE].find((it) => it.route === el.dataset.route)
    if (item) el.addEventListener('click', () => onNavigate(item.path))
  })
  rootEl.querySelector('[data-more]')?.addEventListener('click', (e) => {
    openActionMenu(e.currentTarget, items.filter((it) => it.more).map((it) => ({ label: it.label, icon: it.icon, onSelect: () => onNavigate(it.path) })))
  })
  rootEl.querySelectorAll('[data-logout]').forEach((el) => el.addEventListener('click', onLogout))
}
