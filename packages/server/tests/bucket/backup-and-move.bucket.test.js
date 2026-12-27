/** Files that are deleted, lost, backed up or moved, with real buckets. */
import { once } from 'events'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'fs'
import { createServer } from 'http'
import { tmpdir } from 'os'
import path from 'path'
import { Readable } from 'stream'
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { useMemoryDatabase } from '../memory-database.js'
import { textOf } from '../store-cases.js'
import { newBucket } from './test-bucket.js'

const holder = vi.hoisted(() => ({ db: null }))
vi.mock('../../src/database/SqliteDatabase.js', () => ({ database: new Proxy({}, { get: (_t, key) => (typeof holder.db[key] === 'function' ? holder.db[key].bind(holder.db) : holder.db[key]) }) }))
const { bucketStore } = await import('../../src/files/bucket-store.js')
const { diskStore } = await import('../../src/files/disk-store.js')
const { backUpFiles } = await import('../../src/files/backup-files.js')
const { copyUploads } = await import('../../src/cli/copy-uploads.js')
const { lostFiles, restoreFile } = await import('../../src/cli/restore-file.js')

const KEY = 'videos/1_a.mp4'
const root = mkdtempSync(path.join(tmpdir(), 'chess-move-'))
afterAll(() => rmSync(root, { recursive: true }))
const row = (key, deletedAt = null) => holder.db.run('INSERT INTO stored_files (key, size, created_at, deleted_at) VALUES (?, 1, ?, ?)', [key, '2026-01-01T00:00:00Z', deletedAt])
const state = () => holder.db.query('SELECT key, size, deleted_at FROM stored_files')

let store, backup, storeSettings
beforeEach(async () => {
  await useMemoryDatabase(holder)
  storeSettings = (await newBucket()).settings
  store = bucketStore(storeSettings)
  backup = bucketStore((await newBucket()).settings)
})

describe('a file comes back', () => {
  it('when it was deleted before any copy was made, with its place in the library', async () => {
    await store.put(KEY, Buffer.from('film'))
    await row(KEY, new Date().toISOString())
    const plan = await restoreFile(KEY, { store, backup, apply: false })
    expect(plan).toEqual(['make it available again', 'add it to the video library, with the file name as title'])
    expect((await state())[0].deleted_at).not.toBeNull()
    expect(await restoreFile(KEY, { store, backup, apply: true })).toEqual(plan)
    expect(await state()).toEqual([{ key: KEY, size: 4, deleted_at: null }])
    expect(await holder.db.query('SELECT title, file_path, file_size FROM videos')).toEqual([{ title: '1_a.mp4', file_path: `/uploads/${KEY}`, file_size: 4 }])
    expect(await restoreFile(KEY, { store, backup, apply: true })).toEqual([])
  })

  it('from its copy when it is lost', async () => {
    await store.put('courses/1_a.pdf', Buffer.from('%PDF'))
    await row('courses/1_a.pdf')
    await row('courses/2_deleted.pdf', new Date().toISOString())
    expect(await backUpFiles({ store, backup })).toMatchObject({ copied: 1, removed: 0, problems: [] })
    await store.remove('courses/1_a.pdf')
    expect((await backUpFiles({ store, backup })).problems).toEqual(['courses/1_a.pdf is missing'])
    expect(await lostFiles({ store, backup })).toEqual(['courses/1_a.pdf'])
    expect(await restoreFile('courses/1_a.pdf', { store, backup, apply: true })).toEqual(['copy it back'])
    expect(await textOf(await store.read('courses/1_a.pdf'))).toBe('%PDF')
  })

  it('from its copy when it is damaged, but only when told to', async () => {
    await store.put('courses/1_a.pdf', Buffer.from('%PDX'))
    await backup.put('courses/1_a.pdf', Buffer.from('%PDF'))
    await row('courses/1_a.pdf')
    await expect(restoreFile('courses/1_a.pdf', { store, backup, apply: true })).rejects.toThrow('differ')
    expect(await restoreFile('courses/1_a.pdf', { store, backup, apply: true, fromBackup: true })).toEqual(['copy it back'])
    expect(await textOf(await store.read('courses/1_a.pdf'))).toBe('%PDF')
    await expect(restoreFile('incoming/1_a.mp4', { store, backup, apply: true })).rejects.toThrow('not the name of an uploaded file')
  })

  it('or says that no copy is left', async () => {
    await expect(restoreFile(KEY, { store, backup, apply: true })).rejects.toThrow('no copy is left')
  })
})

describe('moving the files', () => {
  let folder, dir
  beforeEach(async () => {
    dir = mkdtempSync(path.join(root, 'folder-'))
    folder = diskStore(dir)
    await folder.put(KEY, Buffer.from('film'))
    await folder.put('courses/1_a.pdf', Buffer.from('%PDF'))
    await folder.put('answers/answer_1.pdf', Buffer.from('mine'))
  })

  it('copies every file once, and again what was cut off or changed', async () => {
    const all = { copied: 0, same: 3, left: 0, bytes: 12, replaced: [], failed: [], missing: [] }
    expect(await copyUploads({ from: folder, to: store })).toEqual({ ...all, copied: 3, same: 0 })
    expect(await copyUploads({ from: folder, to: store })).toEqual(all)
    await store.put(KEY, Buffer.from('fi'))
    await store.put('courses/1_a.pdf', Buffer.from('%PDX'))
    expect(await copyUploads({ from: folder, to: store })).toEqual({ ...all, copied: 2, same: 1, replaced: [KEY, 'courses/1_a.pdf'] })
    expect(await textOf(await store.read('courses/1_a.pdf'))).toBe('%PDF')
  })

  it('and back, with what was added since', async () => {
    await copyUploads({ from: folder, to: store })
    await store.put('videos/2_new.mp4', Buffer.from('new'))
    expect(await copyUploads({ from: store, to: folder })).toMatchObject({ copied: 1, same: 3, failed: [] })
    expect(await textOf(await folder.read('videos/2_new.mp4'))).toBe('new')
  })

  it('does not replace a file of the folder on the way back', async () => {
    await store.put(KEY, Buffer.from('FILM'))
    expect((await copyUploads({ from: store, to: folder })).failed).toEqual([`${KEY}: The folder has another file of this name; it was not replaced`])
    expect(await textOf(await folder.read(KEY))).toBe('film')
  })

  it('fails when files are not seen: an empty place, a strange name, a known file that is gone', async () => {
    expect((await copyUploads({ from: diskStore(path.join(dir, 'none')), to: store })).failed).toEqual(['No file was found. Is it the right place?'])
    writeFileSync(path.join(dir, 'bai tap (1).pdf'), 'x')
    mkdirSync(path.join(dir, 'courses/sub'))
    await row('videos/2_gone.mp4')
    expect((await copyUploads({ from: folder, to: store })).failed).toEqual([
      'bai tap (1).pdf: not a name of an uploaded file, not copied', 'courses/sub: not a name of an uploaded file, not copied', 'videos/2_gone.mp4: known, but not there'
    ])
  })

  it('names files that the database needs and nobody has', async () => {
    await holder.db.run("INSERT INTO videos (id, title, file_path, created_at, updated_at) VALUES ('v', 'Old', '/uploads/videos/0_old.mp4', 'now', 'now')")
    expect(await copyUploads({ from: folder, to: store })).toMatchObject({ failed: [], missing: ['videos/0_old.mp4'] })
  })

  it('leaves out what was deleted more than 30 days ago', async () => {
    await row(KEY, '2026-01-01T00:00:00Z')
    expect(await copyUploads({ from: folder, to: store, now: Date.parse('2026-02-15') })).toMatchObject({ copied: 2, left: 1 })
    expect(await store.stat(KEY)).toBeNull()
  })

  it('names a file whose copy is not the same, and copies the others', async () => {
    const put = store.put
    store.put = (key, body, opts) => put(key, key === KEY ? Buffer.from('FILM') : body, key === KEY ? {} : opts)
    expect(await copyUploads({ from: folder, to: store })).toMatchObject({ copied: 2, failed: [`${KEY}: The copy is not the same as the file`] })
    writeFileSync(path.join(dir, '.hidden'), 'x')
    expect((await folder.list()).length).toBe(3)
  })
})

describe('a large file', () => {
  const size = 40 * 1024 * 1024
  it('arrives whole', async () => {
    const body = Buffer.alloc(size, 'x')
    await store.put(KEY, Readable.from([body.subarray(0, size / 2), body.subarray(size / 2)]), { size })
    expect(await backUpFiles({ store, backup })).toMatchObject({ copied: 1, problems: [] })
    expect(await backup.stat(KEY)).toEqual({ size })
  })

  it('is sent in one piece', async () => {
    const seen = []
    const server = createServer((req, res) => {
      seen.push([req.method, new URL(req.url, 'http://b').searchParams.has('uploadId'), req.headers['content-length'], req.headers['content-type']])
      req.resume().on('end', () => res.end())
    }).listen(0, '127.0.0.1')
    await once(server, 'listening')
    const other = bucketStore({ ...storeSettings, endpoint: `http://127.0.0.1:${server.address().port}` })
    await other.put(KEY, Readable.from([Buffer.alloc(size)]), { size })
    server.close()
    expect(seen).toEqual([['PUT', false, String(size), 'video/mp4']])
  })

  it('ends in an error when the bucket refuses it', async () => {
    const refusing = bucketStore({ ...storeSettings, secretKey: 'wrong-secret' })
    await expect(refusing.put(KEY, Readable.from([Buffer.alloc(size)]), { size })).rejects.toThrow()
    expect(await store.stat(KEY)).toBeNull()
  })

  it('ends in an error when its source breaks off, and leaves nothing', async () => {
    const cut = Readable.from((async function* () { yield Buffer.alloc(size / 2); throw new Error('aborted') })())
    await expect(store.put(KEY, cut, { size })).rejects.toThrow('aborted')
    expect(await store.stat(KEY)).toBeNull()
  })
})
