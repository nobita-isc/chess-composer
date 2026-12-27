/** POST /login stops guessing and tells the person when to try again. */
import bcrypt from 'bcrypt'
import { Hono } from 'hono'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'

const user = { id: 'u1', username: 'mai', password_hash: bcrypt.hashSync('Right-password-1', 4), role: 'student', student_id: 's1' }
const table = vi.hoisted(() => ({ down: false }))
vi.mock('../src/users/UserRepository.js', () => ({
  userRepository: { findByUsername: async (name) => { if (table.down) throw new Error('no database'); return name === 'mai' ? user : null } }
}))

let auth
beforeEach(async () => { vi.resetModules(); auth = (await import('../src/routes/auth.js')).default })
afterEach(() => { table.down = false; vi.unstubAllEnvs(); vi.restoreAllMocks() })

const login = (username, password, { header, cookie, socket = '10.0.0.1' } = {}) => auth.request('/login', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json', ...(header && { 'X-Real-IP': header }), ...(cookie && { Cookie: cookie }) },
  body: JSON.stringify({ username, password })
}, { incoming: { socket: { remoteAddress: socket, remotePort: 1, remoteFamily: 'IPv4' } } })

it.each(['mai', 'nobody'])('refuses the 11th try for %s, even with the right password', async (name) => {
  for (let i = 0; i < 10; i++) expect((await login(name, 'wrong')).status).toBe(401)
  const res = await login(name, 'Right-password-1')
  expect(res.status).toBe(429)
  expect(Number(res.headers.get('Retry-After'))).toBeGreaterThan(890)
  expect(await res.json()).toEqual({ success: false, error: 'Too many attempts. Try again in 15 minutes.' })
})

it('lets people in who type the right password, however often', async () => {
  for (let i = 0; i < 15; i++) expect((await login('mai', 'Right-password-1')).status).toBe(200)
})

it('takes the address from the proxy in production only', async () => {
  for (let i = 0; i < 10; i++) await login('mai', 'wrong', { header: `1.1.1.${i}` })
  expect((await login('mai', 'wrong', { header: '2.2.2.2' })).status).toBe(429) // the header is anybody's to set here
  vi.stubEnv('NODE_ENV', 'production')
  expect((await login('mai', 'wrong', { header: '3.3.3.3' })).status).toBe(401)
  for (let i = 0; i < 9; i++) await login('mai', 'wrong', { header: '3.3.3.3' })
  expect((await login('mai', 'wrong', { header: '3.3.3.3' })).status).toBe(429)
  expect((await login('mai', 'wrong', { header: '4.4.4.4' })).status).toBe(401)
})

it('counts neither errors of the server nor a right password that must be replaced', async () => {
  vi.spyOn(console, 'error').mockImplementation(() => {})
  table.down = true
  for (let i = 0; i < 12; i++) expect((await login('mai', 'Right-password-1')).status).toBe(500)
  table.down = false
  expect((await login('mai', 'Right-password-1')).status).toBe(200)

  const { PUBLIC_PASSWORD } = await import('../src/auth/public-defaults.js')
  const before = user.password_hash
  user.password_hash = bcrypt.hashSync(PUBLIC_PASSWORD, 4)
  vi.stubEnv('NODE_ENV', 'production')
  for (let i = 0; i < 12; i++) expect((await login('mai', PUBLIC_PASSWORD)).status).toBe(401)
  user.password_hash = before
})

it.each([[123, 'x'], ['mai', 123], ['mai', ['x']], ['mai', {}], ['mai', ''], ['', 'x'], ['m'.repeat(101), 'x']])('answers 400 to %j and %j', async (name, password) => {
  expect((await login(name, password)).status).toBe(400)
})

it('checks a password for unknown names too, so the time does not tell them apart', async () => {
  const compare = vi.spyOn(bcrypt, 'compare')
  await login('nobody', 'wrong')
  expect(compare).toHaveBeenCalledTimes(1)
  expect(bcrypt.getRounds(compare.mock.calls[0][1])).toBe(10)
})

it('lets the owner in from a browser used before while others type wrong passwords', async () => {
  const cookie = (await login('mai', 'Right-password-1')).headers.get('Set-Cookie')
  expect(cookie).toMatch(/^known_browser_[0-9a-f]{12}=.*Path=\/api\/auth; HttpOnly; SameSite=Strict$/)
  const known = cookie.split(';')[0]
  for (let i = 0; i < 10; i++) await login('mai', 'wrong')
  expect((await login('mai', 'Right-password-1')).status).toBe(429)
  expect((await login('mai', 'Right-password-1', { cookie: `${known}x` })).status).toBe(429)
  expect((await login('mai', 'Right-password-1', { cookie: known })).status).toBe(200)

  for (let i = 0; i < 10; i++) expect((await login('mai', 'wrong', { cookie: known })).status).toBe(401)
  expect((await login('mai', 'wrong', { cookie: known })).status).toBe(429)
  for (let i = 0; i < 10; i++) await login('an', 'wrong', { cookie: known })
  expect((await login('an', 'wrong', { cookie: known })).status).toBe(429) // no help for another account
})

it('accepts only a browser cookie, and that cookie nowhere else', async () => {
  const response = await login('mai', 'Right-password-1')
  const [name, token] = response.headers.get('Set-Cookie').split(';')[0].split('=')
  const { refresh_token: refreshToken } = (await response.json()).data
  for (let i = 0; i < 10; i++) await login('mai', 'wrong')
  expect((await login('mai', 'Right-password-1', { cookie: `${name}=${refreshToken}` })).status).toBe(429)
  const refresh = (refresh_token) => auth.request('/refresh', { method: 'POST', body: JSON.stringify({ refresh_token }) })
  expect((await refresh(token)).status).toBe(401)
})

it('remembers several accounts on a shared computer, up to 20', async () => {
  const jar = new Map()
  const { rememberBrowser, knownBrowser } = await import('../src/auth/known-browser.js')
  const app = new Hono()
  app.get('/remember/:name', (c) => { rememberBrowser(c, c.req.param('name')); return c.text('') })
  app.get('/known/:name', (c) => c.text(String(Boolean(knownBrowser(c, c.req.param('name'))))))
  const visit = async (url) => {
    const res = await app.request(url, { headers: { Cookie: [...jar].map(([k, v]) => `${k}=${v}`).join('; ') } })
    for (const line of res.headers.getSetCookie()) {
      const [k, v] = line.split(';')[0].split('=')
      if (line.includes('Max-Age=0')) jar.delete(k); else jar.set(k, v)
    }
    return res.text()
  }
  for (const name of ['mai', 'an', 'mai']) await visit(`/remember/${name}`)
  expect([await visit('/known/mai'), await visit('/known/an'), await visit('/known/binh')]).toEqual(['true', 'true', 'false'])
  for (let i = 0; i < 25; i++) await visit(`/remember/user${i}`)
  expect(jar.size).toBe(20)
  expect(await visit('/known/user24')).toBe('true')
})

it.each(['{', 'null', '5', ''])('answers 400 to the body %j', async (body) => {
  expect((await auth.request('/login', { method: 'POST', body })).status).toBe(400)
})

it('sends the cookie over HTTPS only in production', async () => {
  vi.stubEnv('NODE_ENV', 'production')
  expect((await login('mai', 'Right-password-1')).headers.get('Set-Cookie')).toContain('Secure')
})

it.each([
  ['1.2.3.4', '1.2.3.4'], ['::ffff:1.2.3.4', '1.2.3.4'], ['2001:db8:1:2:3:4:5:6', '2001:db8:1:2::/64'],
  ['2001:0db8:0001:0002::9', '2001:db8:1:2::/64'], ['2001:db8::1', '2001:db8:0:0::/64'], ['::1', '0:0:0:0::/64']
])('counts %s as %s', async (address, key) => {
  expect((await import('../src/auth/client-address.js')).addressKey(address)).toBe(key)
})
