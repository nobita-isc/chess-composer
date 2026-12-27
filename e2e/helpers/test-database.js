/**
 * The database of the browser tests: a fresh SQLite clone, or with E2E_DATABASE_URL a prepared Postgres copy.
 * The tests write to it, so its name must contain "e2e".
 */
import { CLONE_DB, cleanTestDb, seedTestDb } from '../../packages/server/test-utils/seed-test-db.js'

const url = process.env.E2E_DATABASE_URL

if (url && !new URL(url).pathname.includes('e2e')) {
  throw new Error('E2E_DATABASE_URL must name a database with "e2e" in its name: the browser tests write to it.')
}

/** For createDriver(). */
export const testDatabase = url ? { driver: 'postgres', databaseUrl: url } : { driver: 'sqlite', sqlitePath: CLONE_DB }

/** Environment of the test server: never the database of the shell this runs in. */
export const serverEnv = url
  ? { DATABASE_DRIVER: 'postgres', DATABASE_URL: url }
  : { DATABASE_DRIVER: 'sqlite', SQLITE_PATH: CLONE_DB }

export function prepareTestDatabase() {
  if (!url) seedTestDb()
}

export function removeTestDatabase() {
  if (!url) cleanTestDb()
}
