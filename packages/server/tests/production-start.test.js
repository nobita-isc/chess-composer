/** Production refuses unsafe settings, and never leaves the public default password in place. */
import Database from 'better-sqlite3'
import bcrypt from 'bcrypt'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ensureAdmin, FIRST_ADMIN_ID } from '../src/auth/first-admin.js'
import { authService } from '../src/auth/AuthService.js'
import { PUBLIC_JWT_SECRET, PUBLIC_PASSWORD } from '../src/auth/public-defaults.js'
import { productionProblems } from '../src/config/production-checks.js'
import { getDatabaseConfig } from '../src/database/database-config.js'
import { userRepository } from '../src/users/UserRepository.js'
import { startServer } from '../test-utils/server-process.js'

const GOOD = { NODE_ENV: 'production', DATABASE_DRIVER: '', DATABASE_URL: 'postgres://u:p@db/x', JWT_SECRET: 'x'.repeat(32), ADMIN_PASSWORD: '' }
const withEnv = (extra = {}) => Object.entries({ ...GOOD, ...extra }).forEach(([k, v]) => vi.stubEnv(k, v))
afterEach(() => { vi.unstubAllEnvs(); vi.restoreAllMocks() })

describe('settings', () => {
  it.each([
    ['nothing wrong', {}, []],
    ['no secret', { JWT_SECRET: '' }, ['JWT_SECRET']],
    ['a short secret', { JWT_SECRET: 'x'.repeat(31) }, ['JWT_SECRET']],
    ['the public secret', { JWT_SECRET: PUBLIC_JWT_SECRET }, ['JWT_SECRET']],
    ['a short password', { ADMIN_PASSWORD: 'Short-1' }, ['ADMIN_PASSWORD']],
    ['the public password', { ADMIN_PASSWORD: PUBLIC_PASSWORD }, ['ADMIN_PASSWORD']],
    ['no database', { DATABASE_URL: '' }, ['DATABASE_URL']],
    ['SQLite', { DATABASE_DRIVER: 'sqlite' }, ['DATABASE_URL']]
  ])('%s', (_name, env, expected) => {
    withEnv(env)
    const problems = productionProblems()
    expect(problems.map((p) => p.split(' ')[0])).toEqual(expected)
    for (const secret of [env.JWT_SECRET, env.ADMIN_PASSWORD].filter(Boolean)) expect(problems.join()).not.toContain(secret)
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
  const add = (password) => raw.prepare("INSERT INTO users VALUES ('a', 'admin', ?, 'admin', NULL, '', '')").run(bcrypt.hashSync(password, 4))
  beforeEach(() => {
    vi.spyOn(console, 'log').mockImplementation(() => {})
    raw = new Database(':memory:')
    raw.exec('CREATE TABLE users (id TEXT, username TEXT, password_hash TEXT, role TEXT, student_id TEXT, created_at TEXT, updated_at TEXT)')
    db = { query: async (sql, p = []) => raw.prepare(sql).all(...p), run: async (sql, p = []) => raw.prepare(sql).run(...p) }
  })

  it('is created with the given password; production does not invent one', async () => {
    await expect(ensureAdmin(db, { production: true })).rejects.toThrow('ADMIN_PASSWORD')
    expect(admin()).toBeUndefined()
    await ensureAdmin(db, { production: true, password: NEW })
    expect(admin().id).toBe(FIRST_ADMIN_ID)
    expect(bcrypt.compareSync(NEW, admin().password_hash)).toBe(true)
  })

  it('loses the public default password in production only', async () => {
    add(PUBLIC_PASSWORD)
    await ensureAdmin(db, { production: false })
    expect(bcrypt.compareSync(PUBLIC_PASSWORD, admin().password_hash)).toBe(true)
    await expect(ensureAdmin(db, { production: true })).rejects.toThrow('ADMIN_PASSWORD')
    await ensureAdmin(db, { production: true, password: NEW })
    expect(bcrypt.compareSync(NEW, admin().password_hash)).toBe(true)
  })

  it('keeps a password somebody chose', async () => {
    add('Chosen-by-the-teacher-1')
    const before = admin()
    await ensureAdmin(db, { production: true, password: NEW })
    expect(admin()).toEqual(before)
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
