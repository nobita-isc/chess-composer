/** What the front end answers itself, what it passes on, and that a new api takes over without an error. */
import { expect, test } from '@playwright/test'
import { ADMIN_PASSWORD, BASE, logOf, releaseNewPage, startApi, startBrokenApi, stopApi } from './containers.js'

const get = (path, options) => fetch(`${BASE}${path}`, { redirect: 'manual', ...options })
const login = (username, password, headers) => fetch(`${BASE}/api/auth/login`, {
  method: 'POST', headers: { 'Content-Type': 'application/json', ...headers }, body: JSON.stringify({ username, password })
})
const adminHeaders = async () => ({ Authorization: `Bearer ${(await (await login('admin', ADMIN_PASSWORD)).json()).data.access_token}` })

test('the page is always fresh, files with a hash are kept, unknown paths are not found', async () => {
  const page = await get('/')
  const html = await page.text()
  expect([page.status, page.headers.get('content-type'), page.headers.get('cache-control')]).toEqual([200, expect.stringContaining('text/html'), 'no-cache'])
  const asset = /\/assets\/[^"]+\.js/.exec(html)[0]
  const worker = await (await get('/sw.js')).text()
  const workbox = `/${/workbox-[\w]+/.exec(worker)[0]}.js`
  const rules = {}
  for (const path of ['/index.html', '/sw.js', '/registerSW.js', workbox, asset, '/favicon.svg', '/manifest.json']) {
    const response = await get(path)
    expect(response.status, path).toBe(200)
    rules[path] = response.headers.get('cache-control')
  }
  expect(rules).toEqual({
    '/index.html': 'no-cache', '/sw.js': 'no-cache', '/registerSW.js': 'no-cache', [workbox]: 'no-cache',
    [asset]: 'public, max-age=31536000, immutable', '/favicon.svg': 'public, max-age=3600', '/manifest.json': 'public, max-age=3600'
  })
  for (const path of ['/unknown', '/assets/old-1234.js', '/old.html', '/assets/', '/../etc/passwd', '/etc/caddy/Caddyfile']) {
    const response = await get(path)
    expect([path, response.status, response.headers.get('cache-control')]).toEqual([path, 404, null]) // an answer that nobody may keep
  }
  expect((await get(asset, { headers: { 'Accept-Encoding': 'gzip' } })).headers.get('content-encoding')).toBe('gzip')
})

test('each security header is there once, from either side', async () => {
  const names = ['x-content-type-options', 'x-frame-options', 'referrer-policy', 'strict-transport-security']
  const expected = ['nosniff', 'SAMEORIGIN', 'strict-origin-when-cross-origin', 'max-age=31536000']
  for (const path of ['/', '/health', '/api/auth/me']) {
    const { headers } = await get(path)
    expect(names.map((name) => headers.get(name)), path).toEqual(expected)
    expect(headers.get('server'), path).toBeNull()
  }
  expect((await get('/uploads/courses/none.pdf')).headers.get('referrer-policy')).toBe('no-referrer')
})

test('sign-in attempts count by the address Railway names, not by the front end', async () => {
  const statuses = []
  for (let i = 0; i < 11; i += 1) statuses.push((await login('nobody-check', 'x', { 'X-Real-IP': '192.0.2.1' })).status)
  expect(statuses.slice(0, 10).every((status) => status === 401)).toBe(true)
  expect(statuses[10]).toBe(429)
  expect((await login('nobody-check', 'x', { 'X-Real-IP': '198.51.100.7' })).status).toBe(401)
})

test('a lesson file of 100 MB passes whole and opens by a link to the bucket', async () => {
  const headers = await adminHeaders()
  const size = 100 * 1024 * 1024
  const form = new FormData()
  form.append('file', new Blob([new Uint8Array(size)], { type: 'video/mp4' }), 'large.mp4')
  const uploaded = await (await fetch(`${BASE}/api/content/upload`, { method: 'POST', headers, body: form })).json()
  expect(uploaded.data?.file_size, uploaded.error).toBe(size)

  const post = async (path, body) => (await (await fetch(`${BASE}/api${path}`, { method: 'POST', headers: { ...headers, 'Content-Type': 'application/json' }, body: JSON.stringify(body) })).json()).data
  const course = await post('/courses', { title: 'Images' })
  const lesson = await post(`/courses/${course.id}/lessons`, { title: 'One' })
  await post(`/lessons/${lesson.id}/content`, { content_type: 'video', title: 'Clip', video_url: uploaded.data.file_path })
  const { data } = await (await get(`/api/courses/${course.id}/preview`, { headers })).json()
  const response = await get(data.lessons[0].content[0].video_url)
  expect(response.status).toBe(302)
  expect(response.headers.get('location')).toMatch(/^http:\/\/s3:8333\/files\/courses\/.+X-Amz-Signature=/)
  expect((await get(uploaded.data.file_path)).status).toBe(403)

  const { url } = await post('/file-uploads', { kind: 'video', name: 'a.mp4', type: 'video/mp4', size: 5 })
  expect(url).toMatch(/^http:\/\/s3:8333\/files\/incoming\//)
})

test('a browser that has the app cached gets the next version', async ({ page }) => {
  await page.goto('/')
  await page.evaluate(() => navigator.serviceWorker.ready)
  await page.reload()
  releaseNewPage('Next version')
  await expect(async () => {
    const response = await page.reload()
    expect(response.fromServiceWorker()).toBe(true)
    await expect(page).toHaveTitle('Next version', { timeout: 1000 })
  }).toPass({ timeout: 20000 })
})

test('a new api takes over without an error', async () => {
  const statuses = []
  let asking = true
  const keepAsking = async (ask, expected) => {
    while (asking) {
      statuses.push(await ask().then((r) => (r.status === expected ? 'ok' : r.status), (error) => error.message))
      await new Promise((resolve) => setTimeout(resolve, 50))
    }
  }
  const refresh = () => get('/api/auth/refresh', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' })
  const usual = (await refresh()).status
  expect(usual).toBeLessThan(500)
  const asks = Promise.all([keepAsking(() => get('/health'), 200), keepAsking(() => get('/health'), 200), keepAsking(refresh, usual)])
  await startApi('api-2')
  stopApi('api-1')
  await new Promise((resolve) => setTimeout(resolve, 1000))
  stopApi('api-2') // and also when there is none for a moment
  await startApi('api-3')
  await new Promise((resolve) => setTimeout(resolve, 500))
  asking = false
  await asks
  expect(statuses.length).toBeGreaterThan(20)
  expect(statuses.filter((status) => status !== 'ok')).toEqual([])
})

test('a request that breaks the api is sent once, and the log holds no keys', async () => {
  stopApi('api-3') // the last one of the test before
  await startBrokenApi()
  const response = await get('/api/exercises/1/pdf?token=secret-token&key=secret-key&page=2')
  expect(response.status).toBe(502)
  expect(logOf('broken').match(/^request$/gm)).toHaveLength(1)
  expect(logOf('web')).toContain('page=2')
  expect(logOf('web')).not.toMatch(/secret-(token|key)/)
})
