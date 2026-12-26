/**
 * eval-graph.js
 * Lightweight SVG win% graph (White's perspective) across the game.
 * Key moments are marked; clicking the graph jumps to the nearest ply. No chart library.
 */

import { CATEGORIES } from './move-classifier.js'

const W = 600
const H = 120

const valY = (winWhite) => ((100 - winWhite) / 100) * H

/**
 * @param {object} analysis - result of analyzeGame()
 * @param {{ onSelect?: (ply:number)=>void }} [opts]
 * @returns {{ el: HTMLElement, setCurrent: (ply:number)=>void }}
 */
export function renderEvalGraph(analysis, { onSelect } = {}) {
  const moves = analysis.moves || []
  const n = Math.max(1, moves.length)
  const wrap = document.createElement('div')
  wrap.className = 'ga-evalgraph'

  const start = analysis.startWinWhite != null ? analysis.startWinWhite : 50
  const pts = [[0, valY(start)]].concat(moves.map((m, i) => [((i + 1) / n) * W, valY(m.winWhiteAfter)]))
  const poly = pts.map((p) => `${p[0].toFixed(1)},${p[1].toFixed(1)}`).join(' ')
  const area = `0,${H} ${poly} ${W},${H}`

  const keyClassByPly = new Map((analysis.keyMoments || []).map((k) => [k.ply, k.classification]))
  const markers = moves
    .filter((m) => keyClassByPly.has(m.ply))
    .map((m) => {
      const color = (CATEGORIES[keyClassByPly.get(m.ply)] || {}).color || '#e6a23c'
      return `<circle cx="${((m.ply / n) * W).toFixed(1)}" cy="${valY(m.winWhiteAfter).toFixed(1)}" r="4" fill="${color}" stroke="#fff" stroke-width="0.8" class="ga-eg-key"/>`
    })
    .join('')

  wrap.innerHTML = `<svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" class="ga-eg-svg">
    <rect x="0" y="0" width="${W}" height="${H}" class="ga-eg-bg"/>
    <polygon points="${area}" class="ga-eg-area"/>
    <line x1="0" y1="${H / 2}" x2="${W}" y2="${H / 2}" class="ga-eg-mid"/>
    <polyline points="${poly}" class="ga-eg-line"/>
    ${markers}
    <line class="ga-eg-cursor" x1="0" y1="0" x2="0" y2="${H}" style="display:none"/>
  </svg>`

  const svg = wrap.querySelector('svg')
  const cursor = wrap.querySelector('.ga-eg-cursor')
  svg.addEventListener('click', (e) => {
    const r = svg.getBoundingClientRect()
    const x = (e.clientX - r.left) / r.width
    const ply = Math.max(1, Math.min(n, Math.round(x * n)))
    if (onSelect) onSelect(ply)
  })

  return {
    el: wrap,
    setCurrent(ply) {
      if (!ply || ply < 1) {
        cursor.style.display = 'none'
        return
      }
      const x = (ply / n) * W
      cursor.setAttribute('x1', x)
      cursor.setAttribute('x2', x)
      cursor.style.display = ''
    }
  }
}
