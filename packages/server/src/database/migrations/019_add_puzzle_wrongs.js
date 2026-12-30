/**
 * Migration 019: How many wrong moves a student played per puzzle before it was settled
 * Comma-separated numbers, one per puzzle; NULL in rows from before counts as none.
 */

import { addColumnIfNotExists } from '../migration-helpers.js'

export async function migrate(db) {
  await addColumnIfNotExists(db, 'student_exercises', 'puzzle_wrongs', 'TEXT')
}
