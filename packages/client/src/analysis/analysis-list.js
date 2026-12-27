/**
 * analysis-list.js
 * The user's games, with a status the analysis run updates while it works.
 */

import { gameTitle } from './analysis-review.js'
import { badge, button, emptyState, escapeHtml, table } from '../shared/ui-parts.js'

const COLUMNS = [
  { label: 'Game', width: 34 },
  { label: 'Status', width: 20 },
  { label: 'White accuracy', width: 14, end: true },
  { label: 'Black accuracy', width: 14, end: true },
  { label: 'Actions', width: 18, end: true }
]

const STATUS = {
  done: () => badge('Analyzed', 'success', 'check'),
  analyzing: () => badge('Analyzing…', 'info'),
  pending: () => badge('Not analyzed')
}

const percent = (v, done) => (done && v != null ? `${escapeHtml(v)}%` : '<span class="ct-muted">None</span>')

function rowOf(game) {
  const done = game.status === 'done'
  return {
    attrs: { 'data-row': game.id },
    cells: [
      escapeHtml(gameTitle(game)),
      `<span data-status aria-live="polite">${(STATUS[game.status] || STATUS.pending)()}</span>`,
      percent(game.accuracy_white, done),
      percent(game.accuracy_black, done),
      `<div class="ct-row-actions">${done
        ? button('Review', { size: 32, attrs: { 'data-action': 'open' } })
        : button('Analyze', { size: 32, attrs: { 'data-action': 'analyze' } })}${button('Delete', { size: 32, kind: 'danger', attrs: { 'data-action': 'delete' } })}</div>`
    ]
  }
}

/**
 * @param {Array} games
 * @param {{ onOpen, onAnalyze, onDelete }} handlers - each called with the game
 * @returns {{ el: HTMLElement, showStatus: (id, text, kind?) => void, update: (game) => void }}
 */
export function renderGameList(games, { onOpen, onAnalyze, onDelete }) {
  const el = document.createElement('div')
  const byId = new Map(games.map((g) => [String(g.id), g]))

  const render = () => {
    el.innerHTML = byId.size
      ? table(COLUMNS, [...byId.values()].map(rowOf), { min: 780 })
      : emptyState('No games yet', 'Add a game as a PGN file or paste its moves.')
  }
  render()

  el.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-action]')
    if (!btn) return
    const game = byId.get(btn.closest('[data-row]').dataset.row)
    ;({ open: onOpen, analyze: onAnalyze, delete: onDelete })[btn.dataset.action](game)
  })

  const row = (id) => [...el.querySelectorAll('[data-row]')].find((r) => r.dataset.row === String(id))

  return {
    el,
    showStatus(id, text, kind = 'info') {
      const cell = row(id)?.querySelector('[data-status]')
      if (cell) cell.innerHTML = badge(text, kind)
      const analyze = row(id)?.querySelector('[data-action="analyze"]')
      if (analyze) analyze.disabled = kind === 'info'
    },
    update(game) {
      byId.set(String(game.id), game)
      const holder = document.createElement('div')
      holder.innerHTML = table(COLUMNS, [rowOf(game)])
      row(game.id)?.replaceWith(holder.querySelector('tbody tr'))
    }
  }
}
