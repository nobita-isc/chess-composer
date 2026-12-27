/**
 * Reads what a page paints and compares two such readings.
 * Pairs by position and look, not by selector, so markup may differ but the picture may not.
 */

/** Runs in the browser. */
export function readPage({ boardAsOne = false } = {}) {
  const items = []
  const boards = boardAsOne ? [...document.querySelectorAll('.ct-board-live, [role="img"]')].filter((el) => getComputedStyle(el).aspectRatio.startsWith('1')) : []
  const clear = 'rgba(0, 0, 0, 0)'
  const round = (n) => Math.round(n * 100) / 100
  const place = (r) => ({ x: round(r.left + scrollX), y: round(r.top + scrollY), w: round(r.width), h: round(r.height) })
  const seen = (el) => el.checkVisibility({ visibilityProperty: true, opacityProperty: true }) && !el.closest('.ct-visually-hidden, helmet')

  // A full-page screen covers what is under it.
  const top = [...document.querySelectorAll('.pv-overlay')].at(-1)
  for (const el of top ? [top, ...top.querySelectorAll('*')] : document.body.querySelectorAll('*')) {
    if (!seen(el)) continue
    const board = boards.find((b) => b.contains(el))
    if (board) {
      // A live board draws its squares its own way: compare place and size, and look at the picture.
      if (board === el) items.push({ kind: 'board', key: '', ...place(el.getBoundingClientRect()), look: {} })
      continue
    }
    const svg = el.closest('svg')
    if (svg) {
      if (svg !== el || el.closest('.cg-wrap')) continue
      const r = el.getBoundingClientRect()
      if (r.width) items.push({ kind: 'icon', key: [...el.querySelectorAll('path')].map((p) => p.getAttribute('d')).join('|').replace(/(\.\d*?)0+(?=\D|$)/g, '$1').slice(0, 60), ...place(r), look: { color: getComputedStyle(el).color } })
      continue
    }
    if (el.closest('.cg-wrap')) continue
    const cs = getComputedStyle(el)
    const r = el.getBoundingClientRect()
    if (!r.width || !r.height) continue
    const sides = ['Top', 'Right', 'Bottom', 'Left'].map((s) => (parseFloat(cs[`border${s}Width`]) && cs[`border${s}Color`] !== clear ? `${cs[`border${s}Width`]} ${cs[`border${s}Color`]}` : '0'))
    if (cs.backgroundColor !== clear || cs.backgroundImage !== 'none' || sides.some((s) => s !== '0')) {
      const cap = Math.min(r.width, r.height) / 2
      items.push({ kind: 'box', key: '', ...place(r), look: { background: cs.backgroundColor, border: sides.join(' / '), radius: String(Math.min(parseFloat(cs.borderTopLeftRadius) || 0, cap)) } })
    }
    const type = { color: cs.color, size: cs.fontSize, weight: cs.fontWeight, line: cs.lineHeight, spacing: cs.letterSpacing }
    if (/^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName)) {
      if (/radio|checkbox/.test(el.type)) items.push({ kind: 'choice', key: String(el.checked), ...place(r), look: {} })
      else items.push({ kind: 'field', key: el.tagName === 'SELECT' ? el.selectedOptions[0]?.textContent.trim() || '' : el.value || el.placeholder, ...place(r), look: el.tagName === 'TEXTAREA' ? type : { ...type, line: 'one line' } })
      continue
    }
    for (const node of el.childNodes) {
      if (node.nodeType !== 3 || !node.textContent.trim() || el.closest('select, style, script')) continue
      const range = document.createRange()
      range.selectNodeContents(node)
      const t = range.getBoundingClientRect()
      if (t.width) items.push({ kind: 'text', key: node.textContent.trim().replace(/\s+/g, ' '), ...place(t), look: type })
    }
  }
  return items
}

const far = (a, b) => Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y), Math.abs(a.w - b.w), Math.abs(a.h - b.h))
const lookDiff = (a, b) => Object.keys(a.look).filter((k) => a.look[k] !== b.look[k]).map((k) => `${k} ${a.look[k]} → ${b.look[k]}`)
const at = (i) => `[${i.x}, ${i.y}, ${i.w}×${i.h}]`
const name = (i) => `${i.kind} ${i.key ? JSON.stringify(i.key.slice(0, 50)) : i.look.background || ''}`

/**
 * @returns {{ matched: number, problems: string[] }} problems name the artboard value first, the app's second
 */
export function comparePages(design, app, { tolerance = 1, ignore = [] } = {}) {
  const skip = (i) => ignore.some((re) => re.test(i.key))
  const free = new Set(app.filter((i) => !skip(i)))
  const problems = []
  let matched = 0
  const wanted = design.filter((i) => !skip(i))
  const left = []
  const pick = (d, ok) => {
    let best = null
    for (const a of free) if (a.kind === d.kind && a.key === d.key && ok(a) && (!best || far(d, a) < far(d, best))) best = a
    if (best) free.delete(best)
    return best
  }
  for (const d of wanted) {
    if (pick(d, (a) => far(d, a) <= tolerance && !lookDiff(d, a).length)) matched += 1
    else left.push(d)
  }
  for (const d of left) {
    const a = pick(d, (x) => d.kind !== 'box' || far(d, x) <= 24)
    if (!a) problems.push(`missing ${name(d)} ${at(d)}`)
    else problems.push(`differs ${name(d)} ${far(d, a) > tolerance ? `${at(d)} → ${at(a)} ` : ''}${lookDiff(d, a).join('; ')}`)
  }
  for (const a of free) problems.push(`extra ${name(a)} ${at(a)}`)
  return { matched, problems }
}
