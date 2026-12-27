/**
 * analysis-movelist.js
 * Rated moves in pairs, by move number, with the user's own lines under the move they replace.
 * Click a move to jump to it. Book moves carry no icon, only brown text and one key: there are
 * too many of them.
 */

import { moveNumber, numberedMove } from './move-number.js'
import { ratingIcon } from './rating-icon.js'
import { button, escapeHtml } from '../shared/ui-parts.js'

function cell(m) {
  if (!m) return '<span></span>'
  const book = m.classification === 'book'
  return `<button type="button" class="ct-move${book ? ' ct-move--book' : ''}" data-ply="${Number(m.ply) || 0}"${book ? ` aria-label="${escapeHtml(m.san)}, book move"` : ''}>${escapeHtml(m.san)}${book ? '' : ratingIcon(m.classification)}</button>`
}

/** Rows of [White's move, Black's move]; a game that starts with Black has no first White move. */
function toRows(moves) {
  const rows = []
  for (const m of moves) {
    if (m.color === 'w' || !rows.length) rows.push([])
    rows.at(-1)[m.color === 'w' ? 0 : 1] = m
  }
  return rows
}

function lineHtml(line) {
  const moves = line.moves.map((m, i) => `<button type="button" class="ct-line-move" data-line="${line.id}" data-index="${i + 1}">${escapeHtml(m.color === 'w' || i === 0 ? numberedMove(m) : m.san)}${m.record ? ratingIcon(m.record.classification, 16) : ''}</button>`)
  return `<div class="ct-line" role="group" aria-label="Your line">${moves.join('')}${button('', { icon: 'close', size: 32, kind: 'quiet', name: 'Remove this line', attrs: { 'data-remove-line': line.id } })}</div>`
}

/**
 * @param {Array} moves - move records from analyzeGame()
 * @param {{ onSelect?: (ply: number) => void, onSelectLine?: (id: number, index: number) => void, onRemoveLine?: (id: number) => void }} [opts]
 * @returns {{ el: HTMLElement, setLines: (lines: Array) => void, setCurrent: (at: { ply: number, line?: object, index?: number }, opts?: { scroll?: boolean }) => void }}
 */
export function renderMoveList(moves, { onSelect, onSelectLine, onRemoveLine } = {}) {
  const el = document.createElement('div')
  el.className = 'ct-card ct-card--12'
  const rows = toRows(moves).map(([white, black]) => `<div class="ct-move-row"><span class="ct-move-no">${moveNumber(white || black)}.</span>${cell(white)}${cell(black)}</div>`).join('')
  const key = moves.some((m) => m.classification === 'book') ? '<span class="ct-book-key">Brown: book move</span>' : ''
  el.innerHTML = `<div class="ct-moves-head"><h2 class="ct-h2">Moves</h2>${key}</div><div class="ct-moves">${rows}</div>`
  const scroller = el.querySelector('.ct-moves')

  el.addEventListener('click', (e) => {
    const btn = e.target.closest('button')
    if (!btn) return
    if (btn.dataset.removeLine) onRemoveLine?.(Number(btn.dataset.removeLine))
    else if (btn.dataset.line) onSelectLine?.(Number(btn.dataset.line), Number(btn.dataset.index))
    else onSelect?.(Number(btn.dataset.ply))
  })

  let lastPly = 0
  const lineMove = (line, index) => el.querySelector(`[data-line="${line}"][data-index="${index}"]`)

  return {
    el,
    setLines(lines) {
      const { line, index, removeLine } = el.contains(document.activeElement) ? document.activeElement.dataset : {}
      el.querySelectorAll('.ct-line').forEach((x) => x.remove())
      const rowEls = [...el.querySelectorAll('.ct-move-row')]
      const rowAfter = (l) => el.querySelector(`[data-ply="${l.basePly + 1}"]`)?.closest('.ct-move-row') || rowEls.at(-1)
      // Newest first: each goes right under the row, so they end up oldest first.
      for (const l of [...lines].reverse()) rowAfter(l).insertAdjacentHTML('afterend', lineHtml(l))
      const again = line ? lineMove(line, index) : removeLine && el.querySelector(`[data-remove-line="${removeLine}"]`)
      if (again) again.focus({ preventScroll: true })
      else if (removeLine) el.querySelector(`[data-ply="${lastPly}"], .ct-move`)?.focus({ preventScroll: true })
    },
    /** scroll: false when the user did not move, so the list stays where they put it */
    setCurrent({ ply, line, index }, { scroll = true } = {}) {
      lastPly = ply
      el.querySelector('[aria-current]')?.removeAttribute('aria-current')
      const move = line ? lineMove(line.id, index) : el.querySelector(`[data-ply="${ply}"]`)
      move?.setAttribute('aria-current', 'true')
      if (!scroll) return
      if (!move) { scroller.scrollTop = 0; return } // the start of the game
      // Scroll the list only, never the page: the board must stay in view.
      const top = move.offsetTop // measured from the list, which is a positioned element
      if (top < scroller.scrollTop) scroller.scrollTop = top
      else if (top + move.offsetHeight > scroller.scrollTop + scroller.clientHeight) scroller.scrollTop = top + move.offsetHeight - scroller.clientHeight
    }
  }
}
