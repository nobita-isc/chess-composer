/**
 * analysis-board.js
 * View-only Chessground wrapper for the review screen. Shows a position, highlights the played
 * move, draws the engine's best move as a green arrow, and overlays a chess.com-style
 * classification badge on the played square (e.g. a "!!" Brilliant marker).
 *
 * The badge is a percentage-positioned HTML overlay (scales with the board, no geometry math vs
 * Chessground internals). Caller provides the badge element; the board is mounted in a sibling.
 */

import { Chessground } from 'chessground'
import { CATEGORIES } from './move-classifier.js'

function uciToSquares(uci) {
  return uci && uci.length >= 4 ? [uci.slice(0, 2), uci.slice(2, 4)] : null
}

/** Fractional column/row (0..7) of a square for the current orientation. */
function squareFrac(square, orientation) {
  const file = square.charCodeAt(0) - 97 // a..h -> 0..7
  const rank = parseInt(square[1], 10) - 1 // 1..8 -> 0..7
  const col = orientation === 'white' ? file : 7 - file
  const row = orientation === 'white' ? 7 - rank : rank
  return { col, row }
}

/**
 * @param {HTMLElement} mountEl - square element Chessground mounts into
 * @param {{ orientation?: 'white'|'black', badgeEl?: HTMLElement }} [opts]
 */
export function createAnalysisBoard(mountEl, { orientation = 'white', badgeEl = null } = {}) {
  let orient = orientation
  let lastBadge = null // { square, classification }

  const board = Chessground(mountEl, {
    orientation: orient,
    viewOnly: true,
    coordinates: true,
    animation: { enabled: true, duration: 180 },
    highlight: { lastMove: true, check: true },
    drawable: { enabled: false, autoShapes: [] }
  })

  function paintBadge() {
    if (!badgeEl) return
    if (!lastBadge) { badgeEl.hidden = true; return }
    const cat = CATEGORIES[lastBadge.classification]
    if (!cat) { badgeEl.hidden = true; return }
    const { col, row } = squareFrac(lastBadge.square, orient)
    // place toward the top-right corner of the square
    badgeEl.style.left = `${((col + 0.82) / 8) * 100}%`
    badgeEl.style.top = `${((row + 0.18) / 8) * 100}%`
    badgeEl.style.setProperty('--cat', cat.color)
    badgeEl.textContent = cat.symbol || ''
    badgeEl.title = cat.label
    badgeEl.hidden = false
  }

  return {
    /** Render a FEN with played-move highlight, best-move arrow, and classification badge. */
    setPosition(fen, { lastMoveUci = null, bestUci = null, showBest = true, classification = null } = {}) {
      const lm = uciToSquares(lastMoveUci)
      board.set({
        fen,
        lastMove: lm || undefined,
        turnColor: fen.split(' ')[1] === 'w' ? 'white' : 'black',
        check: false
      })
      const shapes = []
      if (showBest && bestUci) {
        const s = uciToSquares(bestUci)
        if (s) shapes.push({ orig: s[0], dest: s[1], brush: 'green' })
      }
      board.setAutoShapes(shapes)

      lastBadge = lm && classification ? { square: lm[1], classification } : null
      paintBadge()
    },
    flip() {
      orient = orient === 'white' ? 'black' : 'white'
      board.set({ orientation: orient })
      paintBadge()
      return orient
    },
    orientation() {
      return orient
    },
    destroy() {
      try { board.destroy() } catch { /* ignore */ }
    }
  }
}
