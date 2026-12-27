/**
 * Migration 015: Puzzle search indexes
 * Postgres searches themes in SQL (see puzzle-search.js); SQLite keeps its theme index in memory.
 */

import { driverNameOf } from '../dialect.js'

export async function migrate(db) {
  await db.exec('CREATE INDEX IF NOT EXISTS idx_puzzles_rating_popularity ON puzzles(rating, popularity DESC)')
  if (driverNameOf(db) !== 'postgres') return
  await db.exec("CREATE INDEX IF NOT EXISTS idx_puzzles_themes ON puzzles USING gin (string_to_array(themes, ','))")
  await db.exec('CREATE INDEX IF NOT EXISTS idx_puzzles_random ON puzzles (left(md5(id), 8))')
}
