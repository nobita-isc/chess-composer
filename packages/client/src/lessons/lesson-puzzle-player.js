/**
 * lesson-puzzle-player.js
 * Full-page puzzle of a lesson: the teacher's hints and explanations per move, with the
 * computer's replies played automatically. Looks like the exercise screen (solve-screen.js).
 */

import { keepTabInside } from '../shared/dialog.js'
import { Chess } from 'chess.js'
import { Chessground } from 'chessground'
import { dotsHtml } from '../exercises/solve-screen.js'
import { getLegalMoves } from '../shared/chess-puzzle-utils.js'
import { boardFrame, setFrameOrientation } from '../shared/position-board.js'
import { icon } from '../shared/ui-icons.js'
import { banner, button, escapeHtml } from '../shared/ui-parts.js'

/**
 * Open an interactive puzzle challenge within the lesson player.
 * @param {object} params
 * @param {object} params.item - lesson_content item with puzzle_fen, puzzle_moves, puzzle_hints, etc.
 * @param {string} params.courseTitle - Course title for header
 * @param {number} params.challengeIndex - 0-based index among puzzle items
 * @param {number} params.totalChallenges - Total puzzle count in this lesson
 * @param {Function} params.onComplete - Called when puzzle is solved
 * @param {Function} params.onClose - Called when back is pressed
 * @param {Function} params.onNext - Called to advance to next puzzle
 * @param {Function} params.onPrev - Called to go to previous puzzle
 */
export function openLessonPuzzlePlayer({
  item, courseTitle, challengeIndex, totalChallenges,
  solvedCount = 0, onComplete, onClose, onNext, onPrev
}) {
  let chess = new Chess()
  let boardInstance = null
  let moveIndex = 0
  let solved = false
  let hintRevealed = false

  // Parse puzzle data
  try { chess = new Chess(item.puzzle_fen) } catch { chess = new Chess() }
  const playerColor = chess.turn()
  const orientation = playerColor === 'b' ? 'black' : 'white'

  // Parse hints/move sequence
  let moveSequence = []
  if (item.puzzle_hints) {
    try {
      const parsed = typeof item.puzzle_hints === 'string' ? JSON.parse(item.puzzle_hints) : item.puzzle_hints
      moveSequence = Array.isArray(parsed) ? parsed : []
    } catch { moveSequence = [] }
  }

  // If no hints structure, parse moves string into basic sequence
  if (moveSequence.length === 0 && item.puzzle_moves) {
    const tokens = item.puzzle_moves.trim().split(/\s+/)
    const tempChess = new Chess(item.puzzle_fen)
    for (let i = 0; i < tokens.length; i++) {
      try {
        const result = tempChess.move(tokens[i])
        if (result) {
          moveSequence.push({ move: result.san, role: i % 2 === 0 ? 'student' : 'computer', hint: '', explanation: '' })
        }
      } catch { break }
    }
  }

  const overlay = document.createElement('div')
  overlay.className = 'pv-overlay ct-solve role-student'
  overlay.setAttribute('role', 'dialog')
  overlay.setAttribute('aria-modal', 'true')
  overlay.setAttribute('aria-label', item.title || courseTitle)
  overlay.tabIndex = -1
  overlay.innerHTML = buildPlayerHTML()
  document.body.appendChild(overlay)
  overlay.focus()

  // The computer's reply may still be waiting when the student leaves.
  const timers = []
  const later = (fn, ms) => timers.push(setTimeout(fn, ms))

  // The lesson below stays open and keeps the page from scrolling.
  const close = () => {
    timers.forEach(clearTimeout)
    document.removeEventListener('keydown', onKey)
    boardInstance?.destroy()
    overlay.remove()
    onClose?.()
  }
  function onKey(e) {
    if (e.key === 'Escape') { e.stopImmediatePropagation(); close() } else keepTabInside(overlay, e)
  }
  document.addEventListener('keydown', onKey)

  // Init board
  const boardEl = overlay.querySelector('#lpp-board')
  boardInstance = Chessground(boardEl, {
    fen: chess.fen(),
    orientation,
    coordinates: false,
    turnColor: playerColor === 'w' ? 'white' : 'black',
    movable: {
      free: false,
      color: playerColor === 'w' ? 'white' : 'black',
      dests: getLegalMoves(chess),
      events: { after: handleStudentMove }
    },
    draggable: { enabled: true, showGhost: true },
    animation: { enabled: true, duration: 200 },
    highlight: { lastMove: true, check: true },
    premovable: { enabled: false }
  })

  // Wire events
  overlay.querySelector('#lpp-back').addEventListener('click', close)
  overlay.querySelector('#lpp-hint-btn')?.addEventListener('click', revealHint)
  overlay.querySelector('#lpp-video-btn')?.addEventListener('click', openVideo)
  overlay.querySelector('#lpp-prev')?.addEventListener('click', () => { close(); onPrev?.() })
  overlay.querySelector('#lpp-next')?.addEventListener('click', () => { close(); onNext?.() })
  overlay.querySelector('#lpp-reset')?.addEventListener('click', resetPuzzle)
  overlay.querySelectorAll('[data-flip]').forEach((btn) => btn.addEventListener('click', () => {
    boardInstance.toggleOrientation()
    setFrameOrientation(overlay, boardInstance.state.orientation === 'black')
  }))

  // ==================== Move Handling ====================

  function handleStudentMove(from, to) {
    const currentMoveData = moveSequence[moveIndex]
    if (!currentMoveData || solved) return

    // Try the move
    const result = chess.move({ from, to, promotion: 'q' })
    if (!result) {
      // Invalid move - reset board
      boardInstance.set({ fen: chess.fen(), turnColor: chess.turn() === 'w' ? 'white' : 'black' })
      boardInstance.state.dom.bounds.clear()
      return
    }

    // Check if correct
    if (result.san === currentMoveData.move) {
      // Correct move
      moveIndex++
      hintRevealed = false
      showFeedback('correct', currentMoveData.explanation || 'Correct!')
      updateBoard()

      // Play computer response after delay
      later(playComputerMoves, 800)
    } else {
      // Wrong move - undo and restore full movable config
      chess.undo()
      boardInstance.set({
        fen: chess.fen(),
        turnColor: chess.turn() === 'w' ? 'white' : 'black',
        movable: {
          free: false,
          color: playerColor === 'w' ? 'white' : 'black',
          dests: getLegalMoves(chess),
          events: { after: handleStudentMove }
        }
      })
      boardInstance.state.dom.bounds.clear()
      showFeedback('wrong', 'Not quite. Try again!')
    }
  }

  function playComputerMoves() {
    if (moveIndex >= moveSequence.length) {
      completePuzzle()
      return
    }

    const nextMove = moveSequence[moveIndex]
    if (nextMove.role !== 'computer') {
      // Student's turn - enable board
      enableStudentMove()
      updateMoveInfo()
      return
    }

    // Computer move
    try {
      const result = chess.move(nextMove.move)
      if (result) {
        moveIndex++
        showFeedback('computer', nextMove.explanation || `Computer plays ${result.san}`)
        updateBoard()

        // Check if more computer moves follow or puzzle is done
        later(() => {
          if (moveIndex >= moveSequence.length) {
            completePuzzle()
          } else if (moveSequence[moveIndex].role === 'computer') {
            playComputerMoves()
          } else {
            enableStudentMove()
            updateMoveInfo()
          }
        }, 600)
      }
    } catch {
      completePuzzle()
    }
  }

  function enableStudentMove() {
    boardInstance.set({
      fen: chess.fen(),
      turnColor: chess.turn() === 'w' ? 'white' : 'black',
      movable: {
        free: false,
        color: playerColor === 'w' ? 'white' : 'black',
        dests: getLegalMoves(chess),
        events: { after: handleStudentMove }
      }
    })
    boardInstance.state.dom.bounds.clear()
  }

  function updateBoard() {
    boardInstance.set({
      fen: chess.fen(),
      lastMove: undefined,
      movable: { dests: new Map() }
    })
    boardInstance.state.dom.bounds.clear()
  }

  function completePuzzle() {
    solved = true
    boardInstance.set({ movable: { dests: new Map() } })
    boardInstance.state.dom.bounds.clear()
    const allDone = (solvedCount + 1) >= totalChallenges
    showFeedback('complete', allDone ? 'That was the last one. Well done!' : 'You found every move.')
    updateProgressBar()
    onComplete?.()
  }

  function resetPuzzle() {
    chess = new Chess(item.puzzle_fen)
    moveIndex = 0
    solved = false
    hintRevealed = false
    boardInstance.set({
      fen: chess.fen(),
      orientation,
      turnColor: playerColor === 'w' ? 'white' : 'black',
      movable: {
        free: false,
        color: playerColor === 'w' ? 'white' : 'black',
        dests: getLegalMoves(chess),
        events: { after: handleStudentMove }
      }
    })
    boardInstance.state.dom.bounds.clear()
    clearFeedback()
    updateMoveInfo()
  }

  // ==================== UI Updates ====================

  function showFeedback(type, message) {
    const feedbackEl = overlay.querySelector('#lpp-feedback')
    if (!feedbackEl || !message) return

    const [kind, title] = { correct: ['success', 'Good move'], wrong: ['danger', 'Not the best move'], computer: ['info', 'Reply'], complete: ['success', 'Puzzle solved'], hint: ['info', 'Hint'] }[type]
    feedbackEl.insertAdjacentHTML('beforeend', banner(kind, title, message))
    feedbackEl.scrollTop = feedbackEl.scrollHeight
  }

  function clearFeedback() {
    const feedbackEl = overlay.querySelector('#lpp-feedback')
    if (feedbackEl) feedbackEl.innerHTML = ''
  }

  function revealHint() {
    if (solved || hintRevealed || moveIndex >= moveSequence.length) return
    const currentMove = moveSequence[moveIndex]
    if (!currentMove?.hint) {
      showFeedback('hint', 'Your teacher left no hint for this move.')
      hintRevealed = true
      return
    }
    hintRevealed = true

    showFeedback('hint', currentMove.hint)
  }

  function openVideo() {
    const url = item.puzzle_video_url
    if (url && /^(https?:\/\/|\/uploads\/)/i.test(url)) window.open(url, '_blank')
  }

  function updateMoveInfo() {
    // Reset hint state for next move (hints are in timeline, no separate element)
    if (hintRevealed) {
      hintRevealed = false
    }
  }

  function updateProgressBar() {
    overlay.querySelector('.ct-solve-dots').innerHTML = progressDots(solvedCount + 1)
    overlay.querySelector('#lpp-next')?.classList.add('ct-btn--primary')
  }

  /** The caller counts solved puzzles, so the first dots are the solved ones. */
  function progressDots(done) {
    return dotsHtml(Array.from({ length: totalChallenges }, (_, i) => (i < done ? true : null)), -1)
  }

  // ==================== HTML ====================

  function buildPlayerHTML() {
    const instruction = item.puzzle_instruction || item.title || 'Solve the puzzle'
    return `
      <header class="ct-solve-head">
        <button type="button" class="ct-solve-back" id="lpp-back">${icon('left', 20)}Back</button>
        <h1>${escapeHtml(courseTitle)}</h1>
        <div class="ct-solve-count"><span>Puzzle ${challengeIndex + 1} of ${totalChallenges}</span><span class="ct-solve-dots" aria-hidden="true">${progressDots(solvedCount)}</span></div>
      </header>
      <main class="ct-solve-main">
        <div class="ct-solve-board">${boardFrame('<div class="ct-board-live"><div id="lpp-board"></div></div>', playerColor === 'b')}</div>
        <div class="ct-solve-side"><div class="ct-solve-panel">
          <div class="ct-solve-wide ct-solve-task"><div><div class="ct-solve-turn">${playerColor === 'w' ? 'White' : 'Black'} to move</div><div class="ct-solve-goal">${escapeHtml(instruction)}</div></div>${button('', { icon: 'flip', size: 44, name: 'Flip board', className: 'ct-on-phone', attrs: { 'data-flip': true } })}</div>
          <div class="ct-solve-wide ct-solve-feedback" id="lpp-feedback" role="log" aria-label="Moves and hints"></div>
          ${button('Hint', { icon: 'bulb', size: 44, attrs: { id: 'lpp-hint-btn' } })}
          ${button('Start over', { icon: 'refresh', size: 44, attrs: { id: 'lpp-reset' } })}
          ${button('Flip board', { icon: 'flip', size: 44, className: 'ct-on-desktop', attrs: { 'data-flip': true } })}
          ${item.puzzle_video_url ? button('Video', { icon: 'video', size: 44, attrs: { id: 'lpp-video-btn' } }) : ''}
          <div class="ct-solve-wide ct-solve-nav">${button('Previous', { icon: 'left', size: 44, attrs: { id: 'lpp-prev', disabled: challengeIndex <= 0 } })}${button('Next', { iconEnd: 'right', size: 44, attrs: { id: 'lpp-next', disabled: challengeIndex >= totalChallenges - 1 } })}</div>
        </div></div>
      </main>`
  }
}
