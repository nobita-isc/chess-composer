/**
 * analysis-board.js
 * View-only board of the review screen, with coordinates outside. Shows a position, marks the
 * played move, draws the engine's best move as a green arrow, and puts the rating on the piece
 * that moved. Book moves get no rating on the board: they are common and say little.
 */

import { Chessground } from 'chessground'
import { ratingIcon } from './rating-icon.js'
import { boardFrame, setFrameOrientation } from '../shared/position-board.js'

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

/** @param {HTMLElement} container - receives the board and its coordinates */
export function createAnalysisBoard(container, { orientation = 'white' } = {}) {
  let orient = orientation
  let lastBadge = null // { square, classification }

  container.innerHTML = boardFrame('<div class="ct-board-live"><div data-mount></div><div class="ct-board-rating" hidden></div></div>', orient === 'black')
  const mountEl = container.querySelector('[data-mount]')
  const badgeEl = container.querySelector('.ct-board-rating')

  const board = Chessground(mountEl, {
    orientation: orient,
    viewOnly: true,
    coordinates: false,
    animation: { enabled: true, duration: 180 },
    highlight: { lastMove: true, check: true },
    drawable: { enabled: false, autoShapes: [], brushes: { green: { key: 'g', color: '#15803d', opacity: 0.8, lineWidth: 12.8 } } }
  })

  function paintBadge() {
    badgeEl.hidden = !lastBadge
    if (!lastBadge) return
    const { col, row } = squareFrac(lastBadge.square, orient)
    badgeEl.style.left = `${(col + 1) * 12.5}%`
    badgeEl.style.top = `${row * 12.5}%`
    badgeEl.innerHTML = ratingIcon(lastBadge.classification, 24)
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

      lastBadge = lm && classification && classification !== 'book' ? { square: lm[1], classification } : null
      paintBadge()
    },
    flip() {
      orient = orient === 'white' ? 'black' : 'white'
      board.set({ orientation: orient })
      setFrameOrientation(container, orient === 'black')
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
