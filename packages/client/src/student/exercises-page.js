/**
 * exercises-page.js
 * The student's exercises: the one to work on now, then the others by week.
 */

import { convertExercisePuzzle, firstPosition } from '../exercises/exercise-puzzle.js'
import { exerciseTitleWithWeek } from '../exercises/exercise-progress-labels.js'
import { positionBoard } from '../shared/position-board.js'
import { showToast } from '../shared/toast.js'
import { icon } from '../shared/ui-icons.js'
import { badge, button, emptyState, escapeHtml, pageHead, progressCount } from '../shared/ui-parts.js'
import { weekRange } from '../shared/week-format.js'
import { openStudentExercise } from './open-exercise.js'
import { outcome, POINT_RULES, readRow, scoreText } from './puzzle-points.js'
import { isLocked, isPastDeadline, nextOpen } from './solve-progress.js'

const HEAD = pageHead('My exercises', 'Track your exercises and improve your chess skills')

export const assignmentTitle = (a) => exerciseTitleWithWeek({ name: a.exercise_name, week_start: a.week_start })

const solvedCount = (a) => readRow(a).results.filter((r) => r === true).length
const DONE = 'All puzzles done. Your teacher will finalize the score.'
const weekText = (a) => [weekRange(a.week_start, a.week_end, { long: true }), `${a.total_puzzles} puzzle${a.total_puzzles === 1 ? '' : 's'}`].filter(Boolean).join(', ')
const feedback = (a) => (a.notes ? `<div class="ct-feedback"><strong>Feedback:</strong> ${escapeHtml(a.notes)}</div>` : '')

/** "2.75 of 4 points" with one square per puzzle; squares only when each result is known. */
function scoreHtml(a) {
  const { results, help, wrongs } = readRow(a)
  const how = results.map((r, i) => outcome(r, help[i], wrongs[i]))
  const squares = a.puzzle_results
    ? `<span class="ct-score-squares" role="img" aria-label="${how.map(({ text }, i) => `Puzzle ${i + 1}: ${text}`).join('. ')}">${how.map(({ text, icon: name }, i) => `<span title="${text}"${results[i] === true && name !== 'eye' ? ' data-right' : name === 'eye' || results[i] === false ? ' data-wrong' : ''}>${results[i] === null ? '' : icon(name, 14)}</span>`).join('')}</span>`
    : ''
  return `<div class="ct-score"><strong>${scoreText(a.score, a.total_puzzles)}</strong>${squares}</div>`
}

function cardLook(a) {
  const solved = solvedCount(a)
  const { done, results, started } = readRow(a)
  if (a.status === 'graded') return { badge: badge('Graded', 'success', 'check'), body: scoreHtml(a), action: 'Review' }
  if (a.status === 'submitted') {
    return {
      badge: badge('Submitted', 'info'), action: 'View answers', waiting: true,
      body: `<div class="ct-card-note">${solved} of ${a.total_puzzles} solved. Waiting for your teacher’s grade.</div>`
    }
  }
  if (isLocked(a)) {
    const why = isPastDeadline(a) ? 'The deadline has passed.' : 'Your teacher has closed this exercise.'
    return { badge: badge('Closed'), action: 'View answers', body: `<div class="ct-card-note">${solved} of ${a.total_puzzles} solved. ${why}</div>` }
  }
  return { badge: badge('Assigned', 'warning'), action: done === results.length ? 'View answers' : started ? 'Continue solving' : 'Start solving', body: progressCount(solved, a.total_puzzles, 'solved') + (done === results.length ? `<div class="ct-card-note">${DONE}</div>` : '') }
}

function cardHtml(a) {
  const look = cardLook(a)
  return `<div class="ct-card ct-exercise${look.waiting ? ' ct-exercise--waiting' : ''}" data-exercise-id="${escapeHtml(a.exercise_id)}" data-id="${escapeHtml(a.id)}">
    <div class="ct-exercise-text">
      <div class="ct-exercise-head"><h2 class="ct-h2">${escapeHtml(assignmentTitle(a))}</h2>${look.badge}<div class="ct-exercise-week">${escapeHtml(weekText(a))}</div>${look.waiting ? '<div class="ct-exercise-week ct-on-phone">Waiting for your teacher’s grade</div>' : ''}</div>
      ${look.body}${feedback(a)}
    </div>
    ${button(look.action, { size: 44, name: `${look.action}: ${assignmentTitle(a)}` })}
  </div>`
}

function currentHtml(a, puzzles) {
  const { results, started } = readRow(a)
  const solved = solvedCount(a)
  const next = nextOpen(results)
  const puzzle = puzzles?.[Math.max(0, next)]
  const shown = puzzle && convertExercisePuzzle(puzzle, 0)
  const position = shown && firstPosition(shown)
  const nextText = next === -1 ? DONE : `Next up: puzzle ${next + 1}${shown ? `, ${shown.sideToFind} to move` : ''}`
  const action = next === -1 ? 'View answers' : started ? 'Continue solving' : 'Start solving'
  return `<section class="ct-current" data-exercise-id="${escapeHtml(a.exercise_id)}" data-id="${escapeHtml(a.id)}">
    ${position ? `<div class="ct-current-board">${positionBoard(position.fen, { flipped: shown.sideToFind === 'Black', lastMove: position.lastMove, label: `Next puzzle, ${shown.sideToFind} to move` })}</div>` : ''}
    <div class="ct-current-text">
      <div class="ct-current-title"><div>${badge('Assigned', 'warning')}</div><div class="ct-current-name">${escapeHtml(assignmentTitle(a))}</div><div class="ct-current-next ct-on-desktop">${nextText}</div><div class="ct-exercise-week ct-on-phone">${escapeHtml(weekText(a))}</div></div>
      ${progressCount(solved, a.total_puzzles, 'solved')}${feedback(a)}
      <div class="ct-current-action">${button(action, { kind: 'primary', size: 44, iconEnd: 'right' })}</div>
      ${next === -1 ? '' : `<div class="ct-note ct-point-rules">${POINT_RULES}</div>`}
    </div>
  </section>`
}

/** @param {HTMLElement} content */
export async function renderExercisesPage(content, apiClient, { studentId }) {
  const assignments = (await apiClient.getStudentExercises(studentId)) || []
  if (!assignments.length) {
    content.innerHTML = HEAD + emptyState('No exercises yet', 'Your teacher will assign exercises for you to solve.')
    return
  }
  assignments.sort((a, b) => (b.week_start || '').localeCompare(a.week_start || ''))
  // Unfinished work first; a finished exercise stays on top only when nothing else is open.
  const open = assignments.filter((a) => !isLocked(a))
  const current = open.find((a) => nextOpen(readRow(a).results) !== -1) || open[0]
  // The page is useful without the board, so a failed load only leaves the picture out.
  const puzzles = current && (await apiClient.getExercise(current.exercise_id).catch(() => null))?.puzzles
  const others = assignments.filter((a) => a !== current)

  content.innerHTML = `${HEAD}${current ? currentHtml(current, puzzles) : ''}
    ${others.length ? `<div class="ct-stack ct-exercise-list"><h2 class="ct-h2 ct-on-desktop">${current ? 'Earlier weeks' : 'All exercises'}</h2>${others.map(cardHtml).join('')}</div>` : ''}`

  let opening = false
  content.querySelectorAll('[data-exercise-id]').forEach((card) => card.addEventListener('click', async () => {
    if (opening) return
    opening = true
    try {
      await openStudentExercise(apiClient, assignments.find((a) => String(a.id) === card.dataset.id), {
        onClose: () => { if (content.isConnected) renderExercisesPage(content, apiClient, { studentId }).catch((error) => showToast(error.message, 'error')) }
      })
    } catch (error) {
      showToast(error.message, 'error')
    } finally {
      opening = false
    }
  }))
}
