/**
 * lesson-quiz.js
 * A quiz in the lesson player, one question at a time. Stored form of a question:
 * { question, options: string[], correctIndex, fen? }; `fen` shows a board next to it.
 */

import { positionBoard, boardFrame } from '../shared/position-board.js'
import { banner, button, emptyState, escapeHtml } from '../shared/ui-parts.js'

/** @returns {Array} the questions that can be answered; damaged ones are left out */
export function readQuestions(data) {
  let list = data
  if (typeof data === 'string') {
    try { list = JSON.parse(data) } catch { return [] }
  }
  if (!Array.isArray(list)) return []
  return list.filter((q) => q?.question && Array.isArray(q.options) && Number.isInteger(q.correctIndex) && q.correctIndex >= 0 && q.correctIndex < q.options.length)
}

/**
 * @param {HTMLElement} el
 * @param {object} item - lesson content with quiz_data and title
 * @param {{ onPassed: () => void }} opts - called once every question is answered correctly
 */
export function renderQuiz(el, item, { onPassed }) {
  const questions = readQuestions(item.quiz_data)
  if (!questions.length) {
    el.innerHTML = emptyState(item.title || 'Quiz', 'This quiz has no questions yet.')
    return
  }
  let index = 0

  function show() {
    const q = questions[index]
    const side = q.fen ? (q.fen.split(' ')[1] === 'b' ? 'Black' : 'White') : ''
    const last = index === questions.length - 1
    el.innerHTML = `<div class="ct-lesson-split">
      ${side ? `<div class="ct-lesson-board">${boardFrame(positionBoard(q.fen, { flipped: side === 'Black', label: `${side} to move` }), side === 'Black')}</div>` : ''}
      <form class="ct-quiz">
        <div><div class="ct-eyebrow">Quiz${questions.length > 1 ? `, question ${index + 1} of ${questions.length}` : ''}</div><h1 class="ct-learn-title">${escapeHtml(q.question)}</h1>${side ? `<div class="ct-lesson-lead">${side} to move.</div>` : ''}</div>
        <div class="ct-quiz-options" role="radiogroup" aria-label="Answers">${q.options.map((o, i) => `<label class="ct-quiz-option"><input type="radio" name="answer" value="${i}"><span>${escapeHtml(o)}</span></label>`).join('')}</div>
        <div data-result role="status" hidden></div>
        ${button('Check answer', { kind: 'primary', size: 44, type: 'submit' })}
      </form></div>`
    const form = el.querySelector('form')
    const result = el.querySelector('[data-result]')
    let right = false

    form.addEventListener('change', () => { if (!right) result.hidden = true })
    form.addEventListener('submit', (e) => {
      e.preventDefault()
      if (right) { index += 1; show(); return }
      const picked = form.querySelector('input:checked')
      right = Boolean(picked) && Number(picked.value) === q.correctIndex
      result.hidden = false
      result.innerHTML = right ? banner('success', 'Correct', last ? 'You finished this quiz.' : 'On to the next question.')
        : picked ? banner('danger', 'Not quite', 'Look again and pick another answer.') : banner('info', 'Pick an answer first')
      if (!right) return
      form.querySelectorAll('input').forEach((input) => { input.disabled = true })
      const submit = form.querySelector('[type="submit"]')
      if (last) { submit.hidden = true; onPassed() } else submit.textContent = 'Next question'
    })
  }
  show()
}
