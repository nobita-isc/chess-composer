/**
 * analysis-board.js
 * Board of the review screen, with coordinates outside. Shows a position, marks the played move,
 * draws the engine's best move as a green arrow, and puts the rating on the piece that moved.
 * Book moves get no rating on the board: they are common and say little.
 * The side to move can play any legal move; the caller decides what it means and sets the position.
 */

import { Chess } from 'chess.js'
import { Chessground } from 'chessground'
import { choosePromotion } from './promotion-dialog.js'
import { ratingIcon } from './rating-icon.js'
import { getLegalMoves } from '../shared/chess-puzzle-utils.js'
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

/**
 * @param {HTMLElement} container - receives the board and its coordinates
 * @param {{ orientation?: string, onMove?: (uci: string) => void }} [opts]
 */
export function createAnalysisBoard(container, { orientation = 'white', onMove } = {}) {
  let orient = orientation
  let lastBadge = null // { square, classification }
  let shown = null // arguments of the last setPosition
  let question = null // open promotion dialog
  let destroyed = false

  container.innerHTML = boardFrame('<div class="ct-board-live"><div data-mount></div><div class="ct-board-rating" hidden></div></div>', orient === 'black')
  const mountEl = container.querySelector('[data-mount]')
  const badgeEl = container.querySelector('.ct-board-rating')

  const board = Chessground(mountEl, {
    orientation: orient,
    movable: { free: false, color: undefined, dests: new Map(), events: { after: moved } },
    premovable: { enabled: false },
    coordinates: false,
    animation: { enabled: true, duration: 180 },
    highlight: { lastMove: true, check: true },
    drawable: { enabled: false, autoShapes: [], brushes: { green: { key: 'g', color: '#15803d', opacity: 0.8, lineWidth: 12.8 } } }
  })

  async function moved(from, to) {
    const [fen] = shown
    const piece = new Chess(fen).get(from)
    let promotion = ''
    if (piece?.type === 'p' && /[18]$/.test(to)) {
      question = choosePromotion()
      promotion = await question.choice
      question = null
      if (destroyed || shown[0] !== fen) return // another position is on the board now
      if (!promotion) { api.setPosition(...shown); return }
    }
    onMove?.(from + to + promotion)
  }

  function paintBadge() {
    badgeEl.hidden = !lastBadge
    if (!lastBadge) return
    const { col, row } = squareFrac(lastBadge.square, orient)
    badgeEl.style.left = `${(col + 1) * 12.5}%`
    badgeEl.style.top = `${row * 12.5}%`
    badgeEl.innerHTML = ratingIcon(lastBadge.classification, 24)
  }

  const api = {
    /** Render a FEN with played-move highlight, best-move arrow, and classification badge. */
    setPosition(fen, { lastMoveUci = null, bestUci = null, showBest = true, classification = null } = {}) {
      shown = [fen, { lastMoveUci, bestUci, showBest, classification }]
      const lm = uciToSquares(lastMoveUci)
      const turn = fen.split(' ')[1] === 'w' ? 'white' : 'black'
      board.set({
        fen,
        lastMove: lm || undefined,
        turnColor: turn,
        check: false,
        movable: { color: turn, dests: getLegalMoves(new Chess(fen)) }
      })
      board.state.dom.bounds.clear() // the page above may have changed its height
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
      destroyed = true
      question?.close()
      try { board.destroy() } catch { /* ignore */ }
    }
  }
  return api
}
