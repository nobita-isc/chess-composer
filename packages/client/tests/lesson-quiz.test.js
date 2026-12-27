// @vitest-environment jsdom
import { describe, it, expect, vi } from 'vitest'
import { readQuestions, renderQuiz } from '../src/lessons/lesson-quiz.js'

const Q = [{ question: 'Fork?', options: ['a', 'b'], correctIndex: 1 }, { question: 'Pin?', options: ['a', 'b'], correctIndex: 0 }]
function open(quiz_data) {
  const el = document.createElement('div')
  const onPassed = vi.fn()
  renderQuiz(el, { title: 'Quiz', quiz_data }, { onPassed })
  return {
    el, onPassed,
    answer: (i) => { el.querySelectorAll('input')[i].checked = true; el.querySelector('form').dispatchEvent(new Event('submit')) },
    submit: () => el.querySelector('form').dispatchEvent(new Event('submit'))
  }
}

describe('lesson quiz', () => {
  it('reads the stored text and drops questions nobody can answer', () => {
    expect(readQuestions(JSON.stringify(Q))).toHaveLength(2)
    expect(readQuestions('not json')).toEqual([])
    expect(readQuestions([{ question: 'x', options: ['a'], correctIndex: 3 }, { question: 'y' }])).toEqual([])
  })
  it('passes only after every question is right', () => {
    const quiz = open(Q)
    quiz.answer(0)
    expect(quiz.el.textContent).toContain('Not quite')
    quiz.answer(1)
    expect(quiz.el.textContent).toContain('Correct')
    expect(quiz.onPassed).not.toHaveBeenCalled()
    quiz.submit()
    expect(quiz.el.textContent).toContain('Pin?')
    quiz.answer(0)
    expect(quiz.onPassed).toHaveBeenCalledOnce()
  })
  it('asks for an answer first', () => {
    const quiz = open(Q)
    quiz.submit()
    expect(quiz.el.textContent).toContain('Pick an answer first')
  })
  it('says so when there are no questions', () => {
    expect(open(null).el.textContent).toContain('no questions yet')
  })
})
