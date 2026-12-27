/** Both production images with Postgres and an S3 server in a Docker network of their own. */
import { execFileSync } from 'child_process'
import { randomBytes } from 'crypto'
import { fileURLToPath } from 'url'

const ROOT = fileURLToPath(new URL('../../', import.meta.url))
const S3_IMAGE = 'chrislusf/seaweedfs@sha256:99e4fa17c0e5e449e75faa67957a6216b4c342f9c5ab868474c25d5f028c3aef' // as in tests.yml
const RUN = process.env.E2E_IMAGES_RUN ??= `chess-images-${process.pid}`
const secret = (process.env.E2E_IMAGES_SECRET ??= randomBytes(24).toString('hex'))

export const PORT = Number(process.env.E2E_IMAGES_PORT) || 3203
export const BASE = `http://127.0.0.1:${PORT}`
export const ADMIN_PASSWORD = `Admin-${secret}`

export const docker = (...args) => execFileSync('docker', args, { cwd: ROOT, encoding: 'utf-8', stdio: ['ignore', 'pipe', 'pipe'] }).trim()
const start = (name, options, image, ...command) => docker('run', '-d', '--label', `chess-images=${RUN}`, '--name', `${RUN}-${name}`, '--network', RUN, ...options, image, ...command)
const env = (values) => Object.entries(values).flatMap(([name, value]) => ['-e', `${name}=${value}`])

async function until(what, works) {
  for (let i = 0; i < 240; i += 1) {
    if (await works()) return
    await new Promise((resolve) => setTimeout(resolve, 250))
  }
  throw new Error(`${what} did not start`)
}
const succeeds = (...args) => { try { docker(...args); return true } catch { return false } }

/** Reached by the front end as "api", like the service on Railway. */
export async function startApi(name) {
  start(name, ['--network-alias', 'api', ...env({
    PORT: 3001, DATABASE_URL: `postgres://postgres:${secret}@db:5432/postgres`, JWT_SECRET: secret,
    FILE_STORE: 'bucket', S3_ENDPOINT: 'http://s3:8333', S3_REGION: 'us-east-1', S3_BUCKET: 'files', S3_ACCESS_KEY: 'check', S3_SECRET_KEY: secret
  })], `${RUN}-api`)
  await until(name, () => succeeds('exec', `${RUN}-${name}`, 'wget', '-qO-', 'http://127.0.0.1:3001/health'))
}
/** Changes the page the way a new version does: other content, and another revision in the service worker's list. */
export const releaseNewPage = (title) => docker('exec', '-u', 'root', `${RUN}-web`, 'sh', '-c',
  `sed -i 's#<title>.*</title>#<title>${title}</title>#' /srv/index.html && sed -i 's#url:"index.html",revision:"[^"]*"#url:"index.html",revision:"next"#' /srv/sw.js && grep -q 'revision:"next"' /srv/sw.js`)
/** In place of the api: ends every connection without an answer, and writes a line for each request. */
export async function startBrokenApi() {
  start('broken', ['--network-alias', 'api'], `${RUN}-api`, 'node', '-e',
    "require('http').createServer((q) => { console.log('request'); q.socket.destroy() }).listen(3001, () => console.log('ready'))")
  await until('the broken api', () => logOf('broken').includes('ready'))
}
export const logOf = (name) => execFileSync('sh', ['-c', 'docker logs "$1" 2>&1', 'sh', `${RUN}-${name}`], { encoding: 'utf-8' })
export const stopApi = (name) => docker('stop', `${RUN}-${name}`)

function removeAll() {
  const ours = docker('ps', '-aq', '--filter', `label=chess-images=${RUN}`).split('\n').filter(Boolean)
  if (ours.length > 0) docker('rm', '-fv', ...ours)
  succeeds('network', 'rm', RUN)
  succeeds('rmi', '-f', `${RUN}-api`, `${RUN}-web`)
}

/** @returns {Promise<() => void>} removes everything again; Playwright calls it after the tests */
export default async function startContainers() {
  try {
    await startAll()
  } catch (error) {
    removeAll()
    throw error
  }
  return removeAll
}

async function startAll() {
  docker('build', '-q', '-f', 'docker/api.Dockerfile', '-t', `${RUN}-api`, '.')
  docker('build', '-q', '-f', 'docker/web.Dockerfile', '-t', `${RUN}-web`, '.')
  docker('network', 'create', RUN)
  start('db', ['--network-alias', 'db', ...env({ POSTGRES_PASSWORD: secret })], 'postgres:18') // as on Railway
  start('s3', ['--network-alias', 's3', ...env({ AWS_ACCESS_KEY_ID: 'check', AWS_SECRET_ACCESS_KEY: secret })], S3_IMAGE, 'server', '-s3', '-dir=/data', '-volume.max=500', '-master.volumeSizeLimitMB=64')
  await until('Postgres', () => succeeds('exec', `${RUN}-db`, 'pg_isready', '-h', '127.0.0.1', '-U', 'postgres'))
  const makeBucket = `import('minio').then(async ({ Client }) => { const c = new Client({ endPoint: 's3', port: 8333, useSSL: false, region: 'us-east-1', accessKey: 'check', secretKey: '${secret}' }); if (!await c.bucketExists('files')) await c.makeBucket('files'); await c.putObject('files', 'ready', 'x') })`
  await until('the S3 server', () => succeeds('run', '--rm', '--network', RUN, `${RUN}-api`, 'node', '-e', makeBucket))
  await startApi('api-1')
  // As scripts/railway.sh does it on Railway.
  execFileSync('docker', ['exec', '-i', `${RUN}-api-1`, 'node', 'packages/server/src/cli/set-admin-password.js', 'admin'], { input: ADMIN_PASSWORD, stdio: ['pipe', 'ignore', 'inherit'] })
  start('web', ['--cap-drop', 'ALL', '--security-opt', 'no-new-privileges', '-p', `127.0.0.1:${PORT}:8080`, ...env({ PORT: 8080, API_UPSTREAM: 'api:3001' })], `${RUN}-web`)
  await until('the front end', () => fetch(`${BASE}/health`).then((r) => r.ok, () => false))
}
