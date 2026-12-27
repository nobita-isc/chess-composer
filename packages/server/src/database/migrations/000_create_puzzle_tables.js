/**
 * Migration 000: Puzzle tables
 * SQLite files get them from scripts/build-sqlite-db-optimized.js; an empty Postgres gets them here.
 */

import { getDialectForDb } from '../dialect.js'

export async function migrate(db) {
  const pk = getDialectForDb(db).autoIncrementPk()
  await db.exec(`
    CREATE TABLE IF NOT EXISTS categories (
      id ${pk},
      name TEXT NOT NULL UNIQUE,
      display_name TEXT NOT NULL,
      icon TEXT,
      display_order INTEGER DEFAULT 0
    )
  `)
  await db.exec(`
    CREATE TABLE IF NOT EXISTS themes (
      id ${pk},
      category_id ${pk.startsWith('BIGSERIAL') ? 'BIGINT' : 'INTEGER'} NOT NULL,
      lichess_tag TEXT NOT NULL UNIQUE,
      display_name TEXT NOT NULL,
      description TEXT,
      display_order INTEGER DEFAULT 0,
      puzzle_count INTEGER DEFAULT 0,
      FOREIGN KEY (category_id) REFERENCES categories(id)
    )
  `)
  await db.exec(`
    CREATE TABLE IF NOT EXISTS puzzles (
      id TEXT PRIMARY KEY,
      fen TEXT NOT NULL,
      moves TEXT NOT NULL,
      rating INTEGER NOT NULL,
      rating_deviation INTEGER DEFAULT 0,
      popularity INTEGER DEFAULT 0,
      nb_plays INTEGER DEFAULT 0,
      themes TEXT NOT NULL,
      game_url TEXT,
      opening_tags TEXT
    )
  `)
}
