/**
 * API answers that hold the same sample data as the artboards. Test data only.
 */

import { Chess } from 'chess.js'
import { PZ } from '../../plans/261227-0009-chess-trainer-design-implementation/design/generator/p2.mjs'

/** The position one move earlier, so the app itself plays the opponent's move. */
export function beforeMove(placement, [from, to], solverIsBlack) {
  const mover = solverIsBlack ? 'w' : 'b'
  for (const captured of [null, 'p', 'n', 'q']) {
    const chess = new Chess()
    chess.load(`${placement} ${mover} - - 0 1`, { skipValidation: true })
    const piece = chess.remove(to)
    chess.put(piece, from)
    if (captured) chess.put({ type: captured, color: mover === 'w' ? 'b' : 'w' }, to)
    const fen = chess.fen()
    try {
      const move = chess.move({ from, to })
      if (move && chess.fen().split(' ')[0] === placement) return { fen, san: move.san, uci: from + to }
    } catch { /* try with a captured piece */ }
  }
  throw new Error(`No legal way to play ${from}${to} into ${placement}`)
}

const THEMES = ['fork', 'pin', 'backrankmate', 'endgame', 'sacrifice', 'discoveredattack']

export const generatedPuzzles = PZ.map(([, , rating, placement, black, last, moves], i) => {
  const { fen, san } = beforeMove(placement, last, Boolean(black))
  // Any legal moves will do as the solution: only its length is drawn.
  const chess = new Chess(fen)
  chess.move(san)
  while (chess.history().length < moves * 2 && !chess.isGameOver()) chess.move(chess.moves()[0])
  return { id: `PZ${i + 1}`, fen, rating, themes: [THEMES[i]], opponentMoveSAN: san, solutionLine: chess.history() }
})

const weekly = [
  ['Middlegame tactics', '2026-03-16', '2026-03-22', 6, 8, 5],
  ['Endgame basics', '2026-03-09', '2026-03-15', 4, 8, 8],
  ['Opening traps', '2026-03-02', '2026-03-08', 5, 8, 7],
  ['Pins and skewers', '2026-02-23', '2026-03-01', 6, 7, 7],
  ['Knight forks', '2026-02-16', '2026-02-22', 6, 7, 7]
]
export const exercises = weekly.map(([name, week_start, week_end, puzzle_count, total_assigned, total_graded], i) => ({
  id: `e${i}`, name, week_start, week_end, week_label: '', puzzle_count, total_assigned, total_graded, avg_rating: 1480
}))

const day = (text) => new Date(`${text}T09:00:00`).getTime()
export const reports = [
  { id: 1, puzzle_id: 'PZL-4521', reason: 'wrong_solution', reported_at: day('2026-03-18'), dismissed: 0, blocked: false },
  { id: 2, puzzle_id: 'PZL-3892', reason: 'duplicate', reported_at: day('2026-03-17'), dismissed: 0, blocked: false },
  { id: 3, puzzle_id: 'PZL-2710', reason: 'broken_position', reported_at: day('2026-03-15'), dismissed: 1, blocked: false },
  { id: 4, puzzle_id: 'PZL-2544', reason: 'wrong_solution', reported_at: day('2026-03-12'), dismissed: 0, blocked: true }
]

const account = (id, username, role, student_name, created_at) => ({ id, username, role, student_name, created_at })
export const users = [
  account('u1', 'admin', 'admin', null, '2026-01-01'),
  account('u2', 'tanaka_s', 'student', 'Tanaka Shota', '2026-02-10'),
  account('u3', 'yamada_k', 'student', 'Yamada Kenji', '2026-03-01')
]

const lesson = (id, title, content_count, description = '') => ({ id, title, content_count, description })
export const courses = [
  ['c1', 'Opening principles', 'beginner', 8], ['c2', 'Tactics 1, Forks and pins', 'beginner', 5],
  ['c3', 'Rook endgames', 'intermediate', 6], ['c4', 'Attacking the king', 'advanced', 7]
].map(([id, title, skill_level, lesson_count]) => ({ id, title, skill_level, lesson_count }))
export const course = {
  ...courses[1],
  lessons: [
    lesson('l1', 'What is a fork?', 3),
    lesson('l2', 'Forks with the knight', 4, 'A knight can attack two pieces at once, and neither can capture it back. Learn to spot the squares where this happens.'),
    lesson('l3', 'Forks with the queen', 3), lesson('l4', 'Absolute pins', 4), lesson('l5', 'Mixed practice', 6)
  ]
}
export const lessonContent = [
  ['video', 'How the knight forks', 10], ['pdf', 'Fork patterns handout', 10], ['quiz', 'Find the forking square', 10], ['puzzle', 'Fork the king and queen', 50]
].map(([content_type, title, xp_reward], i) => ({ id: `i${i}`, lesson_id: 'l2', content_type, title, xp_reward }))

const PLAYED = 'e4 e5 Nf3 Nc6 Bc4 Nf6 Ng5 d5 exd5 Nxd5 Nxf7 Kxf7 Qf3+ Ke6 Nc3 Nb4'.split(' ')
const WIN_WHITE = [52, 54, 52, 55, 50, 53, 43, 56, 52, 57, 55, 72, 66, 69, 64, 70]
const replay = new Chess()
const moves = PLAYED.map((san, i) => {
  const fenBefore = replay.fen()
  const { from, to, color } = replay.move(san)
  const seventh = i === 6
  return {
    ply: i + 1, san, color, uci: from + to, fenBefore, fenAfter: replay.fen(), winWhiteAfter: WIN_WHITE[i],
    classification: san === 'Nxf7' ? 'brilliant' : 'book', winBefore: seventh ? 59.2 : 50, winAfter: seventh ? 43 : 50,
    bestSan: seventh ? 'd4' : null, bestLineSan: seventh ? ['d4', 'exd4', 'e5', 'd5', 'Bb5'] : i === 7 ? ['d5', 'exd5', 'Na5', 'Bb5+', 'c6'] : [], bestUci: i === 7 ? 'd2d4' : null
  }
})
export const reviewedGame = {
  id: 'g1', white: 'Nguyen', black: 'Tran', result: '1-0', status: 'done', accuracy_white: 73.7, accuracy_black: 69.4,
  analysis_json: JSON.stringify({ accuracyWhite: 73.7, accuracyBlack: 69.4, counts: { white: { brilliant: 1, book: 7 }, black: { book: 8 } }, keyMoments: [], moves })
}

const pin = beforeMove(PZ[1][3], PZ[1][5], false)
const pinPuzzle = { id: 'P3', fen: pin.fen, moves: `${pin.uci} h4g6 f8g8 f6h8`, rating: 1466, themes: 'pin,mateIn2' }
export const solveExercise = { id: 'e12', name: 'Middlegame tactics', week_start: '2026-03-16', puzzles: Array(6).fill(pinPuzzle) }

const assignment = (exercise_id, exercise_name, week_start, week_end, total_puzzles, status, score, puzzle_results) =>
  ({ student_id: 's1', id: `a-${exercise_id}`, exercise_id, exercise_name, week_start, week_end, total_puzzles, status, score, puzzle_results, is_final: 0 })
export const studentExercises = [
  assignment('e12', 'Middlegame tactics', '2026-03-16', '2026-03-22', 6, 'assigned', 2, '1,1,,,,'),
  assignment('e11', 'Endgame basics', '2026-03-09', '2026-03-15', 4, 'graded', 3, '1,1,1,0'),
  assignment('e10', 'Opening traps', '2026-03-02', '2026-03-08', 5, 'submitted', 5, '1,1,1,1,1'),
  assignment('e9', 'Pins and skewers', '2026-02-23', '2026-03-01', 6, 'graded', 5, '1,1,1,1,1,0')
]
export const allStudentExercises = [
  ...studentExercises,
  assignment('e8', 'Knight forks', '2026-02-16', '2026-02-22', 6, 'graded', 4, '1,1,1,1,0,0'),
  assignment('e7', 'Skewers', '2026-02-09', '2026-02-15', 5, 'graded', 3),
  assignment('e6', 'Open files', '2026-02-02', '2026-02-08', 6, 'graded', 3),
  assignment('e5', 'Mate in one', '2026-01-26', '2026-02-01', 8, 'graded', 8),
  assignment('e4', 'Loose pieces', '2026-01-19', '2026-01-25', 8, 'graded', 7),
  assignment('e3', 'Checks first', '2026-01-12', '2026-01-18', 7, 'graded', 6)
]
export const themeAnalytics = {
  themes: [['Endgame', 4, 8], ['Back Rank Mate', 5, 7], ['Pin', 7, 9], ['Fork', 9, 10]].map(([label, correct, attempted]) => ({ theme: label, label, correct, attempted }))
}

const FORK = `${PZ[0][3]} b - - 0 1`
export const myCourses = [
  ['c1', 'Opening principles', 8, 20, 'beginner', 'rnbqkbnr/pppp1ppp/8/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R w KQkq - 0 1'],
  ['c2', 'Tactics 1, Forks and pins', 5, 5, 'beginner', FORK],
  ['c3', 'Rook endgames', 6, 0, 'intermediate', `${PZ[5][3]} w - - 0 1`]
].map(([course_id, title, lesson_count, completed_items, skill_level, cover_fen]) =>
  ({ course_id, title, lesson_count, completed_items, total_items: course_id === 'c3' ? 18 : 20, skill_level, cover_fen }))

let contentId = 0
const learn = (content_type, title, completed = 1) => ({ id: `k${++contentId}`, content_type, title, completed, xp_reward: 10 })
export const myCourse = {
  id: 'c2', title: 'Tactics 1, Forks and pins',
  lessons: [
    { id: 'm1', title: 'What is a fork?', content: [learn('video', 'Two targets, one move'), learn('quiz', 'Spot the fork'), learn('puzzle', 'First forks')] },
    { id: 'm2', title: 'Forks with the knight', content: [learn('video', 'How the knight forks'), learn('pdf', 'Fork patterns handout'),
      { ...learn('quiz', 'Find the forking square', 0), quiz_data: [{ question: 'Which move forks the king and queen?', options: ['Nf3+', 'Ne2+', 'Nb5', 'Qe1+'], correctIndex: 1, fen: FORK }] },
      learn('puzzle', 'Fork the king and queen', 0)] },
    { id: 'm3', title: 'Later lessons', content: Array.from({ length: 13 }, (_, i) => ({ ...learn('video', `Later ${i}`, 0), description: 'Notes' })) }
  ]
}
