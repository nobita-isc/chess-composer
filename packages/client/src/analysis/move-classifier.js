/**
 * move-classifier.js
 * Pure move classification (chess.com-style) from win% deltas + a few structural hints.
 * No DOM, no engine — unit-testable in isolation.
 *
 * All win% inputs are from the MOVER's perspective (0..100).
 */

/** Display metadata per category — shared by the move list, summary, and eval graph (DRY). */
export const CATEGORIES = {
  brilliant: { label: 'Brilliant', symbol: '!!', color: '#1aac8b', good: true },
  great: { label: 'Great', symbol: '!', color: '#5b8baf', good: true },
  best: { label: 'Best', symbol: '★', color: '#7ea84b', good: true },
  excellent: { label: 'Excellent', symbol: '✓', color: '#7ea84b', good: true },
  good: { label: 'Good', symbol: '·', color: '#9aa86b', good: true },
  book: { label: 'Book', symbol: '◳', color: '#a88a6b', good: true },
  inaccuracy: { label: 'Inaccuracy', symbol: '?!', color: '#e6a23c', good: false },
  mistake: { label: 'Mistake', symbol: '?', color: '#e08030', good: false },
  miss: { label: 'Miss', symbol: '×', color: '#d9603b', good: false },
  blunder: { label: 'Blunder', symbol: '??', color: '#c4382f', good: false }
}

/**
 * A serious error that squandered a clearly better/winning position down to ~equality
 * (rather than walking into a lost game — that stays a blunder).
 */
function isMissedWin(winBefore, winAfter) {
  return winBefore >= 65 && winAfter >= 40 && winAfter <= 60
}

/**
 * @param {object} input
 * @param {number} input.winBefore   win% (mover) at the position before the move, best play
 * @param {number} input.winAfter    win% (mover) after the move was played
 * @param {boolean} [input.playedIsBest]   move equals the engine's #1 move
 * @param {number|null} [input.secondBestWin]  win% (mover) of the engine's #2 line, if known
 * @param {boolean} [input.sacrifice] move gives up material (see sacrifice-detector)
 * @param {number} [input.ply]        1-based ply index (for book heuristic)
 * @returns {keyof CATEGORIES}
 */
export function classify({
  winBefore,
  winAfter,
  playedIsBest = false,
  secondBestWin = null,
  sacrifice = false,
  ply = 0
}) {
  const loss = Math.max(0, winBefore - winAfter)
  const inOpening = ply > 0 && ply <= 16

  // 1. Brilliant — a sound sacrifice that stays favorable and wasn't already crushing.
  if (sacrifice && loss < 10 && winAfter >= 50 && winBefore <= 97) return 'brilliant'

  // 2. Great — the near-only good move at a genuinely contested moment (often the best move,
  //    so this is checked before the playedIsBest short-circuit below).
  if (
    loss < 4 &&
    secondBestWin !== null &&
    winBefore >= 15 &&
    winBefore <= 85 &&
    winAfter - secondBestWin >= 25
  ) {
    return 'great'
  }

  // 3. The engine's own #1 move can't be an error. This guards against shallow-depth eval
  //    artifacts (winBefore vs winAfter are searched one ply apart) wrongly flagging good moves.
  if (playedIsBest) return inOpening ? 'book' : 'best'

  // 4. Opening: treat normal development as Book. Shallow-depth evals are noisy in the opening,
  //    so only a genuinely serious drop (≈ losing a piece) is flagged — never small inaccuracies.
  if (inOpening) {
    if (loss >= 25) return isMissedWin(winBefore, winAfter) ? 'miss' : 'blunder'
    return 'book'
  }

  // 5. Middlegame / endgame — thresholds tuned so a move must SERIOUSLY drop the win chance.
  //    A "miss" is a squandered winning/better position (see isMissedWin).
  if (loss >= 30) return isMissedWin(winBefore, winAfter) ? 'miss' : 'blunder'
  if (loss >= 16) return isMissedWin(winBefore, winAfter) ? 'miss' : 'mistake'
  if (loss >= 8) return 'inaccuracy'

  // 6. Good zone.
  if (loss < 3.5) return 'excellent'
  return 'good'
}
