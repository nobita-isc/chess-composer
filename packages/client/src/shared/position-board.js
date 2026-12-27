/**
 * position-board.js
 * Still picture of a chess position, for cards and previews. Boards people play on use Chessground.
 */

import { PIECE_IMAGES } from '../puzzles/staticBoard.js'
import { escapeHtml } from './ui-parts.js'

const DARK_SQUARES = Array.from({ length: 64 }, (_, i) => i)
  .filter((i) => ((i >> 3) + (i & 7)) % 2 === 1)
  .map((i) => `M${i & 7} ${i >> 3}h1v1h-1z`)
  .join('')

function squareStyle(square, flipped) {
  const file = square.charCodeAt(0) - 97
  const row = 8 - Number(square[1])
  return `left: ${(flipped ? 7 - file : file) * 12.5}%; top: ${(flipped ? 7 - row : row) * 12.5}%`
}

/** @returns {Array<{ square: string, piece: string }>} pieces of the FEN placement field, e.g. { square: 'e1', piece: 'wK' } */
export function readPlacement(fen) {
  const pieces = []
  String(fen || '').split(' ')[0].split('/').slice(0, 8).forEach((line, row) => {
    let file = 0
    for (const ch of line) {
      if (/[1-8]/.test(ch)) { file += Number(ch); continue }
      if (/[prnbqk]/i.test(ch) && file < 8) {
        pieces.push({ square: `${'abcdefgh'[file]}${8 - row}`, piece: `${ch === ch.toUpperCase() ? 'w' : 'b'}${ch.toUpperCase()}` })
      }
      file += 1
    }
  })
  return pieces
}

/**
 * @param {string} fen
 * @param {{ flipped?: boolean, lastMove?: string[], label?: string }} [opts] - without a label the picture is decorative
 */
export function positionBoard(fen, { flipped = false, lastMove = [], label } = {}) {
  const marks = lastMove.filter((s) => /^[a-h][1-8]$/.test(s)).map((s) => `<i style="${squareStyle(s, flipped)}"></i>`).join('')
  const pieces = readPlacement(fen).map((p) => `<img src="${PIECE_IMAGES[p.piece]}" alt="" style="${squareStyle(p.square, flipped)}">`).join('')
  const access = label ? `role="img" aria-label="${escapeHtml(label)}"` : 'aria-hidden="true"'
  return `<div class="ct-board" ${access}><svg viewBox="0 0 8 8" shape-rendering="crispEdges" aria-hidden="true"><path fill="#b58863" d="${DARK_SQUARES}"/></svg>${marks}${pieces}</div>`
}

/** Rank and file labels around any square board element. */
export function boardFrame(boardHtml, flipped = false) {
  return `<div class="ct-board-frame"><div class="ct-ranks" aria-hidden="true">${coordinateLabels('ranks', flipped)}</div>${boardHtml}<div class="ct-files" aria-hidden="true">${coordinateLabels('files', flipped)}</div></div>`
}

function coordinateLabels(kind, flipped) {
  const labels = kind === 'ranks' ? [...'87654321'] : [...'abcdefgh']
  if (flipped) labels.reverse()
  return labels.map((l) => `<span>${l}</span>`).join('')
}

export function setFrameOrientation(frameEl, flipped) {
  frameEl.querySelector('.ct-ranks').innerHTML = coordinateLabels('ranks', flipped)
  frameEl.querySelector('.ct-files').innerHTML = coordinateLabels('files', flipped)
}
