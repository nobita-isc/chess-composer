/** Round symbol of a move rating. */

import { CATEGORIES } from './move-classifier.js'

/** @param {string} rating - a key of CATEGORIES */
export function ratingIcon(rating, size = 20) {
  const c = CATEGORIES[rating]
  if (!c) return ''
  return `<span class="ct-rate" role="img" aria-label="${c.label}" title="${c.label}" style="--rate: ${c.color}; width: ${size}px; height: ${size}px; font-size: ${Math.round(size * 0.54)}px">${c.symbol}</span>`
}
