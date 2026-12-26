/**
 * game-analysis-engine.spec.js
 * E2E for the Game Analysis engine path that previously failed with
 * "Stockfish failed to load: handshake timeout".
 *
 * Loads the REAL StockfishEngine wrapper in a browser (via the Vite dev module graph),
 * completes the UCI handshake, and runs a real search — asserting a best move + eval come back.
 * This is the exact code path the "Analyze" button triggers.
 */

import { test, expect } from '@playwright/test'

test.describe('Game Analysis — Stockfish engine', () => {
  test('engine wrapper loads, handshakes, and analyzes a position', async ({ page }) => {
    const errors = []
    page.on('pageerror', (e) => errors.push(String(e)))

    await page.goto('/') // any same-origin document on the Vite dev server

    const result = await page.evaluate(async () => {
      const { StockfishEngine } = await import('/src/analysis/stockfish-engine.js')
      const engine = new StockfishEngine()
      await engine.init() // <- this is what was timing out before the fix
      const startFen = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1'
      const r = await engine.analyze(startFen, { depth: 8, multipv: 2 })
      engine.quit()
      return { bestMove: r.bestMove, evalCp: r.evalCp, lineCount: (r.lines || []).length, depth: r.depth }
    })

    expect(errors, errors.join('\n')).toHaveLength(0)
    // A legal UCI best move from the start position (e.g. "e2e4").
    expect(result.bestMove).toMatch(/^[a-h][1-8][a-h][1-8][qrbn]?$/)
    // Eval must be a real number (guards the evalCp field contract, not a flat 0/50%).
    expect(typeof result.evalCp).toBe('number')
    // multipv:2 should yield at least one ranked line.
    expect(result.lineCount).toBeGreaterThanOrEqual(1)
  })

  test('full analysis pipeline classifies a short game end-to-end', async ({ page }) => {
    await page.goto('/')

    const res = await page.evaluate(async () => {
      const { StockfishEngine } = await import('/src/analysis/stockfish-engine.js')
      const { analyzeGame } = await import('/src/analysis/game-analyzer.js')
      const engine = new StockfishEngine()
      await engine.init()
      // Scholar's-mate game: includes a real, engine-evident blunder by Black.
      const pgn = '[Event "t"]\n[White "A"]\n[Black "B"]\n\n1. e4 e5 2. Qh5 Nc6 3. Bc4 Nf6 4. Qxf7# 1-0'
      const out = await analyzeGame(pgn, engine, { depth: 8, multipv: 2 })
      engine.quit()
      const wins = out.moves.map((m) => m.winBefore)
      return {
        moveCount: out.moves.length,
        accuracyWhite: out.accuracyWhite,
        accuracyBlack: out.accuracyBlack,
        distinctWinValues: new Set(wins).size,
        classes: out.moves.map((m) => m.classification)
      }
    })

    expect(res.moveCount).toBe(7)
    // The win% must vary across the game (the C1 regression would flatten everything to 50%).
    expect(res.distinctWinValues).toBeGreaterThan(1)
    expect(typeof res.accuracyWhite).toBe('number')
    expect(typeof res.accuracyBlack).toBe('number')
  })
})
