/**
 * Command line of the SQLite to Postgres copy. See --help.
 * Exit codes: 0 = counts match, 1 = counts differ, 2 = could not run.
 * Prints table names and counts only, never row contents or the password of the address.
 */

import path from 'path'
import { fileURLToPath } from 'url'
import { parseArgs } from 'util'
import Database from 'better-sqlite3'
import { UPLOADS_DIR } from '../config/uploads-dir.js'
import { redactUrl, resolveSqlitePath } from '../database/database-config.js'
import { PostgresDriver } from '../database/drivers/postgres-driver.js'
import { copyDatabase } from './copy-database.js'
import { missingUploadFiles } from './missing-upload-files.js'
import { info } from './progress-reporter.js'

const DEFAULT_SOURCE = path.join(path.dirname(fileURLToPath(import.meta.url)), '../../data/puzzles.db')

const HELP = `
Copies the SQLite data to Postgres. The SQLite file is only read.

  npm run db:migrate-to-postgres -w @chess-composer/server -- [options]

  --source-sqlite=<path>  SQLite file (default: SQLITE_PATH, else packages/server/data/puzzles.db)
  --target-url=<url>      Postgres address (default: DATABASE_URL; the variable keeps it out of the shell history)
  --batch-size=<n>        rows per statement (default 5000)
  --table=<name>          one table only
  --verify-only           compare the counts, write nothing
  --dry-run               read everything, write nothing
  --allow-non-empty       go on with an interrupted copy; rows that are already there stay
  --help

Exit codes: 0 = counts match, 1 = counts differ, 2 = could not run
`.trim()

/** Passwords would cross the internet readable. */
function warnWithoutTls(url) {
  const { hostname, searchParams } = new URL(url)
  const local = ['localhost', '127.0.0.1', '[::1]'].includes(hostname)
  if (!local && ['disable', null].includes(searchParams.get('sslmode'))) {
    info('WARNING: this connection is not encrypted. Add ?uselibpqcompat=true&sslmode=require to the address.')
  }
}

function printCounts(counts) {
  console.table(Object.fromEntries(counts.map((c) => [c.table, {
    sqlite: c.sqliteCount, 'without parent': c.orphans, postgres: c.pgCount, match: c.match ? 'yes' : 'NO', 'written now': c.inserted ?? '-'
  }])))
}

async function main() {
  const { values: args } = parseArgs({
    options: {
      'source-sqlite': { type: 'string', default: resolveSqlitePath(process.env.SQLITE_PATH) || DEFAULT_SOURCE },
      'target-url': { type: 'string', default: process.env.DATABASE_URL },
      'batch-size': { type: 'string', default: '5000' },
      table: { type: 'string' },
      'verify-only': { type: 'boolean', default: false },
      'dry-run': { type: 'boolean', default: false },
      'allow-non-empty': { type: 'boolean', default: false },
      help: { type: 'boolean', short: 'h', default: false }
    }
  })
  if (args.help) return console.log(HELP)
  const url = args['target-url']
  if (!url) throw new Error('Set DATABASE_URL or --target-url.')

  const source = new Database(args['source-sqlite'], { readonly: true, fileMustExist: true })
  const target = new PostgresDriver()
  try {
    warnWithoutTls(url)
    info(`From ${args['source-sqlite']}\nTo   ${redactUrl(url)}`)
    await target.connect({ databaseUrl: url })
    const counts = await copyDatabase({
      source, target, table: args.table, batchSize: Math.max(1, parseInt(args['batch-size'], 10) || 5000),
      verifyOnly: args['verify-only'], dryRun: args['dry-run'], allowNonEmpty: args['allow-non-empty']
    })
    if (args['dry-run']) return console.log('Dry run: nothing was written.')

    printCounts(counts)
    if (args['allow-non-empty']) console.log('Rows that were already in Postgres stayed as they were and were not compared with the source.')
    const missing = missingUploadFiles(source, UPLOADS_DIR)
    if (missing.length > 0) console.log(`Files that rows name but ${UPLOADS_DIR} does not hold:\n  ${missing.join('\n  ')}`)
    if (counts.some((c) => !c.match)) {
      console.error('Counts differ.')
      process.exitCode = 1
      return
    }
    console.log('All counts match. A server that already runs on this database needs a restart: it checks the admin password at start.')
  } finally {
    source.close()
    await target.close()
  }
}

main().catch((error) => {
  console.error(`ERROR: ${error.message}`)
  process.exitCode = 2
})
