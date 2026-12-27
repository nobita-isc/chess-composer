/**
 * Migration 018: A score may be a fraction, because a puzzle solved with a hint counts 0.75
 * SQLite keeps a fraction in an INTEGER column as it is; Postgres needs another type.
 */

import { driverNameOf } from '../dialect.js'

export async function migrate(db) {
  if (driverNameOf(db) !== 'postgres') return
  await db.exec('ALTER TABLE student_exercises ALTER COLUMN score TYPE DOUBLE PRECISION')
}
