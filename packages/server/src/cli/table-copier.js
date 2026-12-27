/** Streams the rows of one table from SQLite to Postgres in batches. Rows that are already there stay. */

import { copyableRows, countSourceRows } from './orphan-filter.js'
import { complete, report } from './progress-reporter.js'

const MAX_PARAMS = 60000 // Postgres allows 65535 in one statement

function insertSql(table, columns, pk, rowCount) {
  const row = `(${columns.map(() => '?').join(', ')})`
  const names = (list) => list.map((c) => `"${c}"`).join(', ')
  return `INSERT INTO "${table}" (${names(columns)}) VALUES ${Array(rowCount).fill(row).join(', ')}
    ON CONFLICT (${names(pk)}) DO NOTHING`
}

/**
 * @param {{ source: import('better-sqlite3').Database, target: object, table: { name: string, pk: string[] },
 *   batchSize: number, dryRun?: boolean }} options
 * @returns {Promise<number>} rows written
 */
export async function copyTable({ source, target, table: { name, pk }, batchSize, dryRun = false }) {
  const { total, orphans } = countSourceRows(source, name)
  const rows = total - orphans
  let inserted = 0
  if (rows > 0) {
    const columns = source.pragma(`table_info("${name}")`).map((c) => c.name)
    const size = Math.min(batchSize, Math.floor(MAX_PARAMS / columns.length))
    let batch = []
    let done = 0
    const flush = async () => {
      if (batch.length === 0) return
      if (!dryRun) {
        const { changes } = await target.run(insertSql(name, columns, pk, batch.length), batch.flatMap((row) => columns.map((c) => row[c])))
        inserted += changes
      }
      done += batch.length
      batch = []
      report(name, done, rows)
    }
    for (const row of source.prepare(`SELECT t0.* FROM "${name}" t0 WHERE ${copyableRows(source, name)}`).iterate()) {
      batch.push(row)
      if (batch.length >= size) await flush()
    }
    await flush()
  }
  complete(name, inserted, total, orphans)
  return inserted
}
