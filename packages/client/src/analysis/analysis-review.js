/**
 * analysis-review.js
 * One analyzed game, and the lines the user plays next to it. review-lines.js knows where the user
 * is; the board, bar, comment, move list and graph all follow it. Arrow keys, Home and End step
 * through the game or the line.
 */

import { createAnalysisBoard } from './analysis-board.js'
import { renderMoveList } from './analysis-movelist.js'
import { keyMomentsHtml, summaryHtml } from './analysis-summary.js'
import { START_VERDICT, verdictHtml, waitingVerdictHtml } from './analysis-verdict.js'
import { createEvalBar } from './eval-bar.js'
import { renderEvalGraph } from './eval-graph.js'
import { recordMove } from './game-analyzer.js'
import { isWorse } from './move-explanation-vi.js'
import { createReviewLines } from './review-lines.js'
import { button, pageHead } from '../shared/ui-parts.js'

const CONTROLS = [
  ['first', 'First move'], ['left', 'Previous move'], ['right', 'Next move'], ['last', 'Last move']
]

export function gameTitle(game) {
  const result = (game.result || '').replace('-', '–')
  return `${game.white || '?'} vs ${game.black || '?'}${result && result !== '*' ? `, ${result}` : ''}`
}

/**
 * @param {HTMLElement} container
 * @param {{ analysis: object, game: object, evaluator: object, onBack: ()=>void, onReanalyze: ()=>void }} opts
 *   evaluator: see position-evaluator.js; the review closes it
 * @returns {() => void} cleanup
 */
export function renderReview(container, { analysis, game, evaluator, onBack, onReanalyze }) {
  const moves = analysis.moves || []
  const startFen = moves[0]?.fenBefore || 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1'
  const place = createReviewLines(moves, startFen)

  container.innerHTML = `
    ${pageHead(gameTitle(game), 'Game analysis',
      button('All games', { icon: 'left', attrs: { 'data-action': 'back' } }) + button('Analyze again', { icon: 'refresh', attrs: { 'data-action': 'reanalyze' } }))}
    <div class="ct-review">
      <div class="ct-review-col">
        <div class="ct-review-board"><div data-board></div></div>
        <div class="ct-controls">${CONTROLS.map(([name, label]) => button('', { icon: name, size: 44, name: label, attrs: { 'data-nav': name } })).join('')}${button('Flip', { icon: 'flip', size: 44, attrs: { 'data-action': 'flip' } })}</div>
        <div class="ct-graph" data-graph></div>
      </div>
      <div class="ct-review-col" data-side>
        <div class="ct-card ct-verdict" lang="vi" aria-live="polite"></div>
        ${summaryHtml(analysis)}
        <div data-moves></div>
        ${keyMomentsHtml(analysis)}
      </div>
    </div>`

  const bar = createEvalBar()
  container.querySelector('.ct-review-board').prepend(bar.el)
  const board = createAnalysisBoard(container.querySelector('[data-board]'), { onMove: (uci) => { place.play(uci); movelist.setLines(place.lines); show() } })
  const setPly = (ply) => { place.go(ply); show() }
  const movelist = renderMoveList(moves, {
    onSelect: setPly,
    onSelectLine: (id, index) => { place.goLine(id, index); show() },
    onRemoveLine: (id) => { place.remove(id); movelist.setLines(place.lines); show() }
  })
  const graph = renderEvalGraph(analysis, { onSelect: setPly })
  container.querySelector('[data-moves]').replaceWith(movelist.el)
  container.querySelector('[data-graph]').append(graph.el)
  const verdict = container.querySelector('.ct-verdict')

  /** Ask the engine for what the shown move lacks. The answer belongs to the move, wherever the user is by then. */
  async function complete({ move, line }) {
    const lastWithoutReply = !line && move && isWorse(move) && !move.replySan
    if (move && ((line && !move.record) || lastWithoutReply) && !move.asked) {
      move.asked = true
      move.failed = false
      try {
        const [before, after] = await Promise.all([evaluator.evaluate(move.fenBefore), evaluator.evaluate(move.fenAfter)])
        const record = recordMove({ move, ply: move.ply, fenBefore: move.fenBefore, fenAfter: move.fenAfter, before, after, own: true })
        if (line) move.record = record
        else Object.assign(move, { replySan: record.replySan, replyUci: record.replyUci })
      } catch {
        move.failed = true
      }
      move.asked = false
      if (closed) return
      if (line) movelist.setLines(place.lines)
      if (place.current().move === move) paint({ scroll: false })
      else movelist.setCurrent(place.current(), { scroll: false })
    }
  }

  function paint(options) {
    const at = place.current()
    const { ply, line, index, move } = at
    const previous = line && index > 1 ? line.moves[index - 2] : moves[line ? ply - 1 : ply - 2]
    const rated = line ? move.record : move
    board.setPosition(at.fen, {
      lastMoveUci: move?.uci,
      bestUci: line ? rated?.replyUci : moves[ply]?.bestUci || move?.replyUci, // the best continuation from here
      classification: rated?.classification
    })
    if (rated) bar.set({ evalWhite: rated.evalWhite, winWhite: rated.winWhiteAfter })
    else if (!move) bar.set({ evalWhite: analysis.startEvalWhite, winWhite: analysis.startWinWhite })
    else bar.setUnknown(move.failed ? 'No evaluation' : 'Evaluating the position')
    movelist.setCurrent(at, options)
    graph.setCurrent(ply)
    verdict.innerHTML = rated ? verdictHtml(rated, previous) : move ? waitingVerdictHtml(move, move.failed) : START_VERDICT
    container.querySelectorAll('[data-nav]').forEach((btn) => {
      btn.setAttribute('aria-disabled', String(/first|left/.test(btn.dataset.nav) ? !move : place.atEnd()))
    })
  }

  function show() {
    const at = place.current()
    if (at.move?.failed) at.move.failed = false
    paint()
    complete(at)
  }

  const go = {
    first: () => setPly(0),
    left: () => { place.step(-1); show() },
    right: () => { place.step(1); show() },
    last: () => { place.toEnd(); show() }
  }
  const KEYS = { Home: 'first', ArrowLeft: 'left', ArrowRight: 'right', End: 'last' }
  const onKey = (e) => {
    if (!KEYS[e.key] || e.altKey || e.ctrlKey || e.metaKey || document.querySelector('.ct-overlay, .ct-menu')) return
    e.preventDefault()
    go[KEYS[e.key]]()
  }
  document.addEventListener('keydown', onKey)

  let closed = false
  const cleanup = () => {
    closed = true
    evaluator.close()
    document.removeEventListener('keydown', onKey)
    board.destroy()
  }

  container.querySelectorAll('[data-nav]').forEach((btn) => btn.addEventListener('click', go[btn.dataset.nav]))
  container.querySelectorAll('.ct-moment').forEach((btn) => btn.addEventListener('click', () => setPly(Number(btn.dataset.ply))))
  container.querySelector('[data-action="flip"]').addEventListener('click', () => bar.setFlipped(board.flip() === 'black'))
  container.querySelector('[data-action="back"]').addEventListener('click', () => { cleanup(); onBack() })
  container.querySelector('[data-action="reanalyze"]').addEventListener('click', () => { cleanup(); onReanalyze() })

  show()
  return cleanup
}
