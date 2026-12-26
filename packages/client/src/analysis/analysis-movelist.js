/**
 * analysis-movelist.js
 * Renders the classified move list (paired by move number). Click a move to jump to it.
 */

import { CATEGORIES } from './move-classifier.js'
import { escapeHtml } from '../shared/chess-puzzle-utils.js'

function cell(m) {
  if (!m) return '<span class="ga-ml-cell ga-ml-empty"></span>'
  const c = CATEGORIES[m.classification] || {}
  return `<button class="ga-ml-cell" data-ply="${Number(m.ply) || 0}" style="--cat:${c.color || '#888'}" title="${escapeHtml(c.label || '')}">
    <span class="ga-ml-san">${escapeHtml(m.san)}</span><span class="ga-ml-sym">${c.symbol || ''}</span>
  </button>`
}

/**
 * @param {Array} moves - move records from analyzeGame()
 * @param {{ currentPly?: number, onSelect?: (ply:number)=>void }} [opts]
 * @returns {{ el: HTMLElement, setCurrent: (ply:number)=>void }}
 */
export function renderMoveList(moves, { currentPly = 0, onSelect } = {}) {
  const wrap = document.createElement('div')
  wrap.className = 'ga-movelist'

  let html = ''
  for (let i = 0; i < moves.length; i += 2) {
    const w = moves[i]
    const b = moves[i + 1]
    const no = Math.ceil(w.ply / 2)
    html += `<div class="ga-ml-row"><span class="ga-ml-no">${no}.</span>${cell(w)}${cell(b)}</div>`
  }
  wrap.innerHTML = html

  wrap.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-ply]')
    if (btn && onSelect) onSelect(parseInt(btn.dataset.ply, 10))
  })

  const api = {
    el: wrap,
    setCurrent(ply) {
      wrap.querySelectorAll('.ga-ml-cell.current').forEach((x) => x.classList.remove('current'))
      const c = wrap.querySelector(`[data-ply="${ply}"]`)
      if (c) {
        c.classList.add('current')
        c.scrollIntoView({ block: 'nearest' })
      }
    }
  }
  api.setCurrent(currentPly)
  return api
}
