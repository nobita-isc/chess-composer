/**
 * Migration 016: The uploaded files, wherever they are kept
 * Filled at server start with the files that exist.
 */

import { driverNameOf } from '../dialect.js'

export async function migrate(db) {
  const bytes = driverNameOf(db) === 'postgres' ? 'BIGINT' : 'INTEGER'
  await db.exec(`
    CREATE TABLE IF NOT EXISTS stored_files (
      key TEXT PRIMARY KEY,
      size ${bytes} NOT NULL,
      created_at TEXT NOT NULL,
      deleted_at TEXT
    )
  `)
}
