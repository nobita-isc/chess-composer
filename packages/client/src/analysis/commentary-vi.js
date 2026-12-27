/**
 * commentary-vi.js
 * Vietnamese move commentary for the review screen: what the classification means, why the move
 * was good/bad, the engine's best move + expected continuation, and a strategy tip. A move that
 * made things worse is explained with the opponent's answer (move-explanation-vi.js).
 * Pure function over a move record (from game-analyzer) — no DOM.
 */

import { explainWorse } from './move-explanation-vi.js'

// Per-category Vietnamese name + short explanation of WHY.
const VI = {
  brilliant: { name: 'Nước đi xuất sắc', why: 'Một nước thí quân chính xác và rất mạnh.' },
  great: { name: 'Nước đi tuyệt vời', why: 'Nước đi quan trọng, gần như là lựa chọn duy nhất để giữ thế cờ.' },
  best: { name: 'Nước đi tốt nhất', why: 'Đây chính là nước đi tốt nhất theo máy phân tích.' },
  excellent: { name: 'Xuất sắc', why: 'Một nước đi rất chính xác, gần với nước tốt nhất.' },
  good: { name: 'Tốt', why: 'Một nước đi hợp lý, giữ được thế cờ.' },
  book: { name: 'Khai cuộc', why: 'Nước đi lý thuyết trong giai đoạn khai cuộc.' },
  inaccuracy: { name: 'Thiếu chính xác', why: 'Có nước đi tốt hơn; cơ hội thắng của bạn giảm nhẹ.' },
  mistake: { name: 'Sai lầm', why: 'Một sai lầm khiến thế cờ của bạn xấu đi rõ rệt.' },
  miss: { name: 'Bỏ lỡ cơ hội', why: 'Bạn đang có ưu thế nhưng đã bỏ lỡ nước đi để tận dụng nó.' },
  blunder: { name: 'Nước đi tệ', why: 'Sai lầm nghiêm trọng — làm mất ưu thế hoặc mất quân.' }
}

// Per-category Vietnamese strategy tip.
const STRATEGY = {
  brilliant: 'Tuyệt vời! Tiếp tục tính toán chính xác các đòn phối hợp.',
  great: 'Rất tốt! Duy trì sự chính xác ở những thời điểm quan trọng.',
  best: 'Giữ vững thế trận và tìm kế hoạch cải thiện vị trí các quân.',
  excellent: 'Tiếp tục phát triển quân và kiểm soát trung tâm.',
  good: 'Tiếp tục phát triển quân, kiểm soát trung tâm và đảm bảo an toàn cho Vua.',
  book: 'Hoàn thành phát triển quân và nhập thành sớm.',
  inaccuracy: 'Cân nhắc kỹ giữa các phương án để giữ thế chủ động.',
  mistake: 'Hãy chậm lại và tính toán các đòn chiến thuật của cả hai bên.',
  miss: 'Khi có ưu thế, hãy tìm các đòn chiến thuật (chiếu, ăn quân) để dứt điểm.',
  blunder: 'Trước mỗi nước đi, hãy kiểm tra các nước chiếu, ăn quân và đe dọa của đối thủ.'
}

const ERROR_CATS = new Set(['inaccuracy', 'mistake', 'miss', 'blunder'])

/**
 * @param {object} move - a move record from analyzeGame()
 * @param {object} [previous] - the move before it
 * @returns {{ name, why, winText, best, strategy, isError, worse }} worse: see explainWorse(); null for other moves
 */
export function buildCommentaryVi(move, previous) {
  const info = VI[move.classification] || { name: move.classification, why: '' }
  const playedBest = move.bestUci && move.bestUci === move.uci

  const winText = `Cơ hội thắng của bạn: ${move.winBefore}% → ${move.winAfter}%`

  const worse = explainWorse(move, previous)
  let best = ''
  const line = Array.isArray(move.bestLineSan) ? move.bestLineSan : []
  if (!playedBest && move.bestSan) {
    best = `Nước tốt nhất: ${move.bestSan}`
    if (line.length > 1) best += `. Diễn biến dự kiến: ${line.join(' ')}`
  } else if (playedBest && line.length > 1) {
    best = `Diễn biến dự kiến: ${line.join(' ')}`
  }

  return {
    name: info.name,
    why: worse ? worse.why : info.why,
    winText: worse ? '' : winText, // already part of the reason
    worse,
    best,
    strategy: STRATEGY[move.classification] || '',
    isError: ERROR_CATS.has(move.classification)
  }
}
