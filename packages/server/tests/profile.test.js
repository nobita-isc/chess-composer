/** The own profile and password, with real routes and a real database: who may change what, and which sessions end. */
import bcrypt from 'bcrypt'
import { Hono } from 'hono'
import jwt from 'jsonwebtoken'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { useMemoryDatabase } from './memory-database.js'
import { jpegOf } from '../test-utils/small-jpeg.js'

const holder = vi.hoisted(() => ({ db: null }))
vi.mock('../src/database/SqliteDatabase.js', () => ({ get database() { return holder.db } }))

const PASSWORD = 'Right-password-1'
const NEW = 'Another-password-2'
const PHOTO = jpegOf(256, 256)
let app, setAdminPassword

beforeEach(async () => {
  vi.resetModules() // a new counter of attempts
  await useMemoryDatabase(holder)
  await holder.db.run("INSERT INTO students (id, name) VALUES ('s1', 'Nguyen Mai')")
  const hash = bcrypt.hashSync(PASSWORD, 4)
  for (const [id, name, role, student] of [['u1', 'mai', 'student', 's1'], ['a1', 'teacher', 'admin', null], ['a2', 'admin', 'admin', null]]) {
    await holder.db.run('INSERT INTO users (id, username, password_hash, role, student_id) VALUES (?, ?, ?, ?, ?)', [id, name, hash, role, student])
  }
  const { authRequired } = await import('../src/middleware/authMiddleware.js')
  app = new Hono()
  app.route('/api/auth', (await import('../src/routes/auth.js')).default)
  app.use('/api/*', authRequired())
  app.route('/api/profile', (await import('../src/routes/profile.js')).default)
  app.route('/api/users', (await import('../src/routes/users.js')).default)
  setAdminPassword = (await import('../src/auth/first-admin.js')).setAdminPassword
})

async function call(tokens, method, path, body) {
  const response = await app.request(`/api${path}`, {
    method, headers: { 'Content-Type': 'application/json', ...(tokens && { Authorization: `Bearer ${tokens.access_token}` }) }, body: body && JSON.stringify(body)
  }, { incoming: { socket: { remoteAddress: '10.0.0.1', remotePort: 1, remoteFamily: 'IPv4' } } })
  return { status: response.status, headers: response.headers, ...await response.json() }
}
const login = async (username, password = PASSWORD) => (await call(null, 'POST', '/auth/login', { username, password })).data
const refresh = async (tokens) => (await call(null, 'POST', '/auth/refresh', { refresh_token: tokens.refresh_token })).status
const changePassword = (tokens, current, next) => call(tokens, 'PUT', '/auth/password', { current_password: current, new_password: next })

describe('name and photo', () => {
  it('belong to the person who is signed in, and need a sign-in', async () => {
    const mai = await login('mai')
    expect((await call(mai, 'GET', '/profile')).data).toEqual({ username: 'mai', role: 'student', display_name: null, avatar: null, student_name: 'Nguyen Mai' })
    await call(mai, 'PUT', '/profile', { display_name: '  Mai  ', id: 'a1', role: 'admin', username: 'x' })
    await call(mai, 'PUT', '/profile/avatar', { image: PHOTO, id: 'a1' })
    expect((await call(mai, 'GET', '/profile')).data).toEqual({ username: 'mai', role: 'student', display_name: 'Mai', avatar: PHOTO, student_name: 'Nguyen Mai' })
    expect((await call(await login('teacher'), 'GET', '/profile')).data).toMatchObject({ display_name: null, avatar: null })
    expect(await holder.db.queryScalar("SELECT name FROM students WHERE id = 's1'")).toBe('Nguyen Mai')
    for (const [method, path] of [['GET', '/profile'], ['PUT', '/profile'], ['PUT', '/profile/avatar'], ['DELETE', '/profile/avatar'], ['PUT', '/auth/password']]) {
      expect((await call(null, method, path)).status, `${method} ${path}`).toBe(401)
    }
  })

  it('can be removed, and show in the list of users', async () => {
    const [mai, teacher] = [await login('mai'), await login('teacher')]
    await call(mai, 'PUT', '/profile', { display_name: 'Mai' })
    await call(mai, 'PUT', '/profile/avatar', { image: PHOTO })
    const listed = async () => (await call(teacher, 'GET', '/users')).data.find((u) => u.id === 'u1')
    expect(await listed()).toMatchObject({ avatar: PHOTO, display_name: 'Mai' })
    expect(await listed()).not.toHaveProperty('token_version')
    expect((await call(mai, 'PUT', '/profile', { display_name: ' ' })).data.display_name).toBeNull()
    expect((await call(mai, 'DELETE', '/profile/avatar')).data.avatar).toBeNull()
  })

  it.each([['x'.repeat(50), 200], ['Nguyễn Thị Mai 👩‍🏫', 200], [null, 200], ['x'.repeat(51), 400], ['a\nb', 400], ['a\u202eb', 400], ['\u200d', 400], ['\u3164', 400], [5, 400], [undefined, 400]])('name %j: %i', async (name, status) => {
    expect((await call(await login('mai'), 'PUT', '/profile', { display_name: name })).status).toBe(status)
  })

  it.each([
    ['another type', PHOTO.replace('jpeg', 'svg+xml')],
    ['bytes that are no JPEG', `data:image/jpeg;base64,${Buffer.from('<svg onload=alert(1)>').toString('base64')}`],
    ['a text after the picture', `${PHOTO}" onerror="x`],
    ['more pixels than a list can show', jpegOf(65535, 65535)],
    ['too many bytes', jpegOf(256, 256, 64 * 1024)],
    ['an address', 'https://example.com/a.jpg'],
    ['no text', { a: 1 }]
  ])('refuses a photo with %s', async (_name, image) => {
    const mai = await login('mai')
    expect((await call(mai, 'PUT', '/profile/avatar', { image })).status).toBe(400)
    expect((await call(mai, 'GET', '/profile')).data.avatar).toBeNull()
  })
})

describe('the password', () => {
  it('changes with the current one, and ends the other sessions only', async () => {
    const [here, phone, other] = [await login('mai'), await login('mai'), await login('teacher')]
    const { status, data } = await changePassword(here, PASSWORD, NEW)
    expect(status).toBe(200)
    expect([await refresh(phone), await refresh(here), await refresh(data), await refresh(other)]).toEqual([401, 401, 200, 200])
    expect(await login('mai')).toBeUndefined()
    expect(await login('mai', NEW)).toBeTruthy()
  })

  it.each([['wrong', NEW, /current password is wrong/], [PASSWORD, 'short', /at least 8/], [PASSWORD, PASSWORD, /same/], [PASSWORD, '', /required/], ['wrong', 'wrong', /current password is wrong/]])('stays with %j and %j', async (current, next, error) => {
    const mai = await login('mai')
    expect(await changePassword(mai, current, next)).toMatchObject({ status: 400, error: expect.stringMatching(error) })
    expect(await refresh(mai)).toBe(200)
    expect(await login('mai')).toBeTruthy()
  })

  it('cannot be guessed with an open session, and right ones that are refused do not count', async () => {
    const mai = await login('mai')
    for (let i = 0; i < 12; i++) expect((await changePassword(mai, PASSWORD, 'short')).status).toBe(400)
    for (let i = 0; i < 10; i++) expect((await changePassword(mai, `wrong-${i}`, NEW)).status).toBe(400)
    const blocked = await changePassword(mai, PASSWORD, NEW)
    expect(blocked.status).toBe(429)
    expect(Number(blocked.headers.get('Retry-After'))).toBeGreaterThan(0)
    expect((await call(null, 'POST', '/auth/login', { username: 'mai', password: PASSWORD })).status).toBe(429)
  })

  it('ends the sessions too when an admin or the command sets it; other changes do not', async () => {
    const [mai, admin, teacher] = [await login('mai'), await login('admin'), await login('teacher')]
    expect((await call(teacher, 'PUT', '/users/u1', { username: 'mai2' })).status).toBe(200)
    expect(await refresh(mai)).toBe(200)
    expect((await call(teacher, 'PUT', '/users/u1', { password: NEW })).status).toBe(200)
    expect(await refresh(mai)).toBe(401)
    await setAdminPassword(holder.db, { password: NEW })
    expect([await refresh(admin), await refresh(teacher)]).toEqual([401, 200])
  })

  it('of an admin needs the current one: not in the list of users', async () => {
    const teacher = await login('teacher')
    expect((await call(teacher, 'PUT', '/users/a1', { password: NEW })).status).toBe(400)
    expect(await login('teacher')).toBeTruthy()
    expect((await call(teacher, 'PUT', '/users/a1', { username: 'teacher2' })).status).toBe(200)
  })

  it('leaves sessions from before versions existed open until it changes', async () => {
    const { JWT_SECRET } = await import('../src/auth/auth-secret.js')
    const old = { refresh_token: jwt.sign({ id: 'u1', username: 'mai', role: 'student', student_id: 's1', type: 'refresh' }, JWT_SECRET, { expiresIn: '7d' }) }
    expect(await refresh(old)).toBe(200)
    await changePassword(await login('mai'), PASSWORD, NEW)
    expect(await refresh(old)).toBe(401)
  })
})
