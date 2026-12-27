/** Analyses saved by earlier versions, and results the engine gives for finished games. */
import { describe, expect, it } from 'vitest'
import { analyzeGame } from '../src/analysis/game-analyzer.js'
import { updateSavedAnalysis } from '../src/analysis/saved-analysis.js'

const line = (cp, mate, pv) => ({ bestMove: pv[0] || '(none)', evalCp: cp, mate, pv, lines: [{ rank: 1, cp, mate, pv, bestMove: pv[0] || '(none)' }] })
const engine = (...results) => ({ analyze: async () => results.shift() })
const FOOLS_MATE = '1. f3 e5 2. g4 Qh4# 0-1'
const analyze = () => analyzeGame(FOOLS_MATE, engine(line(20, null, ['e2e4']), line(80, null, ['e7e5']), line(-90, null, ['e2e4']), line(null, 1, ['d8h4']), line(null, 0, [])))

describe('checkmate', () => {
  it('is a win for the side that gives it', async () => {
    const { moves, accuracyBlack } = await analyze()
    expect(moves.at(-1)).toMatchObject({ winAfter: 100, winWhiteAfter: 0, accuracyPct: 100, evalWhite: { result: '0-1' }, replyUci: null, replySan: [] })
    expect(accuracyBlack).toBeGreaterThan(90)
    expect(moves[2]).toMatchObject({ evalWhite: { mate: -1 }, replyUci: 'd8h4', replySan: ['Qh4#'] })
  })

  it('is repaired in a saved analysis, with the numbers that depend on it', async () => {
    const now = await analyze()
    const old = structuredClone(now)
    for (const m of old.moves) { delete m.evalWhite; delete m.replySan; delete m.replyUci }
    delete old.startEvalWhite
    Object.assign(old.moves.at(-1), { winAfter: 0, winWhiteAfter: 100, accuracyPct: 0, swing: 100, classification: 'blunder' })
    old.accuracyBlack = 40

    const { analysis, repaired } = updateSavedAnalysis(old)
    expect(repaired).toBe(true)
    expect(analysis.moves.at(-1)).toMatchObject({ winAfter: 100, winWhiteAfter: 0, classification: 'best', evalWhite: { result: '0-1' } })
    expect([analysis.accuracyBlack, analysis.counts.black.blunder]).toEqual([now.accuracyBlack, undefined])
    expect(analysis.moves[2].replySan[0]).toBe('Qh4#')
    expect(updateSavedAnalysis(analysis).repaired).toBe(false)
  })
})

it("gives White's chance at the start when Black moves first", async () => {
  const pgn = '[SetUp "1"]\n[FEN "q3k3/8/8/8/8/8/8/4K3 b - - 0 1"]\n\n1... Kd7 *'
  const result = await analyzeGame(pgn, engine(line(900, null, ['a8a1']), line(-900, null, ['e1d2'])))
  expect(result.startWinWhite).toBeLessThan(5)
  expect(result.startEvalWhite).toEqual({ cp: -900 })
  const { startEvalWhite, ...old } = { ...result, startWinWhite: 96.5 }
  expect(updateSavedAnalysis(old).analysis.startWinWhite).toBeLessThan(5)
})
