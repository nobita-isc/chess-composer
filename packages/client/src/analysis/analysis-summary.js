/**
 * analysis-summary.js
 * Accuracy and rating counts for both sides, and the key moments to jump to.
 */

import { CATEGORIES } from './move-classifier.js'
import { numberedMove } from './move-number.js'
import { ratingIcon } from './rating-icon.js'
import { escapeHtml } from '../shared/ui-parts.js'

function side(label, accuracy, counts = {}) {
  const ratings = Object.keys(CATEGORIES).filter((k) => counts[k])
    .map((k) => `<span>${ratingIcon(k)}${CATEGORIES[k].label} ${Number(counts[k])}</span>`).join('')
  return `<div><div class="ct-accuracy-label">${label}</div><div class="ct-accuracy">${accuracy == null ? 'None' : `${escapeHtml(accuracy)}%`}</div><div class="ct-rating-counts">${ratings}</div></div>`
}

export function summaryHtml(analysis) {
  return `<div class="ct-card"><div class="ct-accuracy-sides">${side('White accuracy', analysis.accuracyWhite, analysis.counts?.white)}${side('Black accuracy', analysis.accuracyBlack, analysis.counts?.black)}</div></div>`
}

/** Moves worth a second look; nothing when the game has none. */
export function keyMomentsHtml(analysis) {
  const moments = analysis.keyMoments || []
  if (!moments.length) return ''
  return `<div class="ct-card ct-card--12"><div class="ct-moves-head"><h2 class="ct-h2">Key moments</h2></div><div class="ct-moments">${moments
    .map((k) => {
      const ply = Number(k.ply) || 0
      return `<button type="button" class="ct-moment" data-ply="${ply}">${ratingIcon(k.classification)}<span>${escapeHtml(numberedMove(analysis.moves?.[ply - 1] || k))}</span><span class="ct-muted">${CATEGORIES[k.classification]?.label || ''}</span></button>`
    }).join('')}</div></div>`
}
