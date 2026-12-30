/**
 * ExercisePuzzleViewer.js
 * Full-page puzzle screen for one exercise: a student solves or reviews it, a teacher plays or
 * grades it. The board belongs to InteractivePuzzleBoard, the markup to solve-screen.js.
 */

import { InteractivePuzzleBoard } from '../shared/interactive-puzzle-board.js'
import { showAppConfirm } from '../shared/app-dialogs.js'
import { isTopLayer, keepTabInside } from '../shared/dialog.js'
import { setFrameOrientation } from '../shared/position-board.js'
import { showToast } from '../shared/toast.js'
import { HINT, parseHelp, parseResults, parseWrongs, POINT_RULES, scoreText, SOLUTION, totalPoints, wrongMoves } from '../student/puzzle-points.js'
import { nextOpen } from '../student/solve-progress.js'
import { convertExercisePuzzle } from './exercise-puzzle.js'
import { exerciseTitleWithWeek } from './exercise-progress-labels.js'
import { dotsHtml, goalText, gradedCount, gradeSummary, movesHtml, solveScreenHtml, statusHtml } from './solve-screen.js'

const WRONG_MOVE_MS = 3000
const NEXT_GRADE_MS = 400

/** The next puzzle without a grade after this one, else the first one before it. */
const nextUngraded = (marks, from) => {
  const after = marks.indexOf(null, from + 1)
  return after === -1 ? marks.indexOf(null) : after
}

/** What a student reads on a puzzle that no longer counts. */
function reviewStatus(result, help, wrongs) {
  if (help === SOLUTION) return ['solution', 'You opened the solution', 'This puzzle gives no points. Play it if you like, your score does not change.']
  if (result === true) return ['success', wrongs ? `You solved this puzzle after ${wrongMoves(wrongs)}` : help === HINT ? 'You solved this puzzle with a hint' : 'You solved this puzzle', 'Play it again if you like. Your score does not change.']
  if (result === false) return ['error', 'This one went wrong', 'Try it again, or open the solution. Your score does not change.']
  return ['hint', 'You did not solve this puzzle', 'Try it now, or open the solution. Your score does not change.']
}

const ASK = {
  hint: { title: 'Use a hint?', message: 'With a hint, this puzzle gives 0.75 points instead of 1.', confirmLabel: 'Show the hint', kind: 'primary' },
  solution: { title: 'Open the solution?', message: 'This puzzle then gives no points, also when you play it afterwards.', confirmLabel: 'Open the solution', kind: 'primary' }
}

/**
 * @param {object} exercise - { puzzles, name, week_start }
 * @param {object} [options]
 * @param {object} [options.progress] - createSolveProgress(): a student is solving or reviewing
 * @param {boolean} [options.gradingMode] - with apiClient and assignments: a teacher is grading
 * @param {object[]} [options.assignments] - the students to grade, one after another
 * @param {string} [options.backLabel]
 * @param {number} [options.startIndex]
 * @param {Array<true|false|null>} [options.results] - what is solved already, without progress or grading
 * @param {(index: number) => void} [options.onSolved]
 * @param {Array<{ label: string, icon: string, run: (index: number) => void }>} [options.extraActions]
 * @param {() => void} [options.onGraded] - called when a grading screen closes and a grade was saved
 * @param {() => void} [options.onClose]
 */
export function openExercisePuzzleViewer(exercise, options = {}) {
  const puzzles = (exercise.puzzles || []).map(convertExercisePuzzle)
  if (!puzzles.length) {
    showToast('This exercise has no puzzles', 'error')
    return
  }
  const { progress, gradingMode = false, assignments = [], apiClient, extraActions = [] } = options
  const title = exerciseTitleWithWeek(exercise)
  const students = gradingMode ? assignments.map((a) => ({ id: a.id, name: a.student_name, results: parseResults(a.puzzle_results, puzzles.length), help: parseHelp(a.puzzle_hints, puzzles.length), wrongs: parseWrongs(a.puzzle_wrongs, puzzles.length) })) : []
  let student = students[0]
  let results = student?.results || progress?.results || options.results || parseResults('', puzzles.length)

  const before = document.activeElement
  const overlay = document.createElement('div')
  overlay.className = 'pv-overlay ct-solve'
  overlay.setAttribute('role', 'dialog')
  overlay.setAttribute('aria-modal', 'true')
  overlay.setAttribute('aria-label', title)
  overlay.tabIndex = -1
  document.body.appendChild(overlay)
  document.body.style.overflow = 'hidden'

  let index = 0
  let board = null
  let timers = []
  const $ = (selector) => overlay.querySelector(selector)
  const later = (fn, ms) => timers.push(setTimeout(fn, ms))

  function showStatus(type, heading, text, { minor = false } = {}) {
    const el = $('#epv-status')
    el.className = `ct-solve-wide pv-status-${type}${minor ? ' ct-on-desktop' : ''}`
    el.innerHTML = statusHtml(type, heading, text)
    el.hidden = false
  }

  /** A puzzle that no longer counts, or that has wrong moves from before. */
  function showWhereItStands() {
    const wrongs = progress.wrongs[index]
    if (!progress.counts(index)) showStatus(...reviewStatus(results[index], progress.help[index], wrongs))
    else if (wrongs) showStatus('hint', `${wrongMoves(wrongs)} so far`, 'You can still solve this puzzle for 0.5 points.')
  }

  const showDots = () => { $('.ct-solve-dots').innerHTML = dotsHtml(results, index) }

  /** The server knew better, for example because the puzzle was settled in another tab. */
  progress?.onServerChange((changed, reopened) => {
    if (!overlay.isConnected) return
    if (reopened.includes(index)) { // the teacher has reset it: start this puzzle again
      stopBoard()
      showPuzzle(index)
      return
    }
    showDots()
    if (changed.includes(index) && !progress.counts(index)) showWhereItStands()
  })

  function stopBoard() {
    timers.forEach(clearTimeout)
    timers = []
    board?.destroy()
    board = null
  }

  function showPuzzle(next) {
    index = next
    const puzzle = puzzles[index]
    const rows = []
    overlay.innerHTML = solveScreenHtml({ title, backLabel: options.backLabel || 'Close', puzzle, index, results, student, students, extraActions, note: progress && !progress.locked ? POINT_RULES : '' })
    overlay.scrollTop = 0
    if (progress) showWhereItStands()

    const updateMoves = (solved) => {
      $('#epv-moves').innerHTML = movesHtml(rows, solved)
      $('[data-goal]').textContent = goalText(puzzle, solved ? puzzle.movesCount : rows.length)
    }

    board = new InteractivePuzzleBoard({
      fen: puzzle.fen,
      solutionMoves: puzzle.uciMoves,
      boardEl: $('#epv-board'),
      coordinates: false,
      onCorrectMove: (san) => {
        rows.push({ san })
        updateMoves(false)
        const left = puzzle.movesCount - rows.length
        showStatus('success', 'Good move', `${san} is right. ${left === 1 ? 'Now finish it.' : 'Keep going.'}`, { minor: true })
      },
      onWrongMove: (san) => {
        progress?.wrongMove(index)
        const counts = progress?.counts(index)
        showStatus('error', 'Not the best move', `${san} is not it. Try again.${counts ? ` ${wrongMoves(progress.wrongs[index])} so far: this puzzle now gives 0.5 points at most.` : ''}`)
        if (!counts) later(() => { if ($('#epv-status').classList.contains('pv-status-error')) $('#epv-status').hidden = true }, WRONG_MOVE_MS)
      },
      onOpponentMove: (san, moveIndex) => {
        if (moveIndex === 0 || !rows.length) return
        rows.at(-1).reply = san
        updateMoves(false)
      },
      onPuzzleComplete: () => {
        const counted = progress?.counts(index)
        progress?.solved(index)
        if (options.results) results[index] = true
        options.onSolved?.(index)
        updateMoves(true)
        const text = counted && nextOpen(results) === -1 ? 'That was the last one. Well done!' : 'You found every move.'
        const score = !progress ? '' : !counted ? ' Your score does not change.' : progress.wrongs[index] ? ` After ${wrongMoves(progress.wrongs[index])}: 0.5 points.` : progress.help[index] === HINT ? ' With a hint: 0.75 points.' : ''
        showStatus('success', 'Puzzle solved', text + score)
        showDots()
        $('[data-action="hint"]').hidden = true
        $('[data-action="solution"]').hidden = true
        $('[data-action="next"]').classList.add('ct-btn--primary')
      }
    })
    board.init()
  }

  const goTo = (next) => {
    if (next < 0 || next >= puzzles.length) return
    stopBoard()
    showPuzzle(next)
    overlay.focus()
  }

  const close = () => {
    stopBoard()
    document.removeEventListener('keydown', onKey)
    document.body.style.overflow = ''
    overlay.remove()
    if (before?.isConnected) before.focus()
    options.onClose?.()
    // A grade still on its way counts too, so the list behind is drawn from what the server has.
    const report = () => { if (gradesSaved) options.onGraded?.() }
    if (saving) saving.then(report, report)
    else report()
  }

  /** Help on a puzzle that still counts costs points, except a hint after a wrong move: ask first. @returns {Promise<boolean>} go on */
  async function mayHelp(kind) {
    if (!progress?.counts(index) || (kind === 'hint' && (progress.help[index] || progress.wrongs[index]))) return true
    const [asked, shown] = [index, board]
    return (await showAppConfirm(ASK[kind])) && overlay.isConnected && index === asked && board === shown
  }

  async function showHint() {
    if (!(await mayHelp('hint'))) return
    const { isComplete, currentMoveIndex } = board.getState()
    const san = !isComplete && puzzles[index].sanMoves[currentMoveIndex]
    if (!san) return
    progress?.hint(index)
    const piece = { K: 'king', Q: 'queen', R: 'rook', B: 'bishop', N: 'knight', O: 'king' }[san[0]] || 'pawn'
    showStatus('hint', 'Hint', `Look for a move with your ${piece}.`)
    $('[data-action="hint"]').disabled = true
  }

  async function showSolution() {
    if (!(await mayHelp('solution'))) return
    const { sanMoves, hasOpponentMove } = puzzles[index]
    progress?.solutionShown(index)
    showDots()
    showStatus('solution', 'Solution', sanMoves.filter((_, i) => i % 2 === (hasOpponentMove ? 1 : 0)).join(', then '))
    $('[data-action="solution"]').disabled = true
  }

  function showStudent(id) {
    stopBoard()
    student = students.find((s) => String(s.id) === id)
    results = student.results
    showPuzzle(Math.max(0, results.indexOf(null)))
    $(`[data-student="${id}"]`).focus()
  }

  let saving = null // the request of the grade being saved
  let gradesSaved = false
  async function grade(value) {
    if (saving) return
    const graded = index
    const { id, results: marks, help, wrongs } = student
    const old = marks[graded]
    const isOpen = () => overlay.isConnected && index === graded && student.id === id
    marks[graded] = value
    const show = () => {
      $('[data-action="grade-correct"]').setAttribute('aria-pressed', String(results[index] === true))
      $('[data-action="grade-wrong"]').setAttribute('aria-pressed', String(results[index] === false))
      $('#epv-grade-status').textContent = gradeSummary(student)
      overlay.querySelectorAll('[data-student]').forEach((el, i) => { el.lastElementChild.textContent = gradedCount(students[i].results) })
    }
    show()
    try {
      saving = apiClient.gradeExercise(id, totalPoints(marks, help, wrongs), undefined, marks.map((r) => (r === true ? '1' : r === false ? '0' : '')).join(','))
        .then((row) => {
          gradesSaved = true
          if (row?.puzzle_results === undefined) return // what the student did meanwhile
          parseResults(row.puzzle_results, marks.length).forEach((r, i) => { marks[i] = r })
          parseHelp(row.puzzle_hints, marks.length).forEach((h, i) => { help[i] = h })
          parseWrongs(row.puzzle_wrongs, marks.length).forEach((w, i) => { wrongs[i] = w })
        })
      await saving
    } catch (error) {
      marks[graded] = old
      if (overlay.isConnected) { show(); showStatus('error', 'The grade was not saved', error.message) } else showToast(`The last grade was not saved: ${error.message}`, 'error')
      return
    } finally {
      saving = null
    }
    if (overlay.isConnected) show()
    if (!isOpen()) return
    const next = nextUngraded(marks, graded)
    if (next !== -1) later(() => goTo(next), NEXT_GRADE_MS)
    else showStatus('success', 'All puzzles graded', scoreText(totalPoints(marks, help, wrongs), marks.length))
  }

  const ACTIONS = {
    close, hint: showHint, solution: showSolution,
    prev: () => goTo(index - 1),
    next: () => goTo(index + 1),
    'grade-correct': () => grade(true),
    'grade-wrong': () => grade(false),
    'copy-fen': async () => {
      try {
        await navigator.clipboard.writeText(puzzles[index].fen)
        showToast('FEN copied')
      } catch {
        showToast('The browser did not allow copying', 'error')
      }
    }
  }
  overlay.addEventListener('click', (e) => {
    if (e.target.closest('[data-flip]')) {
      board.flip()
      setFrameOrientation(overlay, board.getState().orientation === 'black')
      return
    }
    const other = e.target.closest('[data-student]')
    if (other) { showStudent(other.dataset.student); return }
    const extra = e.target.closest('[data-extra]')
    if (extra) { extraActions[extra.dataset.extra].run(index); return }
    ACTIONS[e.target.closest('[data-action]')?.dataset.action]?.()
  })

  function onKey(e) {
    if (e.ctrlKey || e.metaKey || e.altKey || !isTopLayer(overlay)) return
    if (e.key === 'Escape') close()
    else if (e.key === 'Tab') keepTabInside(overlay, e)
    else if (gradingMode && e.key === 'ArrowLeft') goTo(index - 1)
    else if (gradingMode && e.key === 'ArrowRight') goTo(index + 1)
    else if (gradingMode && /^c$/i.test(e.key)) grade(true)
    else if (gradingMode && /^x$/i.test(e.key)) grade(false)
  }
  document.addEventListener('keydown', onKey)

  showPuzzle(Math.min(Math.max(0, options.startIndex ?? (student ? results.indexOf(null) : 0)), puzzles.length - 1))
  overlay.focus()
}
