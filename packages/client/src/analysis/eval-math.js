/**
 * eval-math.js
 * Pure conversions between engine evaluations and win% / accuracy.
 * Formulas published by Lichess (https://lichess.org/page/accuracy).
 * No DOM, no chess.js — trivially unit-testable.
 */

// Large centipawn magnitude used to represent forced mate (win% saturates near 0/100).
const MATE_CP = 10000

/**
 * Convert a "score mate N" value to an equivalent centipawn score.
 * Closer mates map to slightly larger magnitudes (keeps ordering sane).
 * @param {number} mate - mate in N (positive = side-to-move mates, negative = gets mated)
 * @returns {number}
 */
export function mateToCp(mate) {
  const sign = mate > 0 ? 1 : -1 // "mate 0": the side to move is already checkmated
  return sign * (MATE_CP - Math.min(Math.abs(mate), 50) * 10)
}

/**
 * Resolve an engine line ({ cp, mate }) to a single centipawn number.
 * @param {{ cp: (number|null), mate: (number|null) }} line
 * @returns {number}
 */
export function lineToCp(line) {
  if (!line) return 0
  if (line.mate !== null && line.mate !== undefined) return mateToCp(line.mate)
  return line.cp || 0
}

/**
 * Win probability (%) for the side to move, given a centipawn eval from its perspective.
 * Win% = 50 + 50 * (2 / (1 + exp(-0.00368208 * cp)) - 1)
 * @param {number} cp
 * @returns {number} 0..100
 */
export function cpToWinPercent(cp) {
  const c = Math.max(-MATE_CP, Math.min(MATE_CP, cp))
  const win = 50 + 50 * (2 / (1 + Math.exp(-0.00368208 * c)) - 1)
  return clamp(win, 0, 100)
}

/**
 * Per-move accuracy (%) from the win% a player had before vs after their move.
 * Accuracy% = 103.1668 * exp(-0.04354 * Δ) - 3.1669, where Δ = winBefore - winAfter (clamped ≥0).
 * @param {number} winBefore - win% (mover's perspective) before the move
 * @param {number} winAfter - win% (mover's perspective) after the move
 * @returns {number} 0..100
 */
export function accuracyFromWinDelta(winBefore, winAfter) {
  const delta = Math.max(0, winBefore - winAfter)
  const acc = 103.1668 * Math.exp(-0.04354 * delta) - 3.1669
  return clamp(acc, 0, 100)
}

/** Reverse of cpToWinPercent, for analyses that kept only the win chance. */
export function winPercentToCp(win) {
  return -Math.log(100 / clamp(win, 0.1, 99.9) - 1) / 0.00368208
}

/** Clamp helper. */
export function clamp(value, lo, hi) {
  return Math.max(lo, Math.min(hi, value))
}
