/**
 * eval-graph.js
 * White's chance of winning after each move, as an area. Click to jump to the nearest move.
 */

const W = 320
const H = 96

const y = (percent) => (H - percent * (H / 100)).toFixed(1)

/**
 * @param {object} analysis - result of analyzeGame()
 * @param {{ onSelect?: (ply:number)=>void }} [opts]
 * @returns {{ el: HTMLElement, setCurrent: (ply:number)=>void }}
 */
export function renderEvalGraph(analysis, { onSelect } = {}) {
  const moves = analysis.moves || []
  const steps = Math.max(1, moves.length - 1)
  const x = (i) => ((i * W) / steps).toFixed(1)
  const points = moves.length === 1 ? [moves[0], moves[0]] : moves
  const line = points.map((m, i) => `L${x(i)} ${y(Number(m.winWhiteAfter) || 0)}`).join(' ')

  const el = document.createElement('div')
  el.innerHTML = `<svg class="ct-win-graph" viewBox="0 0 ${W} ${H}" role="img" aria-label="Win chance for White by move" preserveAspectRatio="none"><path d="M0 ${H} ${line} L${W} ${H}Z" fill="#f1f5f9"/><path d="M0 48H${W}" stroke="#8391a7" stroke-dasharray="4 4" vector-effect="non-scaling-stroke"/><path data-cursor stroke="#1d63d8" stroke-width="2" vector-effect="non-scaling-stroke"/></svg><div class="ct-graph-note"></div>`
  const svg = el.querySelector('svg')
  const cursor = el.querySelector('[data-cursor]')
  const note = el.querySelector('.ct-graph-note')

  svg.addEventListener('click', (e) => {
    const box = svg.getBoundingClientRect()
    onSelect?.(Math.round(((e.clientX - box.left) / box.width) * steps) + 1)
  })

  return {
    el,
    setCurrent(ply) {
      if (ply < 1) cursor.removeAttribute('d')
      else cursor.setAttribute('d', `M${x(ply - 1)} 0V${H}`)
      note.textContent = `White’s chance of winning, ${ply < 1 ? `start, ${moves.length} moves` : `move ${ply} of ${moves.length}`}`
    }
  }
}
