/**
 * saved-analysis.js
 * Brings an analysis saved by an earlier version up to date, without the engine.
 * Those versions rated a checkmating move as lost, and kept no reply line and no evaluation.
 */

import { buildKeyMoments, buildSummary } from './game-analyzer.js'

const ERRORS = new Set(['inaccuracy', 'mistake', 'miss', 'blunder'])

function repairMate(move) {
  const white = move.color === 'w'
  return {
    ...move,
    winAfter: 100,
    winWhiteAfter: white ? 100 : 0,
    evalWhite: { result: white ? '1-0' : '0-1' },
    swing: Math.round((100 - move.winBefore) * 10) / 10,
    accuracyPct: 100,
    classification: ERRORS.has(move.classification) ? 'best' : move.classification
  }
}

/** @returns {{ analysis: object, repaired: boolean }} repaired: ratings changed, so they are worth saving again */
export function updateSavedAnalysis(saved) {
  const isWrongMate = (m) => String(m.san).endsWith('#') && m.winAfter !== 100
  const repaired = (saved.moves || []).some(isWrongMate)
  const moves = (saved.moves || []).map((m) => (isWrongMate(m) ? repairMate(m) : m))
    // The best line of the next position is the opponent's best answer to this move.
    .map((m, i, all) => (m.replySan ? m : { ...m, replySan: all[i + 1]?.bestLineSan, replyUci: all[i + 1]?.bestUci }))
  const analysis = { ...saved, moves }
  const first = moves[0]
  if (first && !saved.startEvalWhite) analysis.startWinWhite = first.color === 'w' ? first.winBefore : 100 - first.winBefore
  if (repaired) Object.assign(analysis, buildSummary(moves), { keyMoments: buildKeyMoments(moves) })
  return { analysis, repaired }
}
