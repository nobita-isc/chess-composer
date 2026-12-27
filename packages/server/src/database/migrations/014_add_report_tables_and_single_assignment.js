/**
 * Migration 014: Report tables, and one assignment per student and exercise
 * The report tables were created at server start before; existing ones stay as they are.
 */

import { driverNameOf, getDialectForDb } from '../dialect.js'

export async function migrate(db) {
  const milliseconds = driverNameOf(db) === 'postgres' ? 'BIGINT' : 'INTEGER' // Date.now() is too big for INT4
  await db.exec(`
    CREATE TABLE IF NOT EXISTS puzzle_reports (
      id ${getDialectForDb(db).autoIncrementPk()},
      puzzle_id TEXT NOT NULL,
      reason TEXT NOT NULL,
      notes TEXT,
      dismissed INTEGER DEFAULT 0,
      reported_at ${milliseconds} NOT NULL
    )
  `)
  await db.exec(`
    CREATE TABLE IF NOT EXISTS puzzle_modifications (
      puzzle_id TEXT PRIMARY KEY,
      blocked INTEGER DEFAULT 0,
      modified_fen TEXT,
      modified_at ${milliseconds} NOT NULL
    )
  `)
  await db.exec('CREATE INDEX IF NOT EXISTS idx_reports_puzzle ON puzzle_reports(puzzle_id)')
  await db.exec('CREATE INDEX IF NOT EXISTS idx_mods_blocked ON puzzle_modifications(blocked)')

  const double = await db.queryOne(
    'SELECT student_id FROM student_exercises GROUP BY student_id, exercise_id HAVING COUNT(*) > 1 LIMIT 1'
  )
  if (double) {
    console.warn('   Some exercises are assigned twice to the same student: the rule against it was not added')
    return
  }
  await db.exec('CREATE UNIQUE INDEX IF NOT EXISTS idx_student_exercises_once ON student_exercises(student_id, exercise_id)')
}
