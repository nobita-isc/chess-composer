/**
 * Tests for analysis/move-classifier.js — one crafted case per category.
 */

import { describe, it, expect } from 'vitest'
import { classify, CATEGORIES } from '../src/analysis/move-classifier.js'

describe('classify', () => {
  const cases = [
    ['best', { winBefore: 55, winAfter: 55, playedIsBest: true, ply: 20 }],
    ['excellent', { winBefore: 55, winAfter: 54, ply: 20 }],
    ['good', { winBefore: 55, winAfter: 50, ply: 20 }],
    ['inaccuracy', { winBefore: 55, winAfter: 45, ply: 20 }],
    ['mistake', { winBefore: 60, winAfter: 40, ply: 20 }],
    ['blunder', { winBefore: 70, winAfter: 20, ply: 20 }],
    ['miss', { winBefore: 80, winAfter: 55, ply: 20 }],
    ['book', { winBefore: 51, winAfter: 50.5, playedIsBest: true, ply: 4 }],
    ['brilliant', { winBefore: 60, winAfter: 62, sacrifice: true, ply: 20 }],
    ['great', { winBefore: 50, winAfter: 55, secondBestWin: 25, playedIsBest: true, ply: 20 }]
  ]

  for (const [expected, input] of cases) {
    it(`classifies ${expected}`, () => expect(classify(input)).toBe(expected))
  }

  it('a serious drop into a lost game is a blunder, not a miss', () => {
    expect(classify({ winBefore: 40, winAfter: 5, ply: 20 })).toBe('blunder')
  })

  it('the engine #1 move in the opening is Book, never a mistake', () => {
    // Even with an artifact win% gap, a played-best opening move must not be flagged.
    expect(classify({ winBefore: 55, winAfter: 40, playedIsBest: true, ply: 6 })).toBe('book')
  })

  it('a normal (non-best) opening move is Book, not a mistake/inaccuracy', () => {
    expect(classify({ winBefore: 52, winAfter: 47, ply: 5 })).toBe('book')
    // even a moderate win% dip in the opening stays Book (shallow-depth noise)
    expect(classify({ winBefore: 55, winAfter: 43, ply: 8 })).toBe('book')
  })

  it('a serious opening blunder (hung piece) is still flagged', () => {
    expect(classify({ winBefore: 60, winAfter: 25, ply: 8 })).toBe('blunder')
  })

  it('every category has display metadata', () => {
    for (const [, input] of cases) {
      expect(CATEGORIES[classify(input)]).toBeTruthy()
    }
  })
})
