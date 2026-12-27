/** avatar.js - A person's photo, or the first letter of their name. The name always stands next to it. */

import { escapeHtml } from './ui-parts.js'

const inside = ({ image, name }) => image
  ? `<img src="${escapeHtml(image)}" alt="">`
  : escapeHtml(([...(name || '?')][0]).toUpperCase())

/** @param {{ name: string, image?: string|null, className?: string, mine?: boolean }} opts - mine: changes with the own profile */
export function avatar({ name, image, className = '', mine = false }) {
  return `<span class="ct-avatar${className ? ` ${className}` : ''}" aria-hidden="true"${mine ? ' data-my-avatar' : ''}>${inside({ image, name })}</span>`
}

export function updateAvatar(el, person) {
  el.innerHTML = inside(person)
}
