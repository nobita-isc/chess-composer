/**
 * analysis-list.js
 * Library table of the user's games with per-row actions (Open / Analyze / Delete)
 * and a status cell the batch runner can update live.
 */

import { escapeHtml } from '../shared/chess-puzzle-utils.js'

const fmt = (v) => (v == null ? '—' : `${v}%`)

function statusCell(g) {
  if (g.status === 'done') return `<span class="ga-st ga-st-done">Done</span>`
  if (g.status === 'analyzing') return `<span class="ga-st ga-st-run">Analyzing…</span>`
  return `<span class="ga-st ga-st-pending">Pending</span>`
}

function rowHtml(g) {
  const acc = g.status === 'done' ? `${fmt(g.accuracy_white)} / ${fmt(g.accuracy_black)}` : '—'
  const action =
    g.status === 'done'
      ? `<button class="ga-btn ga-sm ga-primary" data-act="open" data-id="${g.id}">Open</button>`
      : `<button class="ga-btn ga-sm" data-act="analyze" data-id="${g.id}">Analyze</button>`
  return `<tr data-row="${g.id}">
    <td class="ga-td-title">${escapeHtml(g.white || '?')} vs ${escapeHtml(g.black || '?')}</td>
    <td>${escapeHtml(g.result || '')}</td>
    <td class="ga-td-status">${statusCell(g)}</td>
    <td>${acc}</td>
    <td class="ga-td-actions">
      ${action}
      <button class="ga-btn ga-sm ga-danger" data-act="delete" data-id="${g.id}">Delete</button>
    </td>
  </tr>`
}

/**
 * @param {Array} games
 * @param {{ onOpen?, onAnalyze?, onDelete? }} [opts]
 * @returns {{ el: HTMLElement, updateRow: (id:string, patch:object)=>void }}
 */
export function renderGameList(games, { onOpen, onAnalyze, onDelete } = {}) {
  const wrap = document.createElement('div')
  wrap.className = 'ga-list'

  if (!games.length) {
    wrap.innerHTML = '<div class="ga-empty">No games yet. Click “Add games” to upload or paste PGN.</div>'
    return { el: wrap, updateRow() {} }
  }

  wrap.innerHTML = `<table class="ga-table">
    <thead><tr><th>Game</th><th>Result</th><th>Status</th><th>Acc. W/B</th><th></th></tr></thead>
    <tbody>${games.map(rowHtml).join('')}</tbody>
  </table>`

  wrap.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-act]')
    if (!btn) return
    const { act, id } = btn.dataset
    if (act === 'open') onOpen && onOpen(id)
    else if (act === 'analyze') onAnalyze && onAnalyze(id)
    else if (act === 'delete') onDelete && onDelete(id)
  })

  return {
    el: wrap,
    /** Patch a row's status text and (optionally) accuracy/action without a full re-render. */
    updateRow(id, patch = {}) {
      const tr = wrap.querySelector(`[data-row="${id}"]`)
      if (!tr) return
      if (patch.statusText != null) {
        tr.querySelector('.ga-td-status').innerHTML = `<span class="ga-st ga-st-run">${escapeHtml(patch.statusText)}</span>`
      } else if (patch.status) {
        tr.querySelector('.ga-td-status').innerHTML = statusCell({ status: patch.status })
      }
      if (patch.done) {
        const g = { ...patch.game, status: 'done' }
        tr.outerHTML = rowHtml(g)
      }
    }
  }
}
