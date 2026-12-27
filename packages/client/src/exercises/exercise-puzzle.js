/**
 * exercise-puzzle.js
 * One stored exercise puzzle in the form the screens use. The first stored move is the
 * opponent's; the student answers from the position after it.
 */

import { Chess } from 'chess.js'
import { formatThemeName, THEME_CATEGORIES } from '../puzzles/puzzleGeneration.js'
import { parseUciMove, uciMovesToSan } from '../shared/chess-puzzle-utils.js'

// Build set of all categorized tactical themes (checkmates, tactics, endgames, etc.)
const TACTICAL_THEMES = new Set(Object.values(THEME_CATEGORIES).flat())

/** Convert raw exercise puzzle to display format */
export function convertExercisePuzzle(puzzle, index) {
  const uciMoves = (puzzle.moves || '').split(' ').filter(Boolean)
  const sanMoves = uciMovesToSan(puzzle.fen, uciMoves)

  // Determine whose turn from FEN (active color field)
  const fenTurn = puzzle.fen.split(' ')[1] === 'w' ? 'w' : 'b'
  const hasOpponentMove = sanMoves.length > 1
  const sideToFind = hasOpponentMove
    ? (fenTurn === 'w' ? 'Black' : 'White')
    : (fenTurn === 'w' ? 'White' : 'Black')

  const allThemes = typeof puzzle.themes === 'string'
    ? puzzle.themes.split(',').map(t => t.trim()).filter(Boolean)
    : (puzzle.themes || [])

  // Show categorized tactical themes, removing redundant parent themes
  // e.g., if "knightendgame" is present, "endgame" is redundant
  const tacticalThemes = allThemes.filter(t => TACTICAL_THEMES.has(t.toLowerCase()))
  const dedupedThemes = tacticalThemes.filter(t => {
    const lower = t.toLowerCase()
    // Remove generic "endgame" if a specific endgame type exists
    if (lower === 'endgame') return !tacticalThemes.some(o => o.toLowerCase().endsWith('endgame') && o.toLowerCase() !== 'endgame')
    // Remove length descriptors (short/long/verylong) — not useful as badges
    if (['short', 'long', 'verylong'].includes(lower)) return false
    return true
  })
  const themeNames = dedupedThemes.length > 0
    ? dedupedThemes.map(t => formatThemeName(t))
    : [formatThemeName(allThemes[0] || null)]

  const movesCount = hasOpponentMove
    ? Math.ceil((sanMoves.length - 1) / 2)
    : Math.ceil(sanMoves.length / 2)

  return {
    id: puzzle.id || `ex_${index}`,
    fen: puzzle.fen,
    uciMoves,
    sanMoves,
    rating: puzzle.rating || 0,
    themeNames: themeNames.filter((name) => name && name !== 'Unknown'),
    mateIn: Number(allThemes.map((t) => /^mateIn(\d+)$/i.exec(t)?.[1]).find(Boolean)) || null,
    sideToFind,
    movesCount,
    hasOpponentMove
  }
}

/** @returns {{ fen: string, lastMove: string[] }} what the student sees first */
export function firstPosition(puzzle) {
  const move = puzzle.hasOpponentMove && parseUciMove(puzzle.uciMoves[0])
  if (!move) return { fen: puzzle.fen, lastMove: [] }
  try {
    const chess = new Chess(puzzle.fen)
    chess.move(move)
    return { fen: chess.fen(), lastMove: [move.from, move.to] }
  } catch {
    return { fen: puzzle.fen, lastMove: [] }
  }
}
