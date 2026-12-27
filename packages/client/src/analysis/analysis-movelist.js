/**
 * analysis-movelist.js
 * Rated moves in pairs, by move number. Click a move to jump to it.
 * Book moves carry no icon, only brown text and one key: there are too many of them.
 */

import { ratingIcon } from './rating-icon.js'
import { escapeHtml } from '../shared/ui-parts.js'

function cell(m) {
  if (!m) return '<span></span>'
  const book = m.classification === 'book'
  return `<button type="button" class="ct-move${book ? ' ct-move--book' : ''}" data-ply="${Number(m.ply) || 0}"${book ? ` aria-label="${escapeHtml(m.san)}, book move"` : ''}>${escapeHtml(m.san)}${book ? '' : ratingIcon(m.classification)}</button>`
}

/**
 * @param {Array} moves - move records from analyzeGame()
 * @param {{ currentPly?: number, onSelect?: (ply:number)=>void }} [opts]
 * @returns {{ el: HTMLElement, setCurrent: (ply:number)=>void }}
 */
export function renderMoveList(moves, { currentPly = 0, onSelect } = {}) {
  const el = document.createElement('div')
  el.className = 'ct-card ct-card--12'

  let rows = ''
  for (let i = 0; i < moves.length; i += 2) {
    rows += `<div class="ct-move-row"><span class="ct-move-no">${Math.ceil(moves[i].ply / 2)}.</span>${cell(moves[i])}${cell(moves[i + 1])}</div>`
  }
  const key = moves.some((m) => m.classification === 'book') ? '<span class="ct-book-key">Brown: book move</span>' : ''
  el.innerHTML = `<div class="ct-moves-head"><h2 class="ct-h2">Moves</h2>${key}</div><div class="ct-moves">${rows}</div>`
  const scroller = el.querySelector('.ct-moves')

  el.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-ply]')
    if (btn) onSelect?.(Number(btn.dataset.ply))
  })

  const setCurrent = (ply) => {
    el.querySelector('[aria-current]')?.removeAttribute('aria-current')
    const move = el.querySelector(`[data-ply="${ply}"]`)
    if (!move) return
    move.setAttribute('aria-current', 'true')
    // Scroll the list only, never the page: the board must stay in view.
    const top = move.offsetTop - scroller.offsetTop
    if (top < scroller.scrollTop) scroller.scrollTop = top
    else if (top + move.offsetHeight > scroller.scrollTop + scroller.clientHeight) scroller.scrollTop = top + move.offsetHeight - scroller.clientHeight
  }
  setCurrent(currentPly)
  return { el, setCurrent }
}
