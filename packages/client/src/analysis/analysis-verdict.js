/** The comment on the move the review shows. */

import { buildCommentaryVi } from './commentary-vi.js'
import { CATEGORIES } from './move-classifier.js'
import { numberedMove } from './move-number.js'
import { ratingIcon } from './rating-icon.js'
import { escapeHtml } from '../shared/ui-parts.js'

export const START_VERDICT = `<div class="ct-verdict-title">Vị trí ban đầu</div><div class="ct-verdict-why">Bấm nút mũi tên phải để xem phân tích từng nước đi, hoặc đi thử một nước khác trên bàn cờ.</div>`

/** A move of the user's own line that has no rating yet. */
export function waitingVerdictHtml(move, failed) {
  return `<div class="ct-verdict-title">${escapeHtml(numberedMove(move))}</div><div class="ct-verdict-why">${failed ? 'Không phân tích được nước này. Hãy chọn lại nước đi để thử lần nữa.' : 'Đang phân tích nước đi của bạn…'}</div>`
}

const row = (className, text) => (text ? `<div class="${className}">${escapeHtml(text)}</div>` : '')

export function verdictHtml(move, previous) {
  const c = buildCommentaryVi(move, previous)
  const color = CATEGORIES[move.classification]?.color
  // The first sentence, the best move itself, stands out from the line that follows it.
  const [best, ...line] = c.best.split('. ')
  const reply = c.worse?.reply
    ? `<div class="ct-verdict-reply"><strong>${escapeHtml(c.worse.reply)}</strong>${row('', c.worse.line)}${row('', c.worse.result)}</div>`
    : ''
  return `
    <div class="ct-verdict-head">${ratingIcon(move.classification, 32)}<div class="ct-verdict-title">${escapeHtml(numberedMove(move))} <span style="color: ${color}">${escapeHtml(c.name)}</span></div></div>
    ${row('ct-verdict-why', c.why)}
    ${row('ct-verdict-win', c.winText)}
    ${reply}
    ${c.best ? `<div class="ct-verdict-best">${line.length ? `<strong>${escapeHtml(best)}.</strong> ${escapeHtml(line.join('. '))}` : escapeHtml(best)}${row('', c.worse?.kept)}</div>` : ''}
    ${c.isError ? row('ct-verdict-win', c.strategy) : ''}`
}
