/** Compares row counts of the SQLite source and the Postgres target. Never reads row contents. */

import { countSourceRows } from './orphan-filter.js'

/**
 * @param {import('better-sqlite3').Database} source
 * @param {object} target - PostgresDriver
 * @param {Array<{ name: string }>} tables
 * @returns {Promise<Array<{ table: string, sqliteCount: number, orphans: number, pgCount: number, match: boolean }>>}
 */
export async function verifyCounts(source, target, tables) {
  return Promise.all(tables.map(async ({ name }) => {
    const { total, orphans } = countSourceRows(source, name)
    const pgCount = await target.queryScalar(`SELECT COUNT(*) FROM "${name}"`)
    return { table: name, sqliteCount: total, orphans, pgCount, match: total - orphans === pgCount }
  }))
}
