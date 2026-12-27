/** Databases for the Postgres tests: each test file makes its own and drops it at the end. */

import pg from 'pg'

const serverUrl = process.env.TEST_DATABASE_URL

async function onServer(sql) {
  const client = new pg.Client({ connectionString: serverUrl })
  await client.connect()
  try {
    await client.query(sql)
  } finally {
    await client.end()
  }
}

/** @returns {Promise<{ url: string, drop: () => Promise<void> }>} an empty database */
export async function createTemporaryDatabase() {
  const name = `chess_test_${process.pid}_${Math.random().toString(36).slice(2, 10)}`
  await onServer(`CREATE DATABASE ${name} TEMPLATE template0`)
  const url = new URL(serverUrl)
  url.pathname = `/${name}`
  return { url: url.href, drop: () => onServer(`DROP DATABASE IF EXISTS ${name} WITH (FORCE)`) }
}

/** Points the shared database object of the app at this Postgres. Import repositories only after this. */
export async function useAsAppDatabase(url) {
  process.env.DATABASE_DRIVER = 'postgres'
  process.env.DATABASE_URL = url
  const { database } = await import('../src/database/SqliteDatabase.js')
  const { runMigrations } = await import('../src/database/migration-runner.js')
  database.initialize()
  await database.initAsync()
  await runMigrations(database)
  return database
}
