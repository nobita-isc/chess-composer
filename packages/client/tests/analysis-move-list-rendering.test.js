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
    list.setCurrent(2)
    expect([...list.el.querySelectorAll('[aria-current]')].map((b) => b.dataset.ply)).toEqual(['2'])
    list.el.querySelector('[data-ply="1"]').click()
    expect(picked).toEqual([1])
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
