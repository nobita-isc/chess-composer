/**
 * analysis-review.js
 * One analyzed game. currentPly is the single source of truth; the board, verdict, move list and
 * graph all follow it. Arrow keys, Home and End step through the game.
 */

import { createAnalysisBoard } from './analysis-board.js'
import { renderMoveList } from './analysis-movelist.js'
import { keyMomentsHtml, summaryHtml } from './analysis-summary.js'
import { buildCommentaryVi } from './commentary-vi.js'
import { renderEvalGraph } from './eval-graph.js'
import { CATEGORIES } from './move-classifier.js'
import { ratingIcon } from './rating-icon.js'
import { button, escapeHtml, pageHead } from '../shared/ui-parts.js'

const START_VERDICT = `<div class="ct-verdict-title">Vị trí ban đầu</div><div class="ct-verdict-why">Bấm nút mũi tên phải để xem phân tích từng nước đi.</div>`

const CONTROLS = [
  ['first', 'First move'], ['left', 'Previous move'], ['right', 'Next move'], ['last', 'Last move']
]

export function gameTitle(game) {
  const result = (game.result || '').replace('-', '–')
  return `${game.white || '?'} vs ${game.black || '?'}${result && result !== '*' ? `, ${result}` : ''}`
}

function verdictHtml(move) {
  const c = buildCommentaryVi(move)
  const color = CATEGORIES[move.classification]?.color
  const number = `${Math.ceil(move.ply / 2)}${move.color === 'w' ? '.' : '…'}`
  // The first sentence, the best move itself, stands out from the line that follows it.
  const [best, ...line] = c.best.split('. ')
  return `
    <div class="ct-verdict-head">${ratingIcon(move.classification, 32)}<div class="ct-verdict-title">${number} ${escapeHtml(move.san)} <span style="color: ${color}">${escapeHtml(c.name)}</span></div></div>
    <div class="ct-verdict-why">${escapeHtml(c.why)}</div>
    <div class="ct-verdict-win">${escapeHtml(c.winText)}</div>
    ${c.best ? `<div class="ct-verdict-best">${line.length ? `<strong>${escapeHtml(best)}.</strong> ${escapeHtml(line.join('. '))}` : escapeHtml(best)}</div>` : ''}
    ${c.isError ? `<div class="ct-verdict-win">${escapeHtml(c.strategy)}</div>` : ''}`
}

/**
 * @param {HTMLElement} container
 * @param {{ analysis: object, game: object, onBack: ()=>void, onReanalyze: ()=>void }} opts
 * @returns {() => void} cleanup
 */
export function renderReview(container, { analysis, game, onBack, onReanalyze }) {
  const moves = analysis.moves || []
  const total = moves.length
  const startFen = moves[0]?.fenBefore || 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1'
  let currentPly = 0

  container.innerHTML = `
    ${pageHead(gameTitle(game), 'Game analysis',
      button('All games', { icon: 'left', attrs: { 'data-action': 'back' } }) + button('Analyze again', { icon: 'refresh', attrs: { 'data-action': 'reanalyze' } }))}
    <div class="ct-review">
      <div class="ct-review-col">
        <div data-board></div>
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

  const board = createAnalysisBoard(container.querySelector('[data-board]'))
  const movelist = renderMoveList(moves, { onSelect: setPly })
  const graph = renderEvalGraph(analysis, { onSelect: setPly })
  container.querySelector('[data-moves]').replaceWith(movelist.el)
  container.querySelector('[data-graph]').append(graph.el)
  const verdict = container.querySelector('.ct-verdict')

  function setPly(ply) {
    currentPly = Math.max(0, Math.min(total, ply))
    const played = moves[currentPly - 1]
    board.setPosition(played ? played.fenAfter : startFen, {
      lastMoveUci: played?.uci,
      bestUci: moves[currentPly]?.bestUci, // the best continuation from here
      classification: played?.classification
    })
    movelist.setCurrent(currentPly)
    graph.setCurrent(currentPly)
    verdict.innerHTML = played ? verdictHtml(played) : START_VERDICT
    container.querySelectorAll('[data-nav]').forEach((btn) => {
      btn.setAttribute('aria-disabled', String(/first|left/.test(btn.dataset.nav) ? currentPly === 0 : currentPly === total))
    })
  }

  const go = { first: () => setPly(0), left: () => setPly(currentPly - 1), right: () => setPly(currentPly + 1), last: () => setPly(total) }
  const KEYS = { Home: 'first', ArrowLeft: 'left', ArrowRight: 'right', End: 'last' }
  const onKey = (e) => {
    if (!KEYS[e.key] || e.altKey || e.ctrlKey || e.metaKey || document.querySelector('.ct-overlay, .ct-menu')) return
    e.preventDefault()
    go[KEYS[e.key]]()
  }
  document.addEventListener('keydown', onKey)

  const cleanup = () => {
    document.removeEventListener('keydown', onKey)
    board.destroy()
  }

  container.querySelectorAll('[data-nav]').forEach((btn) => btn.addEventListener('click', go[btn.dataset.nav]))
  container.querySelectorAll('.ct-moment').forEach((btn) => btn.addEventListener('click', () => setPly(Number(btn.dataset.ply))))
  container.querySelector('[data-action="flip"]').addEventListener('click', () => board.flip())
  container.querySelector('[data-action="back"]').addEventListener('click', () => { cleanup(); onBack() })
  container.querySelector('[data-action="reanalyze"]').addEventListener('click', () => { cleanup(); onReanalyze() })

  setPly(0)
  return cleanup
}
