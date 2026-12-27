/** Copies all tables from a SQLite file to Postgres. The source is only read, in one transaction. */

import { FIRST_ADMIN_ID } from '../auth/first-admin.js'
import { runMigrations } from '../database/migration-runner.js'
import { verifyCounts } from './count-verifier.js'
import { hasTable } from './orphan-filter.js'
import { info } from './progress-reporter.js'
import { copyTable } from './table-copier.js'
import { getOrderedTables, getTable, warnAboutUnknownTables } from './table-manifest.js'

/** The target has rows that this copy did not put there. */
export class TargetNotEmptyError extends Error {
  constructor(tables) {
    super(`The Postgres database is not empty: ${tables.map((t) => `${t.name} (${t.count} rows)`).join(', ')}.\n`
      + 'Use --allow-non-empty to go on with an interrupted copy; rows that are already there stay as they are.')
  }
}

/** The account the server makes on its first start stands in the way of the copied one with the same name. */
async function hasOnlyFirstAdmin(target) {
  const users = await target.query('SELECT id FROM users LIMIT 2')
  return users.length === 1 && users[0].id === FIRST_ADMIN_ID
}

const sourceHasAdmin = (source) =>
  hasTable(source, 'users') && Boolean(source.prepare("SELECT 1 FROM users WHERE role = 'admin'").get())

async function refuseFilledTarget(target, tables, ignoreUsers) {
  const filled = []
  for (const { name } of tables) {
    if (name === 'users' && ignoreUsers) continue
    const count = await target.queryScalar(`SELECT COUNT(*) FROM "${name}"`)
    if (count > 0) filled.push({ name, count })
  }
  if (filled.length > 0) throw new TargetNotEmptyError(filled)
}

/** Postgres allows one assignment per student and exercise. Better to stop here than after a long copy. */
function refuseDoubleAssignments(source) {
  if (!hasTable(source, 'student_exercises')) return
  const doubles = source.prepare(`SELECT student_id, exercise_id FROM student_exercises
    GROUP BY student_id, exercise_id HAVING COUNT(*) > 1`).all()
  if (doubles.length > 0) {
    throw new Error(`These exercises are assigned twice to the same student; remove one of each first:\n${doubles.map((d) => `  student ${d.student_id}, exercise ${d.exercise_id}`).join('\n')}`)
  }
}

/** Copied ids do not move the counter that gives out new ones. */
async function resetCounters(target, tables) {
  for (const { name, pk: [pk] } of tables.filter((t) => t.hasSerialPk)) {
    await target.queryOne(
      `SELECT setval(pg_get_serial_sequence('${name}', '${pk}'), COALESCE(MAX("${pk}"), 1), MAX("${pk}") IS NOT NULL) FROM "${name}"`
    )
  }
}

/**
 * @param {{ source: import('better-sqlite3').Database, target: object, table?: string|null, batchSize?: number,
 *   verifyOnly?: boolean, dryRun?: boolean, allowNonEmpty?: boolean }} options - source: opened read-only
 * @returns {Promise<Array<{ table: string, sqliteCount: number, orphans: number, pgCount: number, match: boolean, inserted?: number }>>}
 */
export async function copyDatabase({ source, target, table = null, batchSize = 5000, verifyOnly = false, dryRun = false, allowNonEmpty = false }) {
  const tables = table ? [getTable(table)] : getOrderedTables()
  if (!tables[0]) throw new Error(`Table "${table}" is not in the manifest.`)
  warnAboutUnknownTables(source)

  source.exec('BEGIN') // every table as of the same moment, also while the server writes
  try {
    if (verifyOnly) return await verifyCounts(source, target, tables)

    refuseDoubleAssignments(source)
    if (!dryRun) {
      info('Creating the schema...')
      await runMigrations(target)
      const replaceFirstAdmin = tables.some((t) => t.name === 'users') && sourceHasAdmin(source) && await hasOnlyFirstAdmin(target)
      if (!allowNonEmpty) await refuseFilledTarget(target, tables, replaceFirstAdmin)
      if (replaceFirstAdmin) await target.run('DELETE FROM users WHERE id = ?', [FIRST_ADMIN_ID])
    }

    const inserted = new Map()
    for (const entry of tables) inserted.set(entry.name, await copyTable({ source, target, table: entry, batchSize, dryRun }))
    if (dryRun) return []

    await resetCounters(target, tables)
    await target.exec('ANALYZE') // without it the first theme searches use bad plans
    const counts = await verifyCounts(source, target, tables)
    return counts.map((row) => ({ ...row, inserted: inserted.get(row.table) }))
  } finally {
    source.exec('COMMIT')
  }
}
