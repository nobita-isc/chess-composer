import { describe, it, expect } from 'vitest'
import { exerciseTitle, exerciseTitleWithWeek, gradingBadge, gradingState } from '../src/exercises/exercise-progress-labels.js'

describe('grading state', () => {
  it('counts what is left', () => {
    expect(gradingState({ total_assigned: 4, total_graded: 1 })).toEqual({ assigned: 4, graded: 1, remaining: 3, percent: 25 })
    expect(gradingState({})).toEqual({ assigned: 0, graded: 0, remaining: 0, percent: 0 })
  })
  it('has a badge for none, some and all graded', () => {
    expect(gradingBadge({})).toContain('No students')
    expect(gradingBadge({ total_assigned: 4, total_graded: 1 })).toContain('1 of 4')
    expect(gradingBadge({ total_assigned: 4, total_graded: 4 })).toContain('All graded')
  })
})

describe('exercise title', () => {
  it('uses the week when the name is only the server default', () => {
    expect(exerciseTitle({ name: 'Week of March 16', week_start: '2026-03-16' })).toBe('Week 12')
    expect(exerciseTitleWithWeek({ name: 'Week of March 16', week_start: '2026-03-16' })).toBe('Week 12')
  })
  it('puts the week before a given name', () => {
    expect(exerciseTitleWithWeek({ name: 'Middlegame tactics', week_start: '2026-03-16' })).toBe('Week 12, Middlegame tactics')
  })
})
