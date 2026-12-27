/** Move numbers come from the position, so games that start with Black are numbered right too. */

/** @param {{ ply: number, color: string, fenBefore?: string }} move */
export function moveNumber(move) {
  return Number(move.fenBefore?.split(' ')[5]) || Math.ceil(move.ply / 2)
}

/** @returns {string} "4. Ng5" or "4… d5" */
export function numberedMove(move) {
  return `${moveNumber(move)}${move.color === 'w' ? '.' : '…'} ${move.san}`
}
