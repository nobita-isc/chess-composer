/**
 * exercise-progress-labels.js
 * What the teacher reads about one exercise: how many students are graded, and its name.
 */

import { badge } from '../shared/ui-parts.js'
import { weekNumber } from '../shared/week-format.js'

export function gradingState(exercise) {
  const assigned = Number(exercise.total_assigned) || 0
  const graded = Number(exercise.total_graded) || 0
  return { assigned, graded, remaining: Math.max(0, assigned - graded), percent: assigned ? Math.round((graded / assigned) * 100) : 0 }
}

export function gradingBadge(exercise) {
  const { assigned, graded, remaining } = gradingState(exercise)
  if (!assigned) return badge('No students')
  return remaining ? badge(`${graded} of ${assigned}`, 'warning') : badge('All graded', 'success', 'check')
}

/** The server names an exercise "Week of ..." when the teacher gave no name. */
export function exerciseTitle(exercise) {
  const name = exercise.name || ''
  if (name && !/^Week of /.test(name)) return name
  const week = weekNumber(exercise.week_start)
  return week ? `Week ${week}` : name || exercise.week_label || 'Exercise'
}

/** "Week 12, Middlegame tactics", without repeating the week for unnamed exercises. */
export function exerciseTitleWithWeek(exercise) {
  const title = exerciseTitle(exercise)
  const week = weekNumber(exercise.week_start)
  return week && title !== `Week ${week}` ? `Week ${week}, ${title}` : title
}
