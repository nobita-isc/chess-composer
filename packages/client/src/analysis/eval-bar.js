/**
 * eval-bar.js
 * Vertical bar next to the board: the share of White's chance to win, at White's side of the board,
 * with the evaluation at the end of the side that is ahead.
 */

import { cpToWinPercent, winPercentToCp } from './eval-math.js'

/**
 * @param {{ evalWhite?: { cp?: number, mate?: number, result?: string }, winWhite?: number }} position
 *   analyses saved by earlier versions have only winWhite, rounded: at its ends the exact number is unknown
 * @returns {{ share: number, text: string, label: string }}
 */
export function describeEval({ evalWhite, winWhite = 50 }) {
  if (evalWhite?.result) {
    const white = evalWhite.result === '1-0'
    return { share: white ? 100 : 0, text: evalWhite.result, label: `Checkmate, ${white ? 'White' : 'Black'} wins` }
  }
  if (evalWhite?.mate) {
    const white = evalWhite.mate > 0
    const n = Math.abs(evalWhite.mate)
    return { share: white ? 100 : 0, text: `M${n}`, label: `${white ? 'White' : 'Black'} mates in ${n}` }
  }
  const cp = evalWhite?.cp ?? winPercentToCp(winWhite)
  const pawns = Math.abs(cp) / 100
  const unknown = !evalWhite && (winWhite >= 99.9 || winWhite <= 0.1)
  const text = unknown ? '10+' : pawns >= 9.95 ? String(Math.round(pawns)) : pawns.toFixed(1)
  const label = text === '0.0' ? 'Equal position' : `${cp > 0 ? 'White' : 'Black'} is ahead by ${unknown ? 'more than 10' : text}`
  return { share: cpToWinPercent(cp), text, label }
}

/** @returns {{ el: HTMLElement, set: (position: object) => void, setUnknown: (label: string) => void, setFlipped: (flipped: boolean) => void }} */
export function createEvalBar() {
  const el = document.createElement('div')
  el.className = 'ct-eval'
  el.setAttribute('role', 'img')
  el.innerHTML = '<div class="ct-eval-white"></div><span class="ct-eval-text" aria-hidden="true"></span>'
  return {
    el,
    set(position) {
      el.removeAttribute('data-unknown')
      const { share, text, label } = describeEval(position)
      el.style.setProperty('--white', `${share.toFixed(1)}%`)
      el.toggleAttribute('data-black-ahead', share < 50)
      el.querySelector('.ct-eval-text').textContent = text
      el.setAttribute('aria-label', label)
      el.title = label
    },
    /** No evaluation for the shown position (yet): the bar must not show the last one as if it were current. */
    setUnknown(label) {
      el.setAttribute('data-unknown', '')
      el.querySelector('.ct-eval-text').textContent = ''
      el.setAttribute('aria-label', label)
      el.title = label
    },
    setFlipped(flipped) { el.toggleAttribute('data-flipped', flipped) }
  }
}
