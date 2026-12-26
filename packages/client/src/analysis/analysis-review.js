/**
 * analysis-review.js
 * Single-game review screen (chess.com-style). currentPly is the single source of truth; the eval
 * bar, board + classification badge, commentary header, move list, eval graph and ply label all
 * derive from it. Keyboard ◀ ▶ / Home / End step through the game.
 */

import { createAnalysisBoard } from './analysis-board.js'
import { renderMoveList } from './analysis-movelist.js'
import { renderEvalGraph } from './eval-graph.js'
import { renderSummary } from './analysis-summary.js'
import { CATEGORIES } from './move-classifier.js'
import { buildCommentaryVi } from './commentary-vi.js'
import { escapeHtml } from '../shared/chess-puzzle-utils.js'

/**
 * @param {HTMLElement} container
 * @param {{ analysis: object, game: object, onBack: ()=>void, onReanalyze?: ()=>void }} opts
 * @returns {() => void} cleanup
 */
export function renderReview(container, { analysis, game, onBack, onReanalyze }) {
  const moves = analysis.moves || []
  const total = moves.length
  const startFen = (moves[0] && moves[0].fenBefore) || 'startpos'
  let currentPly = 0

  container.innerHTML = `
    <div class="ga-review">
      <div class="ga-review-top">
        <button class="ga-btn ga-back">← Back</button>
        <div class="ga-game-title">${escapeHtml(game.white || '?')} vs ${escapeHtml(game.black || '?')}
          <span class="ga-muted">${escapeHtml(game.result || '')}</span></div>
        <div class="ga-top-actions">
          ${onReanalyze ? '<button class="ga-btn ga-reanalyze" title="Re-run the engine">↻ Re-analyze</button>' : ''}
          <button class="ga-btn ga-flip">⇅ Flip</button>
        </div>
      </div>
      <div class="ga-review-body">
        <div class="ga-left">
          <div class="ga-board"><div class="ga-board-inner"></div><div class="ga-move-badge" hidden></div></div>
          <div class="ga-controls">
            <button class="ga-navbtn" data-nav="first" title="First (Home)">⏮</button>
            <button class="ga-navbtn" data-nav="prev" title="Previous (←)">◀</button>
            <span class="ga-ply-label"></span>
            <button class="ga-navbtn" data-nav="next" title="Next (→)">▶</button>
            <button class="ga-navbtn" data-nav="last" title="Last (End)">⏭</button>
          </div>
          <div class="ga-graph-slot"></div>
        </div>
        <div class="ga-right">
          <div class="ga-commentary"></div>
          <div class="ga-summary-slot"></div>
          <div class="ga-movelist-slot"></div>
        </div>
      </div>
    </div>`

  const board = createAnalysisBoard(container.querySelector('.ga-board-inner'), {
    orientation: 'white',
    badgeEl: container.querySelector('.ga-move-badge')
  })
  const movelist = renderMoveList(moves, { currentPly, onSelect: setPly })
  const graph = renderEvalGraph(analysis, { onSelect: setPly })
  const summary = renderSummary(analysis, { onJump: setPly })
  container.querySelector('.ga-movelist-slot').appendChild(movelist.el)
  container.querySelector('.ga-graph-slot').appendChild(graph.el)
  container.querySelector('.ga-summary-slot').appendChild(summary.el)

  const label = container.querySelector('.ga-ply-label')
  const commentary = container.querySelector('.ga-commentary')

  function renderCommentary(ply) {
    if (ply === 0) {
      commentary.className = 'ga-commentary'
      commentary.innerHTML = `<div class="ga-cm-icon" style="--cat:#888">♟</div>
        <div class="ga-cm-body"><div class="ga-cm-title">Vị trí ban đầu</div>
        <div class="ga-cm-sub">Bấm ▶ để xem phân tích từng nước đi.</div></div>`
      return
    }
    const m = moves[ply - 1]
    const cat = CATEGORIES[m.classification] || {}
    const c = buildCommentaryVi(m)
    const moveNo = Math.ceil(m.ply / 2)
    const num = `${moveNo}${m.color === 'w' ? '.' : '...'}`
    commentary.className = `ga-commentary cat-${m.classification}`
    commentary.innerHTML = `
      <div class="ga-cm-icon" style="--cat:${cat.color}">${cat.symbol || '•'}</div>
      <div class="ga-cm-body">
        <div class="ga-cm-title">${num} <b>${escapeHtml(m.san)}</b> — <span style="color:${cat.color}">${escapeHtml(c.name)}</span></div>
        <div class="ga-cm-sub">${escapeHtml(c.why)}</div>
        <div class="ga-cm-win">${escapeHtml(c.winText)}</div>
        ${c.best ? `<div class="ga-cm-best">⤷ ${escapeHtml(c.best)}</div>` : ''}
        ${c.strategy ? `<div class="ga-cm-tip">💡 ${escapeHtml(c.strategy)}</div>` : ''}
      </div>`
  }

  function setPly(p) {
    currentPly = Math.max(0, Math.min(total, p))
    const fen = currentPly === 0 ? startFen : moves[currentPly - 1].fenAfter
    const lastMoveUci = currentPly > 0 ? moves[currentPly - 1].uci : null
    const bestUci = moves[currentPly] ? moves[currentPly].bestUci : null // best continuation from here
    const classification = currentPly > 0 ? moves[currentPly - 1].classification : null
    board.setPosition(fen, { lastMoveUci, bestUci, classification })

    movelist.setCurrent(currentPly)
    graph.setCurrent(currentPly)
    renderCommentary(currentPly)

    if (currentPly === 0) {
      label.textContent = `Start · 0/${total}`
    } else {
      const cat = CATEGORIES[moves[currentPly - 1].classification] || {}
      label.innerHTML = `${currentPly}/${total} · <b style="color:${cat.color}">${cat.symbol || ''} ${cat.label || ''}</b>`
    }
  }

  container.querySelector('.ga-back').addEventListener('click', cleanupAndBack)
  container.querySelector('.ga-flip').addEventListener('click', () => board.flip())
  const reBtn = container.querySelector('.ga-reanalyze')
  if (reBtn && onReanalyze) reBtn.addEventListener('click', () => { cleanup(); onReanalyze() })
  container.querySelectorAll('[data-nav]').forEach((btn) =>
    btn.addEventListener('click', () => {
      const nav = btn.dataset.nav
      if (nav === 'first') setPly(0)
      else if (nav === 'prev') setPly(currentPly - 1)
      else if (nav === 'next') setPly(currentPly + 1)
      else if (nav === 'last') setPly(total)
    })
  )

  function onKey(e) {
    if (e.key === 'ArrowLeft') { e.preventDefault(); setPly(currentPly - 1) }
    else if (e.key === 'ArrowRight') { e.preventDefault(); setPly(currentPly + 1) }
    else if (e.key === 'Home') setPly(0)
    else if (e.key === 'End') setPly(total)
  }
  document.addEventListener('keydown', onKey)

  function cleanup() {
    document.removeEventListener('keydown', onKey)
    board.destroy()
  }
  function cleanupAndBack() {
    cleanup()
    if (onBack) onBack()
  }

  setPly(0)
  return cleanup
}
