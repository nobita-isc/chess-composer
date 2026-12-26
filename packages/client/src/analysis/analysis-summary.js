/**
 * analysis-summary.js
 * Per-game accuracy, category counts, and the jump-to key-moments list.
 */

import { CATEGORIES } from './move-classifier.js'
import { escapeHtml } from '../shared/chess-puzzle-utils.js'

const ORDER = ['brilliant', 'great', 'best', 'excellent', 'good', 'book', 'inaccuracy', 'mistake', 'miss', 'blunder']
const fmt = (v) => (v == null ? '—' : `${v}%`)

function badges(counts = {}) {
  return ORDER.filter((k) => counts[k])
    .map((k) => {
      const c = CATEGORIES[k]
      return `<span class="ga-badge" style="--cat:${c.color}">${c.symbol || ''} ${c.label} ${counts[k]}</span>`
    })
    .join('')
}

/**
 * @param {object} analysis
 * @param {{ onJump?: (ply:number)=>void }} [opts]
 * @returns {{ el: HTMLElement }}
 */
export function renderSummary(analysis, { onJump } = {}) {
  const wrap = document.createElement('div')
  wrap.className = 'ga-summary'
  const cw = (analysis.counts && analysis.counts.white) || {}
  const cb = (analysis.counts && analysis.counts.black) || {}
  const moments = analysis.keyMoments || []

  wrap.innerHTML = `
    <div class="ga-acc">
      <div class="ga-acc-side"><span class="ga-acc-label">White accuracy</span><span class="ga-acc-val">${fmt(analysis.accuracyWhite)}</span></div>
      <div class="ga-acc-side"><span class="ga-acc-label">Black accuracy</span><span class="ga-acc-val">${fmt(analysis.accuracyBlack)}</span></div>
    </div>
    <div class="ga-counts">
      <div class="ga-counts-row"><b>White</b> ${badges(cw) || '<span class="ga-muted">—</span>'}</div>
      <div class="ga-counts-row"><b>Black</b> ${badges(cb) || '<span class="ga-muted">—</span>'}</div>
    </div>
    <div class="ga-key">
      <div class="ga-key-title">Key moments</div>
      ${moments
        .map(
          (k) =>
            `<button class="ga-key-item" data-ply="${Number(k.ply) || 0}" style="--cat:${(CATEGORIES[k.classification] || {}).color || '#888'}">${escapeHtml(k.reason)}</button>`
        )
        .join('') || '<div class="ga-muted">No notable moments</div>'}
    </div>`

  wrap.addEventListener('click', (e) => {
    const b = e.target.closest('[data-ply]')
    if (b && onJump) onJump(parseInt(b.dataset.ply, 10))
  })

  return { el: wrap }
}
