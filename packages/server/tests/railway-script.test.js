/** scripts/railway.sh with a stand-in for the Railway command line: what it asks Railway to do, and when it stops. */
import { spawnSync } from 'child_process'
import { chmodSync, cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'fs'
import { tmpdir } from 'os'
import path from 'path'
import { fileURLToPath } from 'url'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'

const TUNNEL_PORT = String(56000 + (process.pid % 4000))
const ROOT = fileURLToPath(new URL('../../../', import.meta.url))
let dir, project, log

const command = (name, text) => { const file = path.join(dir, 'bin', name); writeFileSync(file, `#!/usr/bin/env bash\n${text}\n`); chmodSync(file, 0o755) }
const git = (...args) => spawnSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@example.com', ...args], { cwd: project, encoding: 'utf-8' })
const run = (args, { input = '', env = {} } = {}) => {
  const { status, stdout, stderr } = spawnSync('bash', ['scripts/railway.sh', ...args], {
    cwd: project, input, encoding: 'utf-8', env: { ...process.env, PATH: `${dir}/bin:${process.env.PATH}`, PORT: '1', TUNNEL_PORT, DATABASE_URL: '', DATABASE_DRIVER: '', SQLITE_PATH: '', UPLOADS_DIR: '', ...env }
  })
  return { status, output: stdout + stderr, calls: existsSync(log) ? readFileSync(log, 'utf-8').trim().split('\n') : [] }
}

beforeEach(() => {
  dir = mkdtempSync(path.join(tmpdir(), 'chess-railway-'))
  project = path.join(dir, 'project')
  log = path.join(dir, 'calls')
  mkdirSync(path.join(dir, 'bin'))
  mkdirSync(path.join(project, 'packages/server/uploads/courses'), { recursive: true })
  for (const file of ['scripts/railway.sh']) cpSync(path.join(ROOT, file), path.join(project, file))
  writeFileSync(path.join(project, 'package.json'), '{"type":"module"}')
  command('railway', `if [ "$1" = status ]; then echo "Project:         renamed"; echo "Project ID:      \${LINKED-980faaad-86a7-43fa-ae9d-0e2a2ba56ebb}"; echo; echo "Environment:     \${LINKED_ENV-production}"; [ -n "\${LINKED-x}" ]; exit; fi
echo "railway $*" >> "${log}"
case "$*" in
  *set-admin-password*) cat > "${dir}/stdin"; exit \${SSH:-0} ;;
  "config plan"*) exit \${PLAN:-0} ;;
  connect*) sleep 300 & echo $! > "${dir}/child"
    exec node -e 'require("net").createServer().listen(+process.argv[1], "127.0.0.1")' "$5" ;;
  run*) echo "source=$SQLITE_PATH" >> "${log}"; exit \${COPY:-0} ;;
esac`)
  command('docker', 'exit ${DOCKER:-0}')
  command('npm', `echo "npm $*" >> "${log}"; exit \${TESTS:-0}`)
  command('npx', `echo "npx $*" >> "${log}"; exit \${LOCK_FILE:-0}`)
  git('init', '-q', '-b', 'main')
  git('add', '.')
  git('commit', '-qm', 'feat: start')
  git('init', '-q', '--bare', path.join(dir, 'origin'))
  git('remote', 'add', 'origin', path.join(dir, 'origin'))
  git('push', '-q', 'origin', 'main')
})
afterEach(() => rmSync(dir, { recursive: true }))

it.each([['no project', { LINKED: '' }], ['another project', { LINKED: '00000000-86a7-43fa-ae9d-0e2a2ba56ebb' }], ['another environment', { LINKED_ENV: 'staging' }]])('stops when the folder is linked to %s', (_name, env) => {
  expect(run(['admin-password'], { env, input: 'long enough 1\nlong enough 1\n' })).toMatchObject({ status: 1, calls: [], output: expect.stringContaining('railway link') })
})

describe('deploy', () => {
  it('tests, then deploys the server and then the front end', () => {
    const { status, calls } = run(['deploy'])
    expect(status).toBe(0)
    expect(calls).toEqual(['railway config plan --detailed-exit-code', 'npx --yes npm@11 ci --dry-run --ignore-scripts --no-audit --no-fund', 'npm test', 'npm run test:e2e', 'npm run test:e2e:images',
      expect.stringMatching(/^railway up --ci --service api --message [0-9a-f]+ feat: start$/), expect.stringMatching(/^railway up --ci --service web --message [0-9a-f]+ feat: start$/)])
  })

  it.each([
    ['a lock file the image cannot use', { LOCK_FILE: '1' }, ''],
    ['no Docker', { DOCKER: '1' }, ''],
    ['tests that fail', { TESTS: '1' }, ''],
    ['a comparison that fails', { PLAN: '1' }, ''],
    ['a setup that differs and no answer', { PLAN: '2' }, ''],
    ['a setup that differs and a no', { PLAN: '2' }, 'n\n']
  ])('stops at %s', (_name, env, input) => {
    const { status, calls } = run(['deploy'], { env, input })
    expect(status).not.toBe(0)
    expect(calls.join()).not.toContain('railway up')
  })

  it('deploys one service when it is named, and nothing for an unknown name', () => {
    expect(run(['deploy', 'web']).calls.filter((call) => call.includes('railway up'))).toEqual([expect.stringContaining('--service web')])
    expect(run(['deploy', 'postgres'])).toMatchObject({ status: 1, output: expect.stringContaining('Services: api web') })
  })

  it('goes on with a setup that differs after a yes', () => {
    expect(run(['deploy'], { env: { PLAN: '2' }, input: 'y\n' }).calls.at(-1)).toContain('railway up')
  })

  it('stops with changes that are not committed, or commits that are not on main', () => {
    writeFileSync(path.join(project, 'package.json'), '{"a":1}')
    expect(run(['deploy'])).toMatchObject({ status: 1, calls: [], output: expect.stringContaining('not committed') })
    git('commit', '-qam', 'feat: local only')
    expect(run(['deploy'])).toMatchObject({ status: 1, calls: [], output: expect.stringContaining('not the current main') })
  })
})

describe('admin-password', () => {
  it('sends the password to the server without showing or storing it', () => {
    const { status, output, calls } = run(['admin-password'], { input: ' long enough 1\\\n long enough 1\\\n' })
    expect(status).toBe(0)
    expect(readFileSync(path.join(dir, 'stdin'), 'utf-8')).toBe(' long enough 1\\')
    expect(output + calls).not.toContain('long enough')
    expect(calls).toEqual(['railway ssh --service api -- node packages/server/src/cli/set-admin-password.js admin'])
  })

  it('takes another account name, and says when the server refused', () => {
    const input = 'long enough 1\nlong enough 1\n'
    expect(run(['admin-password', 'teacher'], { input }).calls[0]).toMatch(/ teacher$/)
    expect(run(['admin-password'], { input, env: { SSH: '1' } })).toMatchObject({ status: 1, output: expect.stringContaining('was not changed') })
  })

  it('refuses a name that a shell would read as a command', () => {
    expect(run(['admin-password', 'a;id'], { input: 'long enough 1\nlong enough 1\n' })).toMatchObject({ status: 1, calls: [] })
  })

  it.each(['short\nshort\n', 'long enough 1\nlong enough 2\n'])('changes nothing for %j', (input) => {
    expect(run(['admin-password'], { input })).toMatchObject({ status: 1, calls: [] })
  })
})

describe('copy-data', () => {
  const running = (pid) => { try { process.kill(Number(pid), 0); return true } catch { return false } }

  it.each([['0', 0], ['1', 1]])('passes on result %s and closes the tunnel with its ssh process', async (COPY, status) => {
    writeFileSync(path.join(project, '.env'), 'SQLITE_PATH=mine.db\n')
    const { SQLITE_PATH: _unset, ...shell } = process.env
    const result = spawnSync('bash', ['scripts/railway.sh', 'copy-data', '--verify-only'], {
      cwd: project, input: 'y\n', encoding: 'utf-8', env: { ...shell, PATH: `${dir}/bin:${process.env.PATH}`, PORT: '1', TUNNEL_PORT, COPY }
    })
    expect(result.status).toBe(status)
    const calls = readFileSync(log, 'utf-8')
    expect(calls).toContain(`railway run --service postgres --no-local -- node scripts/copy-data-through-tunnel.mjs ${TUNNEL_PORT} --verify-only\nsource=mine.db`)
    const child = readFileSync(path.join(dir, 'child'), 'utf-8')
    await expect.poll(() => running(child), { timeout: 3000 }).toBe(false)
  })

  it.each([
    ['without a yes', {}, '\n', 'Nothing was copied'],
    ['when the local app uses Postgres', { DATABASE_URL: 'postgres://localhost/x' }, 'y\n', 'uses Postgres']
  ])('copies nothing %s', (_name, env, input, text) => {
    expect(run(['copy-data'], { env, input })).toMatchObject({ status: 1, calls: [], output: expect.stringContaining(text) })
  })
})
