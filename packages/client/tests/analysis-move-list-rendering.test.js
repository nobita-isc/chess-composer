// @vitest-environment jsdom
import { describe, expect, it } from 'vitest'
import { renderMoveList } from '../src/analysis/analysis-movelist.js'
import { CATEGORIES } from '../src/analysis/move-classifier.js'

const move = (ply, san, classification) => ({ ply, san, classification, color: ply % 2 ? 'w' : 'b' })
const render = (moves, opts) => {
  const list = renderMoveList(moves, opts)
  document.body.replaceChildren(list.el)
  return list
}

describe('move list', () => {
  it('marks book moves by text only, with a single key', () => {
    const { el } = render([move(1, 'e4', 'book'), move(2, 'e5', 'book'), move(3, 'Nf3', 'book')])
    expect(el.querySelectorAll('.ct-rate')).toHaveLength(0)
    expect(el.querySelectorAll('.ct-move--book')).toHaveLength(3)
    expect(el.querySelector('[data-ply="1"]').getAttribute('aria-label')).toBe('e4, book move')
    expect(el.textContent.match(/Brown: book move/g)).toHaveLength(1)
  })

  it('leaves the key out when no move is from the book', () => {
    expect(render([move(17, 'Qh5', 'best')]).el.textContent).not.toContain('Brown')
  })

  it('puts the rating right after the move', () => {
    const { el } = render([move(11, 'Nxf7', 'brilliant')])
    const btn = el.querySelector('[data-ply="11"]')
    expect(btn.firstChild.textContent).toBe('Nxf7')
    expect(btn.firstChild.nextSibling.getAttribute('aria-label')).toBe('Brilliant')
  })

  it('marks the current move and reports clicks', () => {
    const picked = []
    const list = render([move(1, 'e4', 'book'), move(2, 'e5', 'book')], { onSelect: (p) => picked.push(p) })
    list.setCurrent({ ply: 2 })
    expect([...list.el.querySelectorAll('[aria-current]')].map((b) => b.dataset.ply)).toEqual(['2'])
    list.el.querySelector('[data-ply="1"]').click()
    expect(picked).toEqual([1])
  })

  it('keeps the chosen move in view instead of going back to the top', () => {
    const list = render(Array.from({ length: 80 }, (_, i) => move(i + 1, 'Nf3', 'good')))
    const scroller = list.el.querySelector('.ct-moves')
    // As in the app: the list is a positioned element 500px down the page, rows are 36px, 432px are visible.
    const size = (el, name, value) => Object.defineProperty(el, name, { configurable: true, value })
    size(scroller, 'offsetTop', 500)
    size(scroller, 'clientHeight', 432)
    list.el.querySelectorAll('.ct-move').forEach((b, i) => { size(b, 'offsetTop', Math.floor(i / 2) * 36); size(b, 'offsetHeight', 36) })
    scroller.scrollTop = 600
    list.setCurrent({ ply: 41 }) // at 720px: visible already
    expect(scroller.scrollTop).toBe(600)
    list.setCurrent({ ply: 80 })
    expect(scroller.scrollTop).toBe(39 * 36 + 36 - 432)
    list.setCurrent({ ply: 0 })
    expect(scroller.scrollTop).toBe(0)
  })

  it('starts with an empty White place when Black moves first', () => {
    const black = { ...move(1, 'Kd7', 'good'), color: 'b', fenBefore: '8/4k3/8/8/8/8/4K3/8 b - - 0 30' }
    const white = { ...move(2, 'Kd3', 'good'), color: 'w', fenBefore: '8/3k4/8/8/8/8/4K3/8 w - - 1 31' }
    const rows = [...render([black, white]).el.querySelectorAll('.ct-move-row')].map((r) => [...r.children].map((c) => c.firstChild?.textContent ?? ''))
    expect(rows).toEqual([['30.', '', 'Kd7'], ['31.', 'Kd3', '']])
  })

  it('shows lines under the move they replace, and reports clicks in them', () => {
    const calls = []
    const list = render([1, 2, 3, 4].map((ply) => move(ply, `m${ply}`, 'good')), { onSelectLine: (...a) => calls.push(a), onRemoveLine: (id) => calls.push(id) })
    const lines = [{ id: 1, basePly: 0, moves: [move(1, 'd4'), move(2, 'd5')] }, { id: 2, basePly: 4, moves: [move(5, 'c4')] }]
    list.setLines(lines)
    expect([...list.el.querySelector('.ct-moves').children].map((c) => c.className)).toEqual(['ct-move-row', 'ct-line', 'ct-move-row', 'ct-line'])
    list.setCurrent({ ply: 0, line: lines[0], index: 2 })
    expect(list.el.querySelector('[aria-current]').textContent).toBe('d5')
    list.el.querySelector('[data-line="1"][data-index="2"]').click()
    list.el.querySelector('[data-remove-line="2"]').click()
    expect(calls).toEqual([[1, 2], 2])
  })

  it('shows moves as text, never as markup', () => {
    expect(render([move(1, '<img src=x>', 'good')]).el.querySelector('img')).toBeNull()
  })

  it('gives every rating its own symbol and color', () => {
    const all = Object.values(CATEGORIES)
    expect(new Set(all.map((c) => c.symbol)).size).toBe(all.length)
    expect(new Set(all.map((c) => c.color)).size).toBe(all.length)
  })
})
