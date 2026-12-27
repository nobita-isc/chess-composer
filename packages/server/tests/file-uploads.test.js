/** Uploads when files are kept in a folder of the server. */
import { mkdtempSync, readdirSync, readFileSync, rmSync } from 'fs'
import { tmpdir } from 'os'
import path from 'path'
import { Readable } from 'stream'
import { afterAll, expect, it, vi } from 'vitest'
import { uploadCases } from './upload-cases.js'

const holder = vi.hoisted(() => ({ db: null }))
vi.mock('../src/database/SqliteDatabase.js', () => ({ database: new Proxy({}, { get: (_t, key) => (typeof holder.db[key] === 'function' ? holder.db[key].bind(holder.db) : holder.db[key]) }) }))
const root = mkdtempSync(path.join(tmpdir(), 'chess-uploads-'))
vi.stubEnv('UPLOADS_DIR', root)
afterAll(() => { vi.unstubAllEnvs(); rmSync(root, { recursive: true }) })

const { start, put, post, PDF } = await uploadCases(holder, (app, url, options) => app.request(url, options))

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

it('two copies sent at once do not mix', async () => {
  const upload = await start(PDF)
  let release
  const slow = Readable.toWeb(Readable.from((async function* () { yield 'AA'; await new Promise((resolve) => { release = resolve }); yield 'AA' })()))
  const first = put(upload, slow)
  await vi.waitFor(() => expect(readdirSync(path.join(root, 'incoming')).some((name) => name.startsWith('.part-'))).toBe(true))
  expect((await put(upload, 'BBBB')).status).toBe(200)
  const { data } = await post('/content/files', { id: upload.id })
  release()
  await first
  expect(readFileSync(path.join(root, data.file_path.replace('/uploads/', '')), 'utf-8')).toBe('BBBB')
})

it('keeps nothing of an upload whose connection breaks', async () => {
  const before = readdirSync(path.join(root, 'incoming'))
  const broken = new ReadableStream({ pull(controller) { if (controller.desiredSize > 0) controller.enqueue(Buffer.from('%P')); controller.error(new Error('gone')) } })
  expect((await put(await start(PDF), broken)).status).toBe(500)
  expect(readdirSync(path.join(root, 'incoming'))).toEqual(before)
})

it('looks for unfinished uploads at once and every hour', async () => {
  const { fileStore } = await import('../src/files/file-store.js')
  const { sweepUnfinishedUploads } = await import('../src/files/uploads.js')
  const remove = vi.spyOn(fileStore, 'removeUnfinished').mockRejectedValueOnce(new Error('disk')).mockResolvedValue()
  vi.spyOn(console, 'error').mockImplementation(() => {})
  vi.useFakeTimers({ now: new Date('2026-01-02T00:00:00Z') })
  await sweepUnfinishedUploads()
  await vi.advanceTimersByTimeAsync(2 * 3600_000)
  vi.useRealTimers()
  expect(remove.mock.calls.map(([before]) => before.toISOString())).toEqual(['2026-01-01T00:00:00.000Z', '2026-01-01T01:00:00.000Z', '2026-01-01T02:00:00.000Z'])
})
