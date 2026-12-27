/** Files the server sends: uploads in parts, and the built client with the right cache rules. */
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'fs'
import { tmpdir } from 'os'
import path from 'path'
import { Hono } from 'hono'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { serveClient } from '../src/client-files.js'
import { sendStoredFile } from '../src/uploaded-files.js'

let root
const app = new Hono()
beforeAll(() => {
  root = mkdtempSync(path.join(tmpdir(), 'chess-files-'))
  mkdirSync(path.join(root, 'client/assets'), { recursive: true })
  mkdirSync(path.join(root, 'videos'))
  writeFileSync(path.join(root, 'videos/a.mp4'), '0123456789')
  writeFileSync(path.join(root, 'videos/empty.pdf'), '')
  writeFileSync(path.join(root, 'secret.txt'), 'secret')
  for (const file of ['index.html', 'sw.js', 'favicon.svg', 'assets/app-abc123.js']) writeFileSync(path.join(root, 'client', file), file)
  app.get('/uploads/:name', (c) => sendStoredFile(c, path.join(root, 'videos'), c.req.param('name')))
  app.get('/api/known', (c) => c.json({}))
  serveClient(app, path.join(root, 'client'))
  app.notFound((c) => c.json({ error: 'Not found' }, 404))
})
afterAll(() => rmSync(root, { recursive: true }))

describe('a stored file', () => {
  const get = (range, name = 'a.mp4') => app.request(`/uploads/${name}`, { headers: range ? { Range: range } : {} })

  it.each([
    [undefined, 200, '0123456789', null],
    ['bytes=2-4', 206, '234', 'bytes 2-4/10'],
    ['bytes=7-', 206, '789', 'bytes 7-9/10'],
    ['bytes=-2', 206, '89', 'bytes 8-9/10'],
    ['bytes=-99', 206, '0123456789', 'bytes 0-9/10'],
    ['bytes=8-99', 206, '89', 'bytes 8-9/10'],
    ['bytes=10-', 416, '', 'bytes */10'],
    ['bytes=-0', 416, '', 'bytes */10'],
    ['bytes=5-2', 200, '0123456789', null],
    ['bytes=abc', 200, '0123456789', null],
    ['bytes=0-1,4-5', 200, '0123456789', null]
  ])('for range %s: %i', async (range, status, body, contentRange) => {
    const response = await get(range)
    expect([response.status, await response.text(), response.headers.get('content-range')]).toEqual([status, body, contentRange])
    if (status !== 416) expect(response.headers.get('content-length')).toBe(String(body.length))
  })

  it('has its type, may be empty, and is found only inside its folder', async () => {
    expect((await get()).headers.get('content-type')).toBe('video/mp4')
    expect((await get(undefined, 'empty.pdf')).status).toBe(200)
    expect((await get(undefined, 'nope.mp4')).status).toBe(404)
    for (const name of ['..%2Fsecret.txt', '%2E%2E%2Fsecret.txt', '..']) expect(await (await get(undefined, name)).text()).not.toContain('secret')
  })
})

describe('the built client', () => {
  it.each([
    ['/', 'index.html', 'no-cache'],
    ['/sw.js', 'sw.js', 'no-cache'],
    ['/assets/app-abc123.js', 'assets/app-abc123.js', 'public, max-age=31536000, immutable'],
    ['/favicon.svg', 'favicon.svg', 'public, max-age=3600']
  ])('%s', async (url, body, cache) => {
    const response = await app.request(url)
    expect([await response.text(), response.headers.get('cache-control')]).toEqual([body, cache])
  })

  it('leaves unknown API addresses and files outside to the 404', async () => {
    for (const url of ['/api/unknown', '/%2E%2E/secret.txt', '/..%2Fsecret.txt']) {
      const response = await app.request(url)
      expect([response.status, await response.json()], url).toEqual([404, { error: 'Not found' }])
    }
  })

  it('is optional', () => {
    expect(serveClient(new Hono(), path.join(root, 'nothing'))).toBe(false)
  })
})
