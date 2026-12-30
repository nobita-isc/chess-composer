/**
 * solve-screen.js
 * Markup of the full-page puzzle screen, shared by solving, reviewing and grading. No behavior.
 */

import { icon } from '../shared/ui-icons.js'
import { banner, button, escapeHtml } from '../shared/ui-parts.js'
import { boardFrame } from '../shared/position-board.js'
import { HINT, scoreText, SOLUTION, totalPoints, wrongMoves } from '../student/puzzle-points.js'

const NUMBERS = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten']
const inWords = (n) => NUMBERS[n] || String(n)
const sentence = (text) => text.charAt(0).toUpperCase() + text.slice(1)

/** "Find mate in two. One move to go." */
export function goalText(puzzle, movesDone) {
  const goal = puzzle.mateIn ? `Find mate in ${inWords(puzzle.mateIn)}.` : `Find the best move${puzzle.movesCount === 1 ? '' : 's'}.`
  const left = puzzle.movesCount - movesDone
  if (left <= 0) return 'Solved.'
  return `${goal} ${sentence(inWords(left))} move${left === 1 ? '' : 's'} to go.`
}

/** @param {Array<{ san: string, reply?: string }>} rows - the player's moves and the answers to them */
export function movesHtml(rows, solved) {
  const done = rows.map((r, i) => `<div class="ct-solve-move ct-solve-move--done"><span>${i + 1}.</span><span>${escapeHtml(r.san)}</span><span>${escapeHtml(r.reply || '')}</span><span>${icon('check', 18)}</span></div>`)
  if (!solved) done.push(`<div class="ct-solve-move"><span>${rows.length + 1}.</span><span>Your move</span><span></span><span></span></div>`)
  return done.join('')
}

/** @param {Array<true|false|null>} results */
export function dotsHtml(results, current) {
  return results.map((r, i) => `<span${i === current ? ' data-now' : r === true ? ' data-right' : r === false ? ' data-wrong' : ''}></span>`).join('')
}

const STATUS_LOOK = { success: 'success', error: 'danger', hint: 'info', solution: 'info' }

export function statusHtml(type, title, text) {
  return banner(STATUS_LOOK[type], title, text)
}

export const gradedCount = (results) => `${results.filter((r) => r !== null).length} of ${results.length}`

function studentsHtml(students, current) {
  if (students.length < 2) return ''
  return `<div class="ct-card ct-solve-wide"><h2 class="ct-h2">Students</h2><div class="ct-solve-students">${students.map((s) =>
    `<button type="button" class="ct-solve-student" data-student="${escapeHtml(s.id)}"${s === current ? ' aria-current="true"' : ''}><span>${escapeHtml(s.name)}</span><span>${gradedCount(s.results)}</span></button>`).join('')}</div></div>`
}

/** Why a puzzle marked correct gives less than 1 point. */
function lessPointsNote(help, wrongs) {
  if (help === SOLUTION) return 'Opened the solution: 0 points, also when marked correct.'
  if (wrongs > 0) return `Played ${wrongMoves(wrongs)}: 0.5 points when correct.`
  return help === HINT ? 'Used a hint: 0.75 points when correct.' : ''
}

function gradeHtml(results, index, student) {
  const note = lessPointsNote(student.help[index], student.wrongs[index])
  const pressed = (value) => ({ 'aria-pressed': String(results[index] === value) })
  return `<div class="ct-card ct-solve-wide" id="epv-grade"><h2 class="ct-h2">Grade ${escapeHtml(student.name)}</h2>
    <div class="ct-solve-grade">${button('Correct', { icon: 'check', size: 44, attrs: { 'data-action': 'grade-correct', ...pressed(true) } })}${button('Wrong', { icon: 'close', size: 44, attrs: { 'data-action': 'grade-wrong', ...pressed(false) } })}</div>
    ${note ? `<div class="ct-note">${note}</div>` : ''}
    <div class="ct-note" id="epv-grade-status">${gradeSummary(student)}</div></div>`
}

export function gradeSummary({ results, help, wrongs }) {
  const count = (value) => results.filter((r) => r === value).length
  return `${count(true)} correct, ${count(false)} wrong, ${count(null)} left: ${scoreText(totalPoints(results, help, wrongs), results.length)}. Keys: C and X.`
}

/**
 * @param {object} view
 * @param {string} view.title
 * @param {string} view.backLabel
 * @param {object} view.puzzle - from convertExercisePuzzle()
 * @param {number} view.index
 * @param {Array} view.results - one entry per puzzle
 * @param {object} [view.student] - { id, name, results, help, wrongs }: who is being graded
 * @param {object[]} [view.students] - everyone being graded
 * @param {Array<{ label: string, icon: string }>} [view.extraActions]
 * @param {string} [view.note] - how points are counted, shown under the buttons
 */
export function solveScreenHtml({ title, backLabel, puzzle, index, results, student, students = [], extraActions = [], note = '' }) {
  const total = results.length
  const about = [puzzle.rating ? `Rated ${puzzle.rating}` : '', ...puzzle.themeNames].filter(Boolean).join(', ')
  return `
    <header class="ct-solve-head">
      <button type="button" class="ct-solve-back" data-action="close">${icon('left', 20)}<span class="ct-on-desktop">${escapeHtml(backLabel)}</span><span class="ct-on-phone">Back</span></button>
      <h1>${escapeHtml(title)}</h1>
      <div class="ct-solve-count"><span class="pv-nav-text">Puzzle ${index + 1} of ${total}</span><span class="ct-solve-dots" aria-hidden="true">${dotsHtml(results, index)}</span></div>
    </header>
    <main class="ct-solve-main">
      <div class="ct-solve-board">${boardFrame('<div class="ct-board-live"><div id="epv-board"></div></div>', puzzle.sideToFind === 'Black')}</div>
      <div class="ct-solve-side">
        <div class="ct-solve-panel">
          <div class="ct-solve-wide ct-solve-task"><div><div class="ct-solve-turn">${puzzle.sideToFind} to move</div><div class="ct-solve-goal" data-goal>${goalText(puzzle, 0)}</div></div>${button('', { icon: 'flip', size: 44, name: 'Flip board', className: 'ct-on-phone', attrs: { 'data-flip': true } })}</div>
          <div class="ct-solve-wide" id="epv-status" role="status" hidden></div>
          <div class="ct-card ct-solve-wide ct-solve-moves"><h2 class="ct-h2">Moves</h2><div id="epv-moves">${movesHtml([], false)}</div></div>
          ${studentsHtml(students, student)}
          ${student ? gradeHtml(results, index, student) : ''}
          ${button('Hint', { icon: 'bulb', size: 44, attrs: { 'data-action': 'hint' } })}
          ${button('Flip board', { icon: 'flip', size: 44, className: 'ct-on-desktop', attrs: { 'data-action': 'flip', 'data-flip': true } })}
          ${button('Solution', { icon: 'eye', size: 44, className: 'ct-solve-solution', attrs: { 'data-action': 'solution' } })}
          <div class="ct-solve-wide ct-solve-nav">${button('Previous', { icon: 'left', size: 44, attrs: { 'data-action': 'prev', disabled: index === 0 } })}${button('Next', { iconEnd: 'right', size: 44, attrs: { 'data-action': 'next', disabled: index === total - 1 } })}</div>
          ${note ? `<div class="ct-note ct-solve-wide ct-point-rules">${escapeHtml(note)}</div>` : ''}
        </div>
        ${extraActions.length ? `<div class="ct-solve-extra">${extraActions.map((a, i) => button(a.label, { icon: a.icon, size: 44, kind: 'quiet', attrs: { 'data-extra': String(i) } })).join('')}</div>` : ''}
        <div class="ct-solve-about">${about ? `<div>${escapeHtml(about)}</div>` : ''}<div class="ct-solve-fen"><code class="pv-fen-text">${escapeHtml(puzzle.fen)}</code>${button('', { icon: 'copy', size: 32, kind: 'quiet', name: 'Copy FEN', attrs: { 'data-action': 'copy-fen' } })}</div></div>
      </div>
    </main>`
}
