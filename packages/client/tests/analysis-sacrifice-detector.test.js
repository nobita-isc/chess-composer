/**
 * Tests for analysis/sacrifice-detector.js — material-giveaway heuristic.
 */

import { describe, it, expect } from 'vitest'
import { detectSacrifice } from '../src/analysis/sacrifice-detector.js'

describe('detectSacrifice', () => {
  // White rook on d1 can take the d5 pawn, but the e6 pawn recaptures: rook (5) for pawn (1).
  const SAC_FEN = '3k4/8/4p3/3p4/8/8/8/3RK3 w - - 0 1'

  it('flags a rook-for-pawn sacrifice', () => {
    expect(detectSacrifice(SAC_FEN, { from: 'd1', to: 'd5' })).toBe(true)
  })

  it('does not flag a quiet king move', () => {
    expect(detectSacrifice(SAC_FEN, { from: 'e1', to: 'e2' })).toBe(false)
  })

  it('does not flag a normal opening move', () => {
    const start = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1'
    expect(detectSacrifice(start, { from: 'e2', to: 'e4' })).toBe(false)
  })

  it('returns false on an invalid move', () => {
    const start = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1'
    expect(detectSacrifice(start, { from: 'e2', to: 'e5' })).toBe(false)
  })
})
