/** The daily round: what is copied, what is removed for good, and what is only reported. */
import { mkdtempSync, rmSync } from 'fs'
import { tmpdir } from 'os'
import path from 'path'
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useMemoryDatabase } from './memory-database.js'

const holder = vi.hoisted(() => ({ db: null }))
vi.mock('../src/database/SqliteDatabase.js', () => ({ database: new Proxy({}, { get: (_t, key) => (typeof holder.db[key] === 'function' ? holder.db[key].bind(holder.db) : holder.db[key]) }) }))
const { backUpFiles, backupStore, planBackup, startDailyBackup } = await import('../src/files/backup-files.js')
const { diskStore } = await import('../src/files/disk-store.js')
const { fileStore } = await import('../src/files/file-store.js')

const NOW = Date.parse('2026-03-01T00:00:00Z')
const daysAgo = (days) => new Date(NOW - days * 24 * 3600_000).toISOString()
const root = mkdtempSync(path.join(tmpdir(), 'chess-backup-'))
afterAll(() => rmSync(root, { recursive: true }))
afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks() })

describe('the plan', () => {
  const file = (key, size = 1) => ({ key, size })
  const plan = (rows, files, backup) => planBackup({ rows: rows.map(([key, deleted_at = null]) => ({ key, deleted_at })), files, backup, now: NOW })
  const nothing = { copy: [], remove: [], problems: [] }

  it('copies new files, known or not', () => {
    expect(plan([['videos/a']], [file('videos/a'), file('videos/b')], [])).toEqual({ ...nothing, copy: [file('videos/a'), file('videos/b')] })
    expect(plan([['videos/a']], [file('videos/a')], [file('videos/a')])).toEqual(nothing)
  })

  it('keeps a deleted file for 30 days, and its copy too', () => {
    expect(plan([['videos/a', daysAgo(29)]], [file('videos/a')], [])).toEqual({ ...nothing, copy: [file('videos/a')] })
    expect(plan([['videos/a', daysAgo(31)]], [file('videos/a')], [file('videos/a')])).toEqual({ ...nothing, remove: ['videos/a'] })
    expect(plan([['videos/a', daysAgo(31)]], [], [])).toEqual(nothing)
  })

  it('never removes the copy of a file that is gone without having been deleted', () => {
    expect(plan([['videos/a']], [], [file('videos/a'), file('videos/b')])).toEqual({ ...nothing, problems: ['videos/a is missing', 'videos/b is missing'] })
  })

  it('does not write over a copy that is not the same', () => {
    expect(plan([['videos/a']], [file('videos/a', 0)], [file('videos/a', 9)])).toEqual({ ...nothing, problems: ['videos/a is not the same as its copy'] })
  })

  it('without a second bucket only removes', () => {
    expect(plan([['videos/a'], ['videos/b', daysAgo(31)]], [file('videos/a'), file('videos/b')], null)).toEqual({ ...nothing, remove: ['videos/b'] })
  })
})

describe('the round', () => {
  let store, backup
  beforeEach(async () => {
    await useMemoryDatabase(holder)
    const dir = mkdtempSync(path.join(root, 'round-'))
    store = diskStore(path.join(dir, 'files'))
    backup = diskStore(path.join(dir, 'backup'))
  })
  const row = (key, deletedAt = null) => holder.db.run('INSERT INTO stored_files (key, size, created_at, deleted_at) VALUES (?, 1, ?, ?)', [key, daysAgo(40), deletedAt])
  const round = (opts) => backUpFiles({ store, backup, now: () => NOW, ...opts })
  const keys = async (of) => (await of.list()).map(({ key }) => key).sort()

  it('copies and removes, and has nothing to do the second time', async () => {
    for (const name of ['new', 'old']) await store.put(`videos/${name}.mp4`, Buffer.from(name))
    await store.put('incoming/half.mp4', Buffer.from('x'))
    await backup.put('videos/old.mp4', Buffer.from('old'))
    await row('videos/new.mp4')
    await row('videos/old.mp4', daysAgo(31))
    expect(await round()).toEqual({ files: 2, copies: 1, copied: 1, removed: 1, problems: [] })
    expect([await keys(store), await keys(backup)]).toEqual([['videos/new.mp4'], ['videos/new.mp4']])
    expect(await round()).toEqual({ files: 1, copies: 1, copied: 0, removed: 0, problems: [] })
  })

  it('does not remove a file that is brought back while others are copied', async () => {
    for (const name of ['new', 'old']) await store.put(`videos/${name}.mp4`, Buffer.from(name))
    await row('videos/old.mp4', daysAgo(31))
    const put = backup.put
    vi.spyOn(backup, 'put').mockImplementation(async (...args) => {
      await holder.db.run('UPDATE stored_files SET deleted_at = NULL')
      return put(...args)
    })
    expect(await round()).toMatchObject({ copied: 1, removed: 0, problems: [] })
    expect(await store.stat('videos/old.mp4')).not.toBeNull()
  })

  it('does not keep a bad copy, and tries again the next time', async () => {
    await store.put('videos/a.mp4', Buffer.from('good'))
    const put = backup.put
    vi.spyOn(backup, 'put').mockImplementationOnce((key) => put(key, Buffer.from('evil')))
    expect((await round()).problems).toEqual(['videos/a.mp4: The copy is not the same as the file'])
    expect(await round()).toMatchObject({ copied: 1, problems: [] })
  })

  it('is not stopped for good by one file that never ends', async () => {
    await store.put('videos/a.mp4', Buffer.from('a'))
    vi.spyOn(backup, 'put').mockImplementation(() => new Promise(() => {}))
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    const result = round()
    while (backup.put.mock.calls.length === 0) await new Promise((resolve) => setImmediate(resolve))
    await vi.advanceTimersByTimeAsync(15 * 60_000)
    expect((await result).problems).toEqual(['videos/a.mp4: It took too long'])
  })

  it('goes on after a file that fails, and stops when the server stops', async () => {
    for (const name of ['a', 'b', 'c']) await store.put(`videos/${name}.mp4`, Buffer.from(name))
    const put = backup.put
    vi.spyOn(backup, 'put').mockImplementation((key, ...rest) => (key === 'videos/a.mp4' ? Promise.reject(new Error('full')) : put(key, ...rest)))
    let asked = 0
    expect(await round({ stopped: () => { asked += 1; return asked > 2 } })).toMatchObject({ copied: 1, removed: 0, problems: ['videos/a.mp4: full'] })
  })

  it('takes one bucket named twice for no backup', () => {
    for (const prefix of ['S3_', 'S3_BACKUP_']) for (const [name, value] of Object.entries({ ENDPOINT: 'https://b.example', BUCKET: 'one', ACCESS_KEY: 'a', SECRET_KEY: 's' })) vi.stubEnv(prefix + name, value)
    expect(backupStore()).toBeNull()
    vi.stubEnv('S3_BACKUP_BUCKET', 'two')
    expect(backupStore()?.kind).toBe('bucket')
    vi.unstubAllEnvs()
  })

  it('comes ten minutes after the start, then daily, until it is ended', async () => {
    vi.useFakeTimers()
    vi.spyOn(console, 'log').mockImplementation(() => {})
    const list = vi.spyOn(fileStore, 'list').mockResolvedValue([])
    const end = startDailyBackup()
    await vi.advanceTimersByTimeAsync(9 * 60_000)
    expect(list).toHaveBeenCalledTimes(0)
    await vi.advanceTimersByTimeAsync(60_000)
    expect(list).toHaveBeenCalledTimes(1)
    await vi.advanceTimersByTimeAsync(24 * 3600_000)
    expect(list).toHaveBeenCalledTimes(2)
    end()
    await vi.advanceTimersByTimeAsync(48 * 3600_000)
    expect(list).toHaveBeenCalledTimes(2)
  })
})
