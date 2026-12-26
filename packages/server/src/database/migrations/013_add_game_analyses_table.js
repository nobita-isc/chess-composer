/**
 * Migration 013: Add game_analyses table for the Game Analysis feature.
 * Stores uploaded PGN games per user plus the cached engine analysis (computed client-side).
 * No engine runs on the server — analysis_json is produced in the browser and persisted here.
 */

export async function migrate(db) {
  await db.exec(`
    CREATE TABLE IF NOT EXISTS game_analyses (
      id TEXT PRIMARY KEY,
      owner_user_id TEXT NOT NULL,
      title TEXT NOT NULL DEFAULT '',
      white TEXT DEFAULT '',
      black TEXT DEFAULT '',
      result TEXT DEFAULT '',
      eco TEXT DEFAULT '',
      pgn TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'pending',
      engine TEXT,
      depth INTEGER,
      accuracy_white REAL,
      accuracy_black REAL,
      analysis_json TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    )
  `)
  await db.exec(
    `CREATE INDEX IF NOT EXISTS idx_game_analyses_owner ON game_analyses(owner_user_id, created_at)`
  )
  console.log('   Created game_analyses table + owner index')
}

export async function rollback(db) {
  await db.exec('DROP TABLE IF EXISTS game_analyses')
}
