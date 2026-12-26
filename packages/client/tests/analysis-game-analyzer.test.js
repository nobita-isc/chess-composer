/**
 * Tests for analysis/game-analyzer.js using a stub engine.
 * Guards the engine↔analyzer integration (the evalCp/lineToCp field contract): a regression
 * there silently flattens every win% to 50% and hides all blunders.
 */

import { describe, it, expect } from 'vitest'
import { analyzeGame } from '../src/analysis/game-analyzer.js'

/**
 * Stub engine returning preset side-to-move centipawn evals, one per analyze() call.
 * bestMove is 'd2d4' (deliberately NOT the played move) so the played move counts as non-best —
 * otherwise the "engine #1 move is never an error" rule would suppress the blunder.
 */
function stubEngine(cps) {
  let i = 0
  return {
    async analyze() {
      const cp = cps[i++]
      return {
        bestMove: 'd2d4',
        evalCp: cp,
        mate: null,
        pv: ['d2d4'],
        lines: [{ rank: 1, cp, mate: null, pv: ['d2d4'], bestMove: 'd2d4' }],
        depth: 10
      }
    }
  }
}

describe('analyzeGame', () => {
  it('detects a blunder from an eval swing (guards the evalCp field contract)', async () => {
    // p0: White +5 (winning); p1: Black +5 (White tanked their advantage)
    const res = await analyzeGame('1. e4 *', stubEngine([500, 500]), { depth: 10 })
    expect(res.moves).toHaveLength(1)
    const m = res.moves[0]
    expect(m.winBefore).toBeGreaterThan(80)
    expect(m.winAfter).toBeLessThan(20)
    expect(m.classification).toBe('blunder')
    expect(res.accuracyWhite).toBeLessThan(50)
  })

  it('produces non-constant win% across a game (not flat 50%)', async () => {
    const res = await analyzeGame('1. e4 e5 2. Nf3 Nc6 *', stubEngine([20, -60, 140, -10, 300]), { depth: 10 })
    const wins = res.moves.map((m) => m.winBefore)
    expect(new Set(wins).size).toBeGreaterThan(1)
  })

  it('reports progress for every position and counts moves', async () => {
    const seen = []
    const res = await analyzeGame('1. e4 e5 *', stubEngine([10, 10, 10]), {
      depth: 8,
      onProgress: (d, t) => seen.push([d, t])
    })
    expect(res.moves).toHaveLength(2)
    expect(seen.at(-1)).toEqual([3, 3])
  })

  it('cancels when the signal is aborted', async () => {
    const signal = { aborted: true }
    await expect(analyzeGame('1. e4 e5 *', stubEngine([10, 10, 10]), { signal })).rejects.toThrow(/cancel/i)
  })
})
