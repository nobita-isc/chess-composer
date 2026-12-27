/** A new database in memory with all tables, for tests that replace SqliteDatabase.js by `holder.db`. */
import Database from 'better-sqlite3'
import { vi } from 'vitest'
import { SqliteDriver } from '../src/database/drivers/sqlite-driver.js'
import { runMigrations } from '../src/database/migration-runner.js'

export async function useMemoryDatabase(holder) {
  const log = vi.spyOn(console, 'log').mockImplementation(() => {})
  holder.db = new SqliteDriver()
  holder.db.db = new Database(':memory:')
  await runMigrations(holder.db)
  log.mockRestore()
}
