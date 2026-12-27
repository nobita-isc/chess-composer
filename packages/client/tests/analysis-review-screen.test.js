// @vitest-environment jsdom
/** The review while the engine is slow, fails, or answers after the user went on. Only the board library is replaced. */
import { afterEach, beforeEach, expect, it, vi } from 'vitest'

const ground = vi.hoisted(() => ({ config: null, fen: null }))
vi.mock('chessground', () => ({
  Chessground: (_el, config) => {
    ground.config = config
    return { set: (c) => { if (c.fen) ground.fen = c.fen }, setAutoShapes() {}, destroy() {}, state: { dom: { bounds: { clear() {} } } } }
  }
}))
const { parsePgn } = await import('../src/analysis/game-analyzer.js')
const { renderReview } = await import('../src/analysis/analysis-review.js')

const flush = () => new Promise((resolve) => setTimeout(resolve, 0))
const $ = (selector) => document.querySelector(selector)
const drop = async (from, to) => { ground.config.movable.events.after(from, to); await flush() }
const RESULT = { bestMove: 'h2h3', lines: [{ cp: 20, mate: null, pv: ['h2h3'], bestMove: 'h2h3' }] }
let asked, evaluator, cleanup

function open(pgn, change = (m) => m) {
  const { positions, moves } = parsePgn(pgn)
  asked = []
  evaluator = { evaluate: vi.fn((fen) => new Promise((resolve, reject) => asked.push({ fen, resolve, reject }))), close: vi.fn() }
  const records = moves.map((m, i) => change({ ...m, ply: i + 1, fenBefore: positions[i], fenAfter: positions[i + 1], winBefore: 50, winAfter: 50, winWhiteAfter: 50, classification: 'good', bestSan: null, bestUci: null }))
  document.body.innerHTML = '<div id="root"></div>'
  cleanup = renderReview($('#root'), { analysis: { moves: records, startWinWhite: 50 }, game: {}, evaluator, onBack() {}, onReanalyze() {} })
}
const answer = async (result = RESULT) => { asked.splice(0).forEach((a) => a.resolve(result)); await flush() }

beforeEach(() => open('1. e4 e5 2. Nf3 Nc6 *'))
afterEach(() => cleanup())

it('rates a move of a line when the answer arrives, never as a book move', async () => {
  await drop('d2', 'd4')
  expect($('.ct-verdict').textContent).toContain('Đang phân tích')
  expect($('.ct-eval').getAttribute('aria-label')).toBe('Evaluating the position')
  await answer()
  expect($('.ct-line .ct-rate').getAttribute('aria-label')).not.toBe('Book')
  expect($('.ct-eval').getAttribute('aria-label')).toContain('ahead by 0.2')
})

it('says when a move could not be rated, and tries again on the next visit', async () => {
  await drop('d2', 'd4')
  asked.splice(0).forEach((a) => a.reject(new Error('no engine')))
  await flush()
  expect($('.ct-verdict').textContent).toContain('Không phân tích được')
  expect($('.ct-eval').getAttribute('aria-label')).toBe('No evaluation')
  $('.ct-line-move').click()
  await answer()
  expect($('.ct-line .ct-rate')).not.toBeNull()
})

it('leaves the list where the user scrolled it when an answer arrives', async () => {
  await drop('d2', 'd4')
  $('[data-nav="first"]').click()
  $('.ct-moves').scrollTop = 300
  await answer()
  expect($('.ct-line .ct-rate')).not.toBeNull()
  expect($('.ct-moves').scrollTop).toBe(300)
})

it('keeps the keyboard focus when a line is drawn again or removed', async () => {
  await drop('d2', 'd4')
  $('[data-remove-line]').focus()
  await answer()
  expect(document.activeElement.dataset.removeLine).toBe('1')
  document.activeElement.click()
  expect($('.ct-line')).toBeNull()
  expect(document.activeElement.classList.contains('ct-move')).toBe(true)
})

it('asks for the reply to the last move of a saved game when that move made things worse', async () => {
  cleanup()
  open('1. e4 e5 *', (m) => (m.ply === 2 ? { ...m, winBefore: 50, winAfter: 20, classification: 'mistake' } : m))
  $('[data-nav="last"]').click()
  await answer({ bestMove: 'g1f3', lines: [{ cp: 150, mate: null, pv: ['g1f3', 'b8c6'], bestMove: 'g1f3' }] })
  expect($('.ct-verdict-reply').textContent).toContain('bằng Nf3')
})

it('draws nothing after it was closed', async () => {
  await drop('d2', 'd4')
  cleanup()
  $('.ct-moves').innerHTML = ''
  await answer()
  expect($('.ct-line')).toBeNull()
  expect(evaluator.close).toHaveBeenCalled()
})

it('keeps the promotion choice when an answer arrives meanwhile, and closes the question with the review', async () => {
  cleanup()
  open('[SetUp "1"]\n[FEN "8/P6k/8/8/8/8/8/K7 w - - 0 1"]\n\n1. Kb1 Kg6 *')
  await drop('a1', 'a2')
  await drop('h7', 'h6')
  await drop('a7', 'a8')
  await answer({ bestMove: 'a7a8q', lines: [{ cp: 900, mate: null, pv: ['a7a8q'], bestMove: 'a7a8q' }] })
  $('[data-piece="q"]').click()
  await flush()
  expect($('.ct-line').textContent).toContain('a8=Q')
  $('[data-nav="first"]').click()
  await drop('a7', 'a8')
  expect($('.ct-dialog')).not.toBeNull()
  cleanup()
  expect($('.ct-dialog')).toBeNull()
})
