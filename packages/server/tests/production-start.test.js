/** Production refuses unsafe settings, and never leaves the public default password in place. */
import Database from 'better-sqlite3'
import bcrypt from 'bcrypt'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ensureAdmin, FIRST_ADMIN_ID, setAdminPassword } from '../src/auth/first-admin.js'
import { authService } from '../src/auth/AuthService.js'
import { PUBLIC_JWT_SECRET, PUBLIC_PASSWORD } from '../src/auth/public-defaults.js'
import { productionProblems } from '../src/config/production-checks.js'
import { getDatabaseConfig } from '../src/database/database-config.js'
import { userRepository } from '../src/users/UserRepository.js'
import { startServer } from '../test-utils/server-process.js'

const GOOD = { NODE_ENV: 'production', DATABASE_DRIVER: '', DATABASE_URL: 'postgres://u:p@db/x', JWT_SECRET: 'x'.repeat(32) }
const withEnv = (extra = {}) => Object.entries({ ...GOOD, ...extra }).forEach(([k, v]) => vi.stubEnv(k, v))
afterEach(() => { vi.unstubAllEnvs(); vi.restoreAllMocks() })

describe('settings', () => {
  it.each([
    ['nothing wrong', {}, []],
    ['no secret', { JWT_SECRET: '' }, ['JWT_SECRET']],
    ['a short secret', { JWT_SECRET: 'x'.repeat(31) }, ['JWT_SECRET']],
    ['the public secret', { JWT_SECRET: PUBLIC_JWT_SECRET }, ['JWT_SECRET']],
    ['no database', { DATABASE_URL: '' }, ['DATABASE_URL']],
    ['SQLite', { DATABASE_DRIVER: 'sqlite' }, ['DATABASE_URL']]
  ])('%s', (_name, env, expected) => {
    withEnv(env)
    const problems = productionProblems()
    expect(problems.map((p) => p.split(' ')[0])).toEqual(expected)
    if (env.JWT_SECRET) expect(problems.join()).not.toContain(env.JWT_SECRET)
  })

  it('stop the real server before it opens a database', async () => {
    const server = await startServer({ NODE_ENV: 'production', DATABASE_URL: 'postgres://u:hidden@127.0.0.1:1/x' })
    expect(await server.exited).toBe(1)
    expect(server.output()).toMatch(/JWT_SECRET/)
    expect(server.output()).not.toMatch(/Initializing database|hidden/)
  })

  it('choose the database: the address alone means Postgres, an explicit driver wins', () => {
    withEnv()
    expect(getDatabaseConfig().driver).toBe('postgres')
    withEnv({ DATABASE_DRIVER: 'sqlite' })
    expect(getDatabaseConfig().driver).toBe('sqlite')
    withEnv({ DATABASE_URL: '' })
    expect(getDatabaseConfig().driver).toBe('sqlite')
  })
})

describe('the first admin', () => {
  let raw, db
  const NEW = 'A-long-new-password-1'
  const admin = () => raw.prepare("SELECT * FROM users WHERE role = 'admin'").get()
  const add = (password) => raw.prepare("INSERT INTO users (id, username, password_hash, role, student_id, created_at, updated_at) VALUES ('a', 'admin', ?, 'admin', NULL, '', '')").run(bcrypt.hashSync(password, 4))
  beforeEach(() => {
    vi.spyOn(console, 'log').mockImplementation(() => {})
    raw = new Database(':memory:')
    raw.exec('CREATE TABLE users (id TEXT, username TEXT, password_hash TEXT, role TEXT, student_id TEXT, created_at TEXT, updated_at TEXT, token_version INTEGER DEFAULT 0)')
    db = { query: async (sql, p = []) => raw.prepare(sql).all(...p), queryOne: async (sql, p = []) => raw.prepare(sql).get(...p), run: async (sql, p = []) => raw.prepare(sql).run(...p) }
  })

  it('is not made up in production, and a password in the settings is not used', async () => {
    vi.stubEnv('ADMIN_PASSWORD', NEW)
    expect(await ensureAdmin(db, { production: true })).toMatch(/no admin account/)
    expect(admin()).toBeUndefined()
    add(PUBLIC_PASSWORD)
    const before = admin()
    expect(await ensureAdmin(db, { production: true })).toMatch(/public default password/)
    expect(admin()).toEqual(before)
  })

  it('gets the public default password in development', async () => {
    expect(await ensureAdmin(db, { production: false })).toBeNull()
    expect(bcrypt.compareSync(PUBLIC_PASSWORD, admin().password_hash)).toBe(true)
  })

  it('is made once by hand, and its password can be replaced', async () => {
    expect(await setAdminPassword(db, { password: NEW })).toBe('created')
    expect(admin()).toMatchObject({ id: FIRST_ADMIN_ID, username: 'admin' })
    expect(await setAdminPassword(db, { password: `${NEW}-again` })).toBe('changed')
    expect(bcrypt.compareSync(`${NEW}-again`, admin().password_hash)).toBe(true)
    expect(await ensureAdmin(db, { production: true })).toBeNull()
  })

  it('keeps its password when the new one is weak or the name is wrong', async () => {
    add(NEW)
    raw.prepare("INSERT INTO users (id, username, password_hash, role, student_id, created_at, updated_at) VALUES ('s', 'mai', 'hash', 'student', 's1', '', '')").run()
    const before = raw.prepare('SELECT * FROM users').all()
    for (const password of ['', 'Short-1', 'no-capital-letter-1', PUBLIC_PASSWORD]) await expect(setAdminPassword(db, { password })).rejects.toThrow()
    await expect(setAdminPassword(db, { username: 'mai', password: NEW })).rejects.toThrow('not an admin')
    await expect(setAdminPassword(db, { username: 'amdin', password: NEW })).rejects.toThrow('Admins: admin')
    expect(raw.prepare('SELECT * FROM users').all()).toEqual(before)
  })
})

describe('an installation that lost its last admin', () => {
  const PASSWORD = 'A-long-new-password-1'
  let raw, db
  beforeEach(() => {
    raw = new Database(':memory:')
    raw.exec('CREATE TABLE users (id TEXT PRIMARY KEY, username TEXT UNIQUE, password_hash TEXT, role TEXT, student_id TEXT, created_at TEXT, updated_at TEXT, token_version INTEGER DEFAULT 0)')
    db = { query: async (sql, p = []) => raw.prepare(sql).all(...p), queryOne: async (sql, p = []) => raw.prepare(sql).get(...p), run: async (sql, p = []) => raw.prepare(sql).run(...p) }
  })
  const admins = () => raw.prepare("SELECT username, student_id FROM users WHERE role = 'admin'").all()

  it.each(['admin', 'renamed'])('gets "admin" back when the first account is now the student "%s"', async (name) => {
    raw.prepare("INSERT INTO users (id, username, password_hash, role, student_id, created_at, updated_at) VALUES (?, ?, 'hash', 'student', 's1', '', '')").run(FIRST_ADMIN_ID, name)
    await setAdminPassword(db, { password: PASSWORD })
    expect(admins()).toEqual([{ username: 'admin', student_id: null }])
  })

  it('makes no account with a mistyped name', async () => {
    await expect(setAdminPassword(db, { username: 'amdin', password: PASSWORD })).rejects.toThrow('called "admin"')
    expect(admins()).toEqual([])
  })
})

describe('the public default password', () => {
  it('opens no account in production, and still works in development', async () => {
    const user = { id: 's', username: 'mai', role: 'student', student_id: 's1', password_hash: bcrypt.hashSync(PUBLIC_PASSWORD, 4) }
    vi.spyOn(userRepository, 'findByUsername').mockResolvedValue(user)
    expect((await authService.login('mai', PUBLIC_PASSWORD)).success).toBe(true)
    withEnv()
    expect(await authService.login('mai', PUBLIC_PASSWORD)).toMatchObject({ success: false, error: expect.stringMatching(/teacher/) })
    expect((await authService.login('mai', 'wrong')).error).not.toMatch(/teacher/) // says nothing to a guesser
    // bcrypt repeats its input with a zero byte between, so this text has the same hash
    const twin = `${PUBLIC_PASSWORD}\0${PUBLIC_PASSWORD}`
    expect((await authService.login('mai', twin)).success).toBe(false)
    expect(authService.validatePassword(twin).valid).toBe(false)
    expect(authService.validatePassword(PUBLIC_PASSWORD).valid).toBe(false)
  })
})
