/** Uploads when files are kept in a folder of the server. */
import { mkdtempSync, readdirSync, rmSync } from 'fs'
import { tmpdir } from 'os'
import path from 'path'
import { afterAll, expect, it, vi } from 'vitest'
import { uploadCases } from './upload-cases.js'

const holder = vi.hoisted(() => ({ db: null }))
vi.mock('../src/database/SqliteDatabase.js', () => ({ database: new Proxy({}, { get: (_t, key) => (typeof holder.db[key] === 'function' ? holder.db[key].bind(holder.db) : holder.db[key]) }) }))
const root = mkdtempSync(path.join(tmpdir(), 'chess-uploads-'))
vi.stubEnv('UPLOADS_DIR', root)
afterAll(() => { vi.unstubAllEnvs(); rmSync(root, { recursive: true }) })

const { start, put, PDF } = await uploadCases(holder, (app, url, options) => app.request(url, options))

it('takes no more than was announced and keeps nothing of it', async () => {
  const before = readdirSync(path.join(root, 'incoming'))
  const response = await put(await start(PDF), '%PDF and more')
  expect([response.status, (await response.json()).error]).toEqual([413, 'The file is larger than announced'])
  expect(readdirSync(path.join(root, 'incoming'))).toEqual(before)
})

it('needs the key, and in time', async () => {
  const upload = await start(PDF)
  expect((await put({ ...upload, url: '/api/file-uploads/content' }, '%PDF')).status).toBe(403)
  vi.useFakeTimers({ toFake: ['Date'], now: Date.now() + 3601_000 })
  const late = await put(upload, '%PDF')
  vi.useRealTimers()
  expect(late.status).toBe(403)
})
