/**
 * sacrifice-detector.js
 * Conservative heuristic: did a move give up material (a real sacrifice)?
 * Used as one input to the "brilliant" classification — the engine-favorable check
 * lives in move-classifier.js, so false positives here are filtered downstream.
 *
 * Method: shallow static exchange — the move may itself capture something; then look at
 * the opponent's best immediate capture reply allowing one mover recapture. If the mover
 * ends down at least a minor piece (~2 points), treat it as a sacrifice.
 */

import { Chess } from 'chess.js'

const VAL = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 }

/**
 * @param {string} fenBefore - FEN of the position before the move
 * @param {{ from: string, to: string, promotion?: string }} move
 * @returns {boolean}
 */
export function detectSacrifice(fenBefore, move) {
  let chess
  try {
    chess = new Chess(fenBefore)
  } catch {
    return false
  }

  let played
  try {
    played = chess.move({ from: move.from, to: move.to, promotion: move.promotion })
  } catch {
    return false
  }
  if (!played) return false

  const gainedNow = played.captured ? VAL[played.captured] : 0

  // Opponent is now to move: find their best capturing reply net of one recapture.
  let bestOppGain = 0
  const afterFen = chess.fen()
  for (const cap of chess.moves({ verbose: true })) {
    if (!cap.captured) continue
    const capVal = VAL[cap.captured] || 0

    let probe
    try {
      probe = new Chess(afterFen)
      probe.move({ from: cap.from, to: cap.to, promotion: cap.promotion })
    } catch {
      continue
    }

    // Best mover recapture on the same square.
    let recap = 0
    for (const rc of probe.moves({ verbose: true })) {
      if (rc.to === cap.to && rc.captured) recap = Math.max(recap, VAL[rc.captured] || 0)
    }
    bestOppGain = Math.max(bestOppGain, capVal - recap)
  }

  // Mover's net material change over the immediate exchange.
  return gainedNow - bestOppGain <= -2
}
