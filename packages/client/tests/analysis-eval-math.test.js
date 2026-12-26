/**
 * Tests for analysis/eval-math.js — win% + accuracy conversions (Lichess formulas).
 */

import { describe, it, expect } from 'vitest'
import { cpToWinPercent, accuracyFromWinDelta, lineToCp, mateToCp } from '../src/analysis/eval-math.js'

describe('cpToWinPercent', () => {
  it('0 cp = 50%', () => expect(cpToWinPercent(0)).toBeCloseTo(50, 5))

  it('positive favors mover, symmetric around 50', () => {
    expect(cpToWinPercent(300)).toBeGreaterThan(50)
    expect(cpToWinPercent(300) + cpToWinPercent(-300)).toBeCloseTo(100, 3)
  })

  it('clamps to 0..100 for extreme inputs', () => {
    expect(cpToWinPercent(1e6)).toBeLessThanOrEqual(100)
    expect(cpToWinPercent(-1e6)).toBeGreaterThanOrEqual(0)
  })
})

describe('accuracyFromWinDelta', () => {
  it('no win% lost = 100', () => expect(accuracyFromWinDelta(60, 60)).toBeCloseTo(100, 1))

  it('monotonically decreasing with bigger loss', () => {
    expect(accuracyFromWinDelta(80, 30)).toBeLessThan(accuracyFromWinDelta(80, 70))
  })

  it('clamped at 0 for a total collapse', () => {
    expect(accuracyFromWinDelta(100, 0)).toBeGreaterThanOrEqual(0)
  })
})

describe('mate handling', () => {
  it('mate-in-N maps to a near-certain win%', () => {
    expect(cpToWinPercent(lineToCp({ cp: null, mate: 1 }))).toBeGreaterThan(99)
    expect(cpToWinPercent(lineToCp({ cp: null, mate: -1 }))).toBeLessThan(1)
  })

  it('closer mate has larger magnitude', () => {
    expect(mateToCp(1)).toBeGreaterThan(mateToCp(5))
  })
})
