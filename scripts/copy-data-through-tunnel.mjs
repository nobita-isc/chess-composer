/** Runs the SQLite to Postgres copy against the local end of a tunnel. `railway run` provides DATABASE_URL. */

const [port, ...options] = process.argv.slice(2)
const url = URL.parse(process.env.DATABASE_URL ?? '')
if (!url) {
  console.error('ERROR: the postgres service has no valid DATABASE_URL') // never print it: it holds the password
  process.exit(2)
}
url.hostname = '127.0.0.1'
url.port = port
process.env.DATABASE_URL = url.href
process.argv = [...process.argv.slice(0, 2), ...options]
await import('../packages/server/src/cli/migrate-to-postgres.js')
