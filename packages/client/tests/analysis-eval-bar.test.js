// @vitest-environment jsdom
/** The bar shows White's share and who is ahead. */
import { expect, it } from 'vitest'
import { createEvalBar, describeEval } from '../src/analysis/eval-bar.js'
import { cpToWinPercent } from '../src/analysis/eval-math.js'

const short = (position) => { const { share, text, label } = describeEval(position); return [Math.round(share), text, label] }

it.each([
  [{ evalWhite: { cp: 0 } }, [50, '0.0', 'Equal position']],
  [{ evalWhite: { cp: 120 } }, [61, '1.2', 'White is ahead by 1.2']],
  [{ evalWhite: { cp: -1234 } }, [1, '12', 'Black is ahead by 12']],
  [{ evalWhite: { mate: 3 } }, [100, 'M3', 'White mates in 3']],
  [{ evalWhite: { mate: -1 } }, [0, 'M1', 'Black mates in 1']],
  [{ evalWhite: { result: '0-1' } }, [0, '0-1', 'Checkmate, Black wins']]
])('%j', (position, expected) => expect(short(position)).toEqual(expected))

it('finds the evaluation again from a saved win chance', () => {
  for (const cp of [-600, -80, 35, 250]) {
    expect(Number(describeEval({ winWhite: Math.round(cpToWinPercent(cp) * 10) / 10 }).text)).toBeCloseTo(Math.abs(cp) / 100, 0)
  }
  expect(short({ winWhite: 100 })).toEqual([100, '10+', 'White is ahead by more than 10'])
  expect(short({ winWhite: 0 })).toEqual([0, '10+', 'Black is ahead by more than 10'])
})

it('turns with the board and says who is ahead', () => {
  const bar = createEvalBar()
  bar.set({ evalWhite: { cp: -300 } })
  bar.setFlipped(true)
  expect(bar.el.hasAttribute('data-black-ahead') && bar.el.hasAttribute('data-flipped')).toBe(true)
  expect(bar.el.getAttribute('aria-label')).toBe('Black is ahead by 3.0')
})
