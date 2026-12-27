/** Playing other moves than the game: where the user is, and which lines exist. */
import { describe, expect, it } from 'vitest'
import { parsePgn } from '../src/analysis/game-analyzer.js'
import { createReviewLines } from '../src/analysis/review-lines.js'

const review = (pgn = '1. e4 e5 2. Nf3 Nc6 *') => {
  const { positions, moves } = parsePgn(pgn)
  return createReviewLines(moves.map((m, i) => ({ ...m, ply: i + 1, fenBefore: positions[i], fenAfter: positions[i + 1] })), positions[0])
}
const lines = (r) => r.lines.map((l) => [l.basePly, l.moves.map((m) => m.san).join(' ')])
const at = (r) => { const { ply, line, index } = r.current(); return [ply, line?.id ?? null, index] }

describe('review lines', () => {
  it('steps on in the game when the game move is played', () => {
    const r = review()
    expect(r.play('e2e4')).toBe(true)
    expect([at(r), lines(r)]).toEqual([[1, null, 0], []])
  })

  it('starts a line with another move and goes on in it', () => {
    const r = review()
    r.go(1)
    r.play('c7c5')
    r.play('g1f3')
    expect(lines(r)).toEqual([[1, 'c5 Nf3']])
    expect(at(r)).toEqual([1, 1, 2])
    expect(r.current().move).toMatchObject({ ply: 3, color: 'w', san: 'Nf3' })
  })

  it('makes a second line when another move is played in the middle of one', () => {
    const r = review()
    for (const uci of ['d2d4', 'd7d5', 'c2c4']) r.play(uci)
    r.goLine(1, 2)
    r.play('g1f3')
    expect(lines(r)).toEqual([[0, 'd4 d5 c4'], [0, 'd4 d5 Nf3']])
    expect(at(r)).toEqual([0, 2, 3])
  })

  it('follows a line that exists instead of making it again', () => {
    const r = review()
    r.play('d2d4'); r.play('d7d5')
    r.go(0)
    r.play('d2d4'); r.play('d7d5')
    expect(lines(r)).toEqual([[0, 'd4 d5']])
    expect(at(r)).toEqual([0, 1, 2])
  })

  it('steps through a line and out of it into the game', () => {
    const r = review()
    r.go(2); r.play('f1c4'); r.play('g8f6')
    r.step(1)
    expect([at(r), r.atEnd()]).toEqual([[2, 1, 2], true])
    r.step(-1); r.step(-1)
    expect(at(r)).toEqual([2, null, 0])
    r.toEnd()
    expect(at(r)).toEqual([4, null, 0])
  })

  it('goes back to the game when the shown line is removed, and stays when another one is', () => {
    const r = review()
    r.play('d2d4'); r.go(0); r.play('c2c4')
    r.remove(1)
    expect(at(r)).toEqual([0, 2, 1])
    r.remove(2)
    expect([at(r), lines(r)]).toEqual([[0, null, 0], []])
  })

  it('refuses illegal moves, promotes, and plays on after the last game move', () => {
    const r = review('[SetUp "1"]\n[FEN "8/P6k/8/8/8/8/8/K7 w - - 0 1"]\n\n1. Kb1 Kg6 *')
    expect(r.play('a1a5')).toBe(false)
    r.go(2)
    r.play('a7a8n')
    expect(r.current().move).toMatchObject({ san: 'a8=N', uci: 'a7a8n' })
  })
})
