/** What one student did in one exercise, puzzle by puzzle, and the button that makes the points the grade. */

import { openDialog } from '../shared/dialog.js'
import { showAppConfirm } from '../shared/app-dialogs.js'
import { badge, banner, button, statCard, table } from '../shared/ui-parts.js'
import { outcome, POINT_RULES, pointsOf, readRow, scoreText } from '../student/puzzle-points.js'

const COLUMNS = [{ label: 'Puzzle', width: 22 }, { label: 'Result', width: 40 }, { label: 'Wrong moves', width: 22, end: true }, { label: 'Points', width: 16, end: true }]

/**
 * @param {object} apiClient
 * @param {object} assignment - row with student_name, results and help
 * @param {{ onFinalized: () => void, onGradeByHand: () => void }} handlers
 */
export function showExerciseResults(apiClient, assignment, { onFinalized, onGradeByHand }) {
  const { results, help, wrongs, done, points } = readRow(assignment)
  const graded = assignment.status === 'graded'
  const open = results.length - done
  const differs = graded && Number(assignment.score) !== points
  const { body, footer, close } = openDialog({
    title: `Results: ${assignment.student_name}`, width: 560, zIndex: 50000, // above the list it opens from
    bodyHtml: `
      <div class="ct-grid" style="--min: 140px; --gap: 12px">
        ${statCard('Puzzles done', `${done} of ${results.length}`, open ? `${open} open` : 'All done')}
        ${graded ? statCard('Final score', `${Number(assignment.score) || 0} of ${results.length}`, 'Graded') : statCard('Points so far', `${points} of ${results.length}`, 'Not final yet')}
      </div>
      ${differs ? banner('info', 'The final score differs from the puzzles', `The puzzles give ${scoreText(points, results.length)}. The score was entered by hand, or graded before hints and wrong moves cost points.`) : ''}
      ${table(COLUMNS, results.map((result, i) => {
        const { text, kind, icon } = outcome(result, help[i])
        return { cells: [`Puzzle ${i + 1}`, badge(text, kind, icon), String(wrongs[i]), String(pointsOf(result, help[i], wrongs[i]))] }
      }), { min: 420 })}
      <div class="ct-note">${POINT_RULES}</div>
      <div class="ct-field-error" role="alert" hidden></div>`,
    footerHtml: button('Close', { attrs: { 'data-dialog-close': true } }) +
      button('Grade by hand', { attrs: { 'data-action': 'by-hand' } }) +
      (graded ? '' : button('Finalize score', { kind: 'primary', attrs: { 'data-action': 'finalize' } }))
  })

  footer.querySelector('[data-action="by-hand"]').addEventListener('click', () => { close(); onGradeByHand() })
  const finalize = footer.querySelector('[data-action="finalize"]')
  finalize?.addEventListener('click', async () => {
    finalize.disabled = true
    const error = body.querySelector('.ct-field-error')
    error.hidden = true
    try {
      const sure = !open || await showAppConfirm({
        title: 'Finalize with open puzzles?',
        message: `${open} puzzle${open === 1 ? ' is' : 's are'} still open and count${open === 1 ? 's' : ''} 0. ${assignment.student_name} can no longer earn points in this exercise.`,
        confirmLabel: 'Finalize score', kind: 'primary'
      })
      if (!sure) return
      await apiClient.finalizeExerciseScore(assignment.id)
      close()
      onFinalized()
    } catch (problem) {
      error.textContent = problem.message
      error.hidden = false
    } finally {
      finalize.disabled = false
    }
  })
}
