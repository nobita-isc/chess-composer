/**
 * game-analyzer.js
 * Orchestrates a full game analysis: PGN -> per-move classification, accuracy, key moments.
 *
 * Optimization: each board position is analyzed exactly once. The "after" eval of move i is also
 * the "before" eval of move i+1, so N moves need only N+1 engine searches (not 2N).
 *
 * Engine evals are from the side-to-move perspective; we flip to the mover's perspective via -cp.
 */

import { Chess } from 'chess.js'
import { cpToWinPercent, accuracyFromWinDelta, lineToCp, mateToCp } from './eval-math.js'
import { classify, CATEGORIES } from './move-classifier.js'
import { detectSacrifice } from './sacrifice-detector.js'
import { uciMovesToSan } from '../shared/chess-puzzle-utils.js'

const round1 = (x) => Math.round(x * 10) / 10
const avg = (arr) => (arr.length ? round1(arr.reduce((a, b) => a + b, 0) / arr.length) : null)

/**
 * Centipawns (side-to-move perspective) of an engine analyze() result's top line.
 * The engine exposes the principal eval as `evalCp`/`mate`; per-line values live under `lines[]`.
 */
function topCp(ev) {
  if (ev && ev.lines && ev.lines[0]) return lineToCp(ev.lines[0])
  if (ev && ev.mate != null) return mateToCp(ev.mate)
  return (ev && ev.evalCp) || 0
}

/**
 * Analyze a single game.
 * @param {string} pgn
 * @param {{ analyze: Function }} engine - initialized StockfishEngine
 * @param {object} [opts]
 * @param {number} [opts.depth=14]
 * @param {number} [opts.multipv=2]
 * @param {(done:number,total:number)=>void} [opts.onProgress]
 * @param {{ aborted: boolean }} [opts.signal] - set .aborted=true to cancel
 * @returns {Promise<object>} analysis result (persisted as analysis_json)
 */
export async function analyzeGame(pgn, engine, opts = {}) {
  const { depth = 14, multipv = 2, onProgress, signal } = opts

  const { positions, moves } = parsePgn(pgn)
  const total = positions.length
  if (moves.length === 0) throw new Error('PGN has no moves')

  // Analyze each unique position once.
  const evals = []
  for (let i = 0; i < total; i++) {
    if (signal && signal.aborted) throw new Error('cancelled')
    evals.push(await engine.analyze(positions[i], { depth, multipv }))
    if (onProgress) onProgress(i + 1, total)
  }

  const moveRecords = moves.map((move, i) => recordMove({
    move, ply: i + 1, fenBefore: positions[i], fenAfter: positions[i + 1], before: evals[i], after: evals[i + 1]
  }))
  const summary = buildSummary(moveRecords)
  const startWin = cpToWinPercent(topCp(evals[0]))

  return {
    engine: 'stockfish.js',
    depth,
    startWinWhite: round1(positions[0].split(' ')[1] === 'w' ? startWin : 100 - startWin),
    startEvalWhite: whiteView(evals[0], positions[0]),
    accuracyWhite: summary.accuracyWhite,
    accuracyBlack: summary.accuracyBlack,
    counts: summary.counts,
    moves: moveRecords,
    keyMoments: buildKeyMoments(moveRecords)
  }
}

/** Parse PGN into a FEN list (length N+1) and a moves list (length N). Supports custom start FEN. */
export function parsePgn(pgn) {
  const game = new Chess()
  game.loadPgn(pgn) // throws on invalid PGN in chess.js v1
  const verbose = game.history({ verbose: true })

  const header = typeof game.header === 'function' ? game.header() : {}
  const startFen = header.FEN || header.fen
  const replay = startFen ? new Chess(startFen) : new Chess()

  const positions = [replay.fen()]
  const moves = []
  for (const m of verbose) {
    moves.push({
      san: m.san,
      color: m.color,
      from: m.from,
      to: m.to,
      promotion: m.promotion,
      uci: m.from + m.to + (m.promotion || '')
    })
    replay.move({ from: m.from, to: m.to, promotion: m.promotion })
    positions.push(replay.fen())
  }
  return { positions, moves }
}

/** An evaluation as White sees it: { cp } or { mate }, or { result } after checkmate. */
function whiteView(ev, fen) {
  const { cp, mate } = ev?.lines?.[0] || { cp: ev?.evalCp, mate: ev?.mate }
  const whiteToMove = fen.split(' ')[1] === 'w'
  const flip = (n) => (whiteToMove ? n : 0 - n)
  if (mate === 0) return { result: whiteToMove ? '0-1' : '1-0' }
  return mate == null ? { cp: flip(cp || 0) } : { mate: flip(mate) }
}

const isMove = (uci) => /^[a-h][1-8][a-h][1-8]/.test(uci || '') // a finished game has the best move "(none)"
const bestUciOf = (ev) => [ev?.bestMove, ev?.lines?.[0]?.bestMove].find(isMove) || null
const lineOf = (ev, fen, length) => {
  const best = bestUciOf(ev)
  const pv = ev?.lines?.[0]?.pv?.length ? ev.lines[0].pv : best ? [best] : []
  return uciMovesToSan(fen, pv.slice(0, length))
}

/**
 * Build one classified move record, for a move of the game or of a line the user plays.
 * @param {{ move: object, ply: number, fenBefore: string, fenAfter: string, before: object, after: object, own?: boolean }} input
 *   before and after are engine results; own: played by the user, so never a "book" move
 */
export function recordMove({ move, ply, fenBefore, fenAfter, before, after, own = false }) {
  const winBefore = cpToWinPercent(topCp(before)) // mover to move
  const winAfter = cpToWinPercent(-topCp(after)) // opponent to move: flip back to the mover
  const bestUci = bestUciOf(before)
  const second = before.lines && before.lines[1]

  const classification = classify({
    winBefore,
    winAfter,
    playedIsBest: bestUci === move.uci,
    secondBestWin: second ? cpToWinPercent(lineToCp(second)) : null,
    sacrifice: detectSacrifice(fenBefore, move),
    ply: own ? 0 : ply
  })

  return {
    ply,
    color: move.color,
    san: move.san,
    uci: move.uci,
    fenBefore,
    fenAfter,
    bestUci,
    bestSan: bestUci ? uciMovesToSan(fenBefore, [bestUci])[0] || bestUci : null,
    bestLineSan: lineOf(before, fenBefore, 5), // the best move and what follows, for the comment
    replyUci: bestUciOf(after),
    replySan: lineOf(after, fenAfter, 8), // the opponent's best answer and what follows
    winBefore: round1(winBefore),
    winAfter: round1(winAfter),
    winWhiteAfter: round1(move.color === 'w' ? winAfter : 100 - winAfter),
    evalWhite: whiteView(after, fenAfter),
    swing: round1(Math.abs(winAfter - winBefore)),
    accuracyPct: round1(accuracyFromWinDelta(winBefore, winAfter)),
    classification
  }
}

/** Aggregate per-side accuracy and category counts. */
export function buildSummary(records) {
  const acc = { w: [], b: [] }
  const counts = { w: {}, b: {} }
  for (const r of records) {
    const side = r.color === 'w' ? 'w' : 'b'
    acc[side].push(r.accuracyPct)
    counts[side][r.classification] = (counts[side][r.classification] || 0) + 1
  }
  return {
    accuracyWhite: avg(acc.w),
    accuracyBlack: avg(acc.b),
    counts: { white: counts.w, black: counts.b }
  }
}

/** Key moments = all notable categories ∪ top win% swings, sorted by ply. */
export function buildKeyMoments(records) {
  const notable = new Set(['blunder', 'mistake', 'miss', 'brilliant', 'great'])
  const picks = new Map()
  for (const r of records) if (notable.has(r.classification)) picks.set(r.ply, r)
  for (const r of [...records].sort((a, b) => b.swing - a.swing).slice(0, 4)) {
    if (!picks.has(r.ply)) picks.set(r.ply, r)
  }
  return [...picks.values()]
    .sort((a, b) => a.ply - b.ply)
    .map((r) => {
      const label = (CATEGORIES[r.classification] || {}).label || r.classification
      const moveNo = Math.ceil(r.ply / 2)
      return {
        ply: r.ply,
        color: r.color,
        san: r.san,
        classification: r.classification,
        reason: `${moveNo}${r.color === 'w' ? '.' : '...'} ${r.san} — ${label}`
      }
    })
}
