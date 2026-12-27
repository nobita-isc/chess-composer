/**
 * review-lines.js
 * Where the user is in a review, and the lines they played next to the game. No DOM.
 * The game never changes. A line starts after `basePly` game moves and keeps its own moves.
 */

import { Chess } from 'chess.js'
import { parseUciMove } from '../shared/chess-puzzle-utils.js'

/** @param {Array} moves - game moves, each with uci, fenBefore and fenAfter */
export function createReviewLines(moves, startFen) {
  const lines = []
  let lastId = 0
  let ply = 0 // game moves played; inside a line: the ply it starts from
  let line = null
  let index = 0 // moves played inside the line

  const fen = () => (line ? line.moves[index - 1].fenAfter : ply ? moves[ply - 1].fenAfter : startFen)
  const go = (to) => { line = null; index = 0; ply = Math.max(0, Math.min(moves.length, to)) }
  const goLine = (id, to) => {
    const found = lines.find((l) => l.id === id)
    if (!found) return
    line = found
    ply = found.basePly
    index = Math.max(1, Math.min(found.moves.length, to))
  }
  const startsWith = (l, played) => l.basePly === ply && l.moves.length >= played.length && played.every((uci, i) => l.moves[i].uci === uci)

  return {
    lines,
    go,
    goLine,
    current: () => ({ ply, line, index, fen: fen(), move: line ? line.moves[index - 1] : moves[ply - 1] || null }),
    atEnd: () => (line ? index === line.moves.length : ply === moves.length),
    step(by) {
      if (!line) go(ply + by)
      else if (index + by < 1) go(ply)
      else goLine(line.id, index + by)
    },
    toEnd() { if (line) goLine(line.id, line.moves.length); else go(moves.length) },

    /** Play a move from the current position. @returns {boolean} false when it is not legal */
    play(uci) {
      const from = fen()
      const chess = new Chess(from)
      let made
      try { made = chess.move(parseUciMove(uci)) } catch { return false }
      const move = { uci: made.from + made.to + (made.promotion || ''), san: made.san, color: made.color, from: made.from, to: made.to, promotion: made.promotion, ply: ply + index + 1, fenBefore: from, fenAfter: chess.fen() }
      if (!line && moves[ply]?.uci === move.uci) { go(ply + 1); return true }

      const before = line ? line.moves.slice(0, index) : []
      const played = [...before.map((m) => m.uci), move.uci]
      const known = line && startsWith(line, played) ? line : lines.find((l) => startsWith(l, played))
      if (known) { goLine(known.id, played.length); return true }

      if (line && index === line.moves.length) line.moves.push(move)
      else {
        // Another move in the middle of a line: a second line with the same beginning, so nothing is lost.
        line = { id: ++lastId, basePly: ply, moves: [...before, move] }
        lines.push(line)
      }
      goLine(line.id, line.moves.length)
      return true
    },

    remove(id) {
      const at = lines.findIndex((l) => l.id === id)
      if (at < 0) return
      const [gone] = lines.splice(at, 1)
      if (line === gone) go(gone.basePly)
    }
  }
}
