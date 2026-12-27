/**
 * move-explanation-vi.js
 * Why a move made the position worse, in Vietnamese, told with the opponent's best line.
 * Every sentence is read from the moves themselves. No DOM.
 */

import { Chess } from 'chess.js'
import { moveNumber } from './move-number.js'

const WORSE_BY = 5 // points of win chance; less is noise at this search depth
const NAME = { p: 'Tốt', n: 'Mã', b: 'Tượng', r: 'Xe', q: 'Hậu', k: 'Vua' }
const POINTS = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 100 }
const points = (pieces) => pieces.reduce((sum, p) => sum + POINTS[p], 0)

function listPieces(pieces) {
  return ['q', 'r', 'b', 'n', 'p'].filter((p) => pieces.includes(p)).map((p) => {
    const n = pieces.filter((x) => x === p).length
    return n > 1 ? `${n} ${NAME[p]}` : NAME[p]
  }).join(', ')
}

/** Replay SAN moves. @returns {Array} verbose moves, up to the first one that does not fit */
function replay(chess, sans) {
  const played = []
  for (const san of sans) {
    try { played.push(chess.move(san)) } catch { break }
  }
  return played
}

/** Pieces worth more than the piece that attacks them; the king always counts. */
function targets(fen, square, color) {
  const chess = new Chess(fen)
  const attacker = chess.get(square)
  return chess.board().flat()
    .filter((p) => p && p.color !== color && POINTS[p.type] > POINTS[attacker.type] && chess.attackers(p.square, color).includes(square))
    .sort((a, b) => POINTS[b.type] - POINTS[a.type])
}

function replyText(reply) {
  const does = []
  if (reply.isEnPassant()) does.push('bắt Tốt qua đường')
  else if (reply.captured) does.push(`ăn ${NAME[reply.captured]} ở ${reply.to}`)
  if (reply.promotion) does.push(`phong cấp thành ${NAME[reply.promotion]}`)
  if (reply.san.endsWith('#')) does.push('chiếu hết')
  else {
    const attacked = targets(reply.after, reply.to, reply.color)
    if (attacked.length > 1) does.push(`tấn công cùng lúc ${attacked.map((p) => NAME[p.type]).join(' và ')}`)
    else if (reply.san.endsWith('+')) does.push('chiếu Vua')
    else if (attacked.length) does.push(`đe dọa ${NAME[attacked[0].type]} ở ${attacked[0].square}`)
  }
  return `Đối thủ đáp lại mạnh nhất bằng ${reply.san}${does.length ? `: ${does.join(', ')}` : ''}.`
}

function numberedLine(replies) {
  return replies.map((m, i) => (m.color === 'w' || i === 0 ? `${moveNumber({ fenBefore: m.before })}${m.color === 'w' ? '.' : '…'}${m.san}` : m.san)).join(' ')
}

/**
 * What the line costs, or nothing when it does not show that. An exchange that began with the
 * opponent's capture on the same square counts from there. Captures count up to the last point where
 * the line goes on quietly; when more follow, the exchange is not over and no result is given.
 */
function resultText(move, own, replies, previous) {
  const mates = replies.at(-1)?.san.endsWith('#') && replies.at(-1).color !== move.color
  const mate = move.evalWhite?.mate
  const forced = mate && (mate > 0) !== (move.color === 'w') ? Math.abs(mate) : null
  if (mates || forced) return `Kết quả: bạn bị chiếu hết sau ${forced || Math.ceil(replies.length / 2)} nước.`

  const all = [own, ...replies]
  if (all.some((m) => m.promotion)) return ''
  if (!all.some((m) => m.captured)) return 'Trong diễn biến này chưa bên nào mất quân.'
  if (own.captured) {
    const [before] = previous ? replay(new Chess(previous.fenBefore), [previous.san]) : []
    if (!before) return '' // this may be a recapture
    if (before.captured && before.to === own.to) all.unshift(before)
  }
  let settled = 0
  all.forEach((m, i) => { const next = all[i + 1]; if (next && !next.captured && !next.san.endsWith('+')) settled = i + 1 })
  if (all.slice(settled).some((m) => m.captured)) return ''
  const taken = (mine) => all.filter((m) => m.captured && (m.color === move.color) === mine).map((m) => m.captured)
  const [won, lost] = [taken(true), taken(false)]
  const net = points(lost) - points(won)
  if (net > 0) return `Kết quả: bạn mất ${listPieces(lost)}${won.length ? ` và chỉ ăn được ${listPieces(won)}` : ''} (thiệt ${net} điểm quân).`
  if (net === 0) return 'Trong diễn biến này hai bên đổi quân ngang điểm.'
  return `Trong diễn biến này bạn được lợi ${-net} điểm quân, nhưng cơ hội thắng vẫn giảm.`
}

const STRONG = new Set(['brilliant', 'great', 'best'])

/**
 * Whether the move cost the mover enough to be explained. Never for the engine's own choice: the
 * chances before and after come from two searches, which can differ a little for the same line.
 */
export const isWorse = (move) => move.winBefore - move.winAfter >= WORSE_BY && move.bestUci !== move.uci && !STRONG.has(move.classification)

/**
 * @param {object} move - a record of game-analyzer.js
 * @param {{ san: string, fenBefore: string }} [previous] - the opponent's move before it
 * @returns {{ why: string, reply: string, line: string, result: string, kept: string }|null} null when the move did not make things worse
 */
export function explainWorse(move, previous) {
  if (!isWorse(move)) return null
  const why = `Nước này làm thế cờ của bạn xấu đi: cơ hội thắng giảm từ ${move.winBefore}% xuống ${move.winAfter}%.`
  const kept = move.bestSan && move.bestSan !== move.san ? `Khi đó bạn giữ được khoảng ${move.winBefore}% cơ hội thắng.` : ''
  const chess = new Chess(move.fenBefore)
  const [own] = replay(chess, [move.san])
  if (chess.isDraw()) return { why, reply: chess.isStalemate() ? 'Đối thủ hết nước đi: ván cờ hòa.' : 'Ván cờ hòa ngay sau nước này.', line: '', result: '', kept }

  const replies = replay(chess, move.replySan || [])
  if (!own || !replies.length) return { why, reply: '', line: '', result: '', kept }
  return {
    why,
    reply: replyText(replies[0]),
    line: replies.length > 1 ? `Diễn biến: ${numberedLine(replies)}` : '',
    result: resultText(move, own, replies, previous),
    kept
  }
}
