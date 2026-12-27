/** What the comment says about a move that made things worse. Every sentence must follow from the line. */
import { Chess } from 'chess.js'
import { describe, expect, it } from 'vitest'
import { buildCommentaryVi } from '../src/analysis/commentary-vi.js'
import { explainWorse } from '../src/analysis/move-explanation-vi.js'

function record(fenBefore, san, replySan, extra = {}) {
  const chess = new Chess(fenBefore)
  const m = chess.move(san)
  return { ply: 21, san, color: m.color, uci: m.from + m.to, fenBefore, fenAfter: chess.fen(), winBefore: 60, winAfter: 30, classification: 'mistake', bestSan: null, replySan, ...extra }
}
const after = (...sans) => { const c = new Chess(); sans.forEach((s) => c.move(s)); return c.fen() }

describe('a move that made things worse', () => {
  it('names the reply that mates', () => {
    const w = explainWorse(record(after('e4', 'e5', 'Qh5', 'Nc6', 'Bc4'), 'Nf6', ['Qxf7#'], { winAfter: 0, bestSan: 'g6' }))
    expect(w.why).toContain('từ 60% xuống 0%')
    expect(w.reply).toBe('Đối thủ đáp lại mạnh nhất bằng Qxf7#: ăn Tốt ở f7, chiếu hết.')
    expect(w.result).toBe('Kết quả: bạn bị chiếu hết sau 1 nước.')
    expect(w.kept).toContain('60%')
  })

  it('uses the mate the engine found beyond the end of the line', () => {
    const w = explainWorse(record(after('f3', 'e5'), 'a3', ['d5', 'e3'], { evalWhite: { mate: -7 } }))
    expect(w.result).toBe('Kết quả: bạn bị chiếu hết sau 7 nước.')
  })

  it('names a fork and numbers a line that starts with Black', () => {
    const w = explainWorse(record('4k3/8/8/8/3n4/8/P7/R3K3 w Q - 0 20', 'a3', ['Nc2+', 'Kd2', 'Nxa1', 'Kc1', 'Kd7']))
    expect(w.reply).toBe('Đối thủ đáp lại mạnh nhất bằng Nc2+: tấn công cùng lúc Vua và Xe.')
    expect(w.line).toBe('Diễn biến: 20…Nc2+ 21.Kd2 Nxa1 22.Kc1 Kd7')
    expect(w.result).toBe('Kết quả: bạn mất Xe (thiệt 5 điểm quân).')
    expect(explainWorse(record('4k3/8/8/8/3n4/8/P7/R3K3 w Q - 0 20', 'a3', ['Nc2+', 'Kd2'])).result).toBe('Trong diễn biến này chưa bên nào mất quân.')
  })

  it('counts what the move itself took', () => {
    const fen = after('e4', 'e5', 'Nf3', 'Nc6', 'Bb5', 'a6')
    const before = record(after('e4', 'e5', 'Nf3', 'Nc6', 'Bb5'), 'a6', [])
    expect(explainWorse(record(fen, 'Bxc6', ['dxc6', 'O-O', 'Bd6']), before).result).toBe('Trong diễn biến này hai bên đổi quân ngang điểm.')
  })

  it('does not call a recapture a gain', () => {
    const taken = record(after('e4', 'e5', 'Nf3', 'Nc6', 'Bb5', 'a6'), 'Bxc6', [])
    const back = record(taken.fenAfter, 'bxc6', ['d4', 'd6', 'Nc3', 'Be7'])
    expect(explainWorse(back, taken).result).toBe('Trong diễn biến này hai bên đổi quân ngang điểm.')
    expect(explainWorse(back).result).toBe('') // what was taken before is unknown
  })

  it('gives no result when the line goes on taking after its last quiet point', () => {
    const fen = after('e4', 'e5', 'Nf3', 'Nc6', 'Bc4', 'Be7')
    const before = record(after('e4', 'e5', 'Nf3', 'Nc6', 'Bc4'), 'Be7', [])
    expect(explainWorse(record(fen, 'Nxe5', ['Nxe5', 'd4', 'Bd6', 'dxe5', 'Bxe5']), before).result).toBe('')
  })

  it('does not take a check in the middle of an exchange for its end', () => {
    expect(explainWorse(record(after('e4', 'd5'), 'exd5', ['Qxd5', 'Nc3', 'Qe5+']), record(after('e4'), 'd5', [])).result).toContain('ngang điểm')
    expect(explainWorse(record(after('e4', 'd5'), 'exd5', ['Qxd5', 'Bb5+']), record(after('e4'), 'd5', [])).result).toBe('')
  })

  it('names en passant', () => {
    expect(explainWorse(record('4k3/8/8/8/3p4/8/4P3/4K3 w - - 0 1', 'e4', ['dxe3', 'Ke2'])).reply).toContain('bắt Tốt qua đường')
  })

  it('does not count an exchange that the stored line leaves open', () => {
    const fen = after('e4', 'e5', 'Nf3', 'Nc6', 'Bb5', 'a6')
    expect(explainWorse(record(fen, 'O-O', ['Nf6', 'Bxc6'])).result).toBe('')
  })

  it('says it when nothing is taken, and when the game is drawn at once', () => {
    expect(explainWorse(record(after('e4', 'e5'), 'a3', ['Nf6', 'Nc3'])).result).toContain('chưa bên nào mất quân')
    const w = explainWorse(record('7k/8/6K1/8/8/8/5Q2/8 w - - 0 1', 'Qf7', undefined, { winBefore: 100, winAfter: 50 }))
    expect(w.reply).toBe('Đối thủ hết nước đi: ván cờ hòa.')
  })

  it("never says it about the engine's own choice or a move rated as strong", () => {
    const fen = after('e4', 'e5')
    expect(explainWorse(record(fen, 'a3', ['Nf6'], { bestUci: 'a2a3' }))).toBeNull()
    expect(explainWorse(record(fen, 'a3', ['Nf6'], { classification: 'brilliant' }))).toBeNull()
  })

  it('replaces the general text, also for a move called good or book', () => {
    const c = buildCommentaryVi(record(after('e4', 'e5'), 'a3', ['Nf6'], { classification: 'good' }))
    expect(c.why).toContain('xấu đi')
    expect(c.winText).toBe('')
  })
})

it('other moves keep the short comment', () => {
  const c = buildCommentaryVi(record(after('e4', 'e5'), 'Nf3', ['Nc6'], { winBefore: 55, winAfter: 52, classification: 'good' }))
  expect([c.worse, c.winText]).toEqual([null, 'Cơ hội thắng của bạn: 55% → 52%'])
})
