/**
 * ui-parts.js
 * Markup for the shared parts of the design system. Styles: public/css/design/components.css.
 * Every text argument is escaped here; arguments named `html` are trusted markup from other parts.
 */

import { icon } from './ui-icons.js'

const ENTITIES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }

export function escapeHtml(value) {
  return value == null ? '' : String(value).replace(/[&<>"']/g, (ch) => ENTITIES[ch])
}

function attributes(attrs) {
  return Object.entries(attrs)
    .filter(([, v]) => v !== undefined && v !== null && v !== false)
    .map(([k, v]) => (v === true ? ` ${k}` : ` ${k}="${escapeHtml(v)}"`))
    .join('')
}

/**
 * @param {string} label - visible text; '' makes an icon-only button, which then needs `name`
 * @param {{ kind?: 'secondary'|'primary'|'quiet'|'danger'|'danger-fill'|'danger-quiet', size?: 32|40|44|48,
 *   icon?: string, iconEnd?: string, name?: string, block?: boolean, type?: string, className?: string,
 *   attrs?: object }} [opts]
 */
export function button(label, opts = {}) {
  const { kind = 'secondary', size = 40, icon: start, iconEnd, name, block, type = 'button', className = '', attrs = {} } = opts
  if (!label && !name) throw new Error('An icon-only button needs a name')
  const classes = [
    'ct-btn',
    kind !== 'secondary' && `ct-btn--${kind}`,
    size !== 40 && `ct-btn--${size}`,
    !label && 'ct-btn--icon',
    block && 'ct-btn--block',
    className
  ].filter(Boolean).join(' ')
  const iconSize = size === 32 ? 16 : 18
  const named = name ? { 'aria-label': name, title: label ? undefined : name } : {}
  return `<button type="${type}" class="${classes}"${attributes({ ...named, ...attrs })}>${start ? icon(start, iconSize) : ''}${escapeHtml(label)}${iconEnd ? icon(iconEnd, 18) : ''}</button>`
}

export function badge(label, kind = 'neutral', iconName) {
  return `<span class="ct-badge ct-badge--${kind}">${iconName ? icon(iconName, 14) : ''}${escapeHtml(label)}</span>`
}

/** @param {number} percent - clamped to 0..100 */
export function progressBar(percent, label = 'Progress') {
  const pct = Math.max(0, Math.min(100, Math.round(Number(percent) || 0)))
  return `<div class="ct-progress" role="img" aria-label="${escapeHtml(label)} ${pct}%"><div style="width: ${pct}%"></div></div>`
}

/** Bar with "2 of 6 solved" under it. */
export function progressCount(done, total, unit) {
  return `<div class="ct-progress-group">${progressBar(total > 0 ? (done / total) * 100 : 0)}<span>${Number(done) || 0} of ${Number(total) || 0} ${escapeHtml(unit)}</span></div>`
}

/** @param {string} [noteMore] - end of the note, left out on a phone */
export function statCard(label, value, note = '', tone = '', noteMore = '') {
  return `<div class="ct-card ct-stat"><div class="ct-stat-label">${escapeHtml(label)}</div><div class="ct-stat-value">${escapeHtml(value)}</div><div class="ct-stat-note${tone ? ` ct-stat-note--${tone}` : ''}">${escapeHtml(note)}${noteMore ? `<span class="ct-on-desktop"> ${escapeHtml(noteMore)}</span>` : ''}</div></div>`
}

/** @param {Array<{ id: string, label: string }>} items */
export function tabs(items, activeId, label = 'Sections') {
  return `<div class="ct-tabs" role="group" aria-label="${escapeHtml(label)}">${items
    .map((t) => `<button type="button" class="ct-tab" data-tab="${escapeHtml(t.id)}"${t.id === activeId ? ' aria-current="true"' : ''}>${escapeHtml(t.label)}</button>`)
    .join('')}</div>`
}

/** Mark one tab of a rendered `tabs()` group as current. */
export function setActiveTab(groupEl, id) {
  groupEl.querySelectorAll('.ct-tab').forEach((el) => {
    if (el.dataset.tab === id) el.setAttribute('aria-current', 'true')
    else el.removeAttribute('aria-current')
  })
}

export function pageHead(title, subtitle, actionsHtml = '') {
  return `<header class="ct-head"><div><h1 class="ct-title">${escapeHtml(title)}</h1><div class="ct-subtitle">${escapeHtml(subtitle)}</div></div><div class="ct-actions">${actionsHtml}</div></header>`
}

const BANNER_ICONS = { success: 'check', warning: 'alert', danger: 'alert', info: 'bulb' }

export function banner(kind, title, text = '') {
  return `<div class="ct-banner ct-banner--${kind}">${icon(BANNER_ICONS[kind] || 'bulb', 20)}<div><div class="ct-banner-title">${escapeHtml(title)}</div><div class="ct-banner-text">${escapeHtml(text)}</div></div></div>`
}

export function emptyState(title, hint = '') {
  return `<div class="ct-card ct-state empty-state"><strong>${escapeHtml(title)}</strong>${escapeHtml(hint)}</div>`
}

export function loadingState(text = 'Loading…') {
  return `<div class="ct-state" role="status">${escapeHtml(text)}</div>`
}

export function errorState(text) {
  return `<div class="error-message" role="alert">${banner('danger', 'Something went wrong', text)}</div>`
}

/**
 * On a phone each row becomes a card with the column names in it, so nothing needs scrolling sideways;
 * up to three columns stay a table. The roles are written out because cards lose those of a table.
 * @param {Array<{ label: string, width?: number, end?: boolean }>} columns - width in percent
 * @param {Array<{ attrs?: object, cells: string[] }>} rows - cells are trusted markup; the first is the row header
 */
export function table(columns, rows, { min = 720 } = {}) {
  const cls = (c) => (c.end ? ' class="ct-num"' : '')
  const head = columns.map((c) => `<th scope="col" role="columnheader"${cls(c)}${c.width ? ` style="width: ${c.width}%"` : ''}>${c.label ? escapeHtml(c.label) : '<span class="ct-visually-hidden">Actions</span>'}</th>`).join('')
  const body = rows
    .map((r) => `<tr role="row"${attributes(r.attrs || {})}>${r.cells.map((h, i) => (i ? `<td role="cell" data-label="${escapeHtml(columns[i].label || '')}"${cls(columns[i])}>${h}</td>` : `<th scope="row" role="rowheader">${h}</th>`)).join('')}</tr>`)
    .join('')
  return `<div class="ct-table-wrap${columns.length > 3 ? ' ct-table-wrap--cards' : ''}"><table class="ct-table" role="table" style="--min: ${min}px"><thead role="rowgroup"><tr role="row">${head}</tr></thead><tbody role="rowgroup">${body}</tbody></table></div>`
}
