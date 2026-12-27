/** An upload in its three steps through the real routes, for a folder and for a bucket. */
import Database from 'better-sqlite3'
import { Hono } from 'hono'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { SqliteDriver } from '../src/database/drivers/sqlite-driver.js'
import { runMigrations } from '../src/database/migration-runner.js'
import { textOf } from './store-cases.js'

/**
 * @param {{ db: object }} holder - its db is the database of the routes
 * @param {(app: object, url: string, options: object) => Promise<Response>} send - PUT of the file to its address
 */
export async function uploadCases(holder, send) {
  const { default: fileUploads, uploadContent } = await import('../src/routes/file-uploads.js')
  const { default: videos } = await import('../src/routes/videos.js')
  const { default: lessonContent } = await import('../src/routes/lesson-content.js')
  const { fileStore } = await import('../src/files/file-store.js')

  const appFor = (role) => {
    const app = new Hono()
    app.put('/api/file-uploads/content', uploadContent)
    app.use('*', async (c, next) => { c.set('user', { id: 'u', role }); await next() })
    app.route('/api/file-uploads', fileUploads)
    app.route('/api/videos', videos)
    app.route('/api', lessonContent)
    return app
  }
  const post = async (path, body, role = 'admin') => {
    const response = await appFor(role).request(`/api${path}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
    return { status: response.status, ...(await response.json()) }
  }
  const VIDEO = { kind: 'video', name: 'My clip.mp4', type: 'video/mp4', size: 10 }
  const PDF = { kind: 'lesson', name: 'Sheet.PDF', type: '', size: 4 }
  const start = async (wanted) => (await post('/file-uploads', wanted)).data
  const put = ({ url, headers }, body) => send(appFor(null), url, { method: 'PUT', headers, body, duplex: 'half' })

  beforeEach(async () => {
    vi.spyOn(console, 'log').mockImplementation(() => {})
    holder.db = new SqliteDriver()
    holder.db.db = new Database(':memory:')
    await runMigrations(holder.db)
  })

  describe('an upload', () => {
    it('becomes a video of the library, once, also when the answer is asked for again', async () => {
      const upload = await start(VIDEO)
      expect((await put(upload, '0123456789')).ok).toBe(true)
      const [first, second] = await Promise.all([post('/videos', { id: upload.id, folder: '/../Traps' }), post('/videos', { id: upload.id })])
      expect([first.status, second.status]).toEqual([201, 201])
      expect(second.data.id).toBe(first.data.id)
      expect(first.data).toMatchObject({ title: 'My clip.mp4', file_size: 10, mime_type: 'video/mp4', folder: 'Traps', url: first.data.file_path })
      const key = first.data.file_path.replace('/uploads/', '')
      expect(await fileStore.stat(key)).toEqual({ size: 10 })
      expect(await fileStore.stat(key.replace('videos', 'incoming'))).toBeNull()
      expect(await holder.db.query('SELECT key, size FROM stored_files')).toEqual([{ key, size: 10 }])
    })

    it('becomes a lesson file, also when asked twice at once', async () => {
      const upload = await start(PDF)
      await put(upload, '%PDF')
      const [{ status, data }, second] = await Promise.all([post('/content/files', { id: upload.id }), post('/content/files', { id: upload.id })])
      expect([second.status, second.data]).toEqual([201, data])
      expect([status, data]).toEqual([201, { file_path: expect.stringMatching(/^\/uploads\/courses\/\w+\.pdf$/), file_name: 'Sheet.PDF', file_size: 4 }])
    })

    it('does not change any more once it is kept', async () => {
      const upload = await start(PDF)
      await put(upload, '%PDF')
      const { data } = await post('/content/files', { id: upload.id })
      await put(upload, 'evil')
      expect((await post('/content/files', { id: upload.id })).data).toEqual(data)
      const key = data.file_path.replace('/uploads/', '')
      expect(await textOf(await fileStore.read(key))).toBe('%PDF')
      expect(await fileStore.stat(key.replace('courses', 'incoming'))).toBeNull()
    })

    it('leaves no video without a file when it is deleted at the same time', async () => {
      const upload = await start(VIDEO)
      await put(upload, '0123456789')
      const { data } = await post('/videos', { id: upload.id })
      const [again] = await Promise.all([post('/videos', { id: upload.id }), appFor('admin').request(`/api/videos/${data.id}`, { method: 'DELETE' })])
      expect([201, 410]).toContain(again.status)
      expect(await holder.db.query('SELECT id FROM videos')).toEqual([])
    })

    it('is not brought back by its id after the video was deleted', async () => {
      const upload = await start(VIDEO)
      await put(upload, '0123456789')
      const { data } = await post('/videos', { id: upload.id })
      await appFor('admin').request(`/api/videos/${data.id}`, { method: 'DELETE' })
      expect((await post('/videos', { id: upload.id })).status).toBe(410)
    })

    it('is for admins only', async () => {
      const upload = await start(VIDEO)
      for (const [path, body] of [['/file-uploads', VIDEO], ['/videos', { id: upload.id }], ['/content/files', { id: upload.id }]]) {
        expect((await post(path, body, 'student')).status, path).toBe(403)
      }
    })

    it.each([
      [{ ...VIDEO, type: 'text/html' }, 415, 'Unsupported media type: text/html'],
      [{ ...VIDEO, type: 'constructor' }, 415, 'Unsupported media type: constructor'],
      [{ ...PDF, name: 'a.html' }, 415, 'File type .html not allowed'],
      [{ ...VIDEO, size: 500 * 1024 * 1024 + 1 }, 400, 'File too large (max 500MB)'],
      [{ ...PDF, size: 100 * 1024 * 1024 + 1 }, 400, 'File too large (max 100MB)'],
      [{ ...VIDEO, size: 0 }, 400, 'The file is empty'],
      [{ ...VIDEO, size: '10' }, 400, 'The file is empty'],
      [{ ...VIDEO, kind: 'toString' }, 400, 'Invalid upload'],
      [{ ...PDF, name: {} }, 400, 'Invalid upload'],
      [null, 400, 'Invalid upload']
    ])('%j is refused before anything is sent', async (wanted, status, error) => {
      expect(await post('/file-uploads', wanted)).toEqual({ status, success: false, error })
    })

    it('counts only for what it was started for, and only when it has arrived whole', async () => {
      const upload = await start(PDF)
      expect((await post('/content/files', { id: upload.id })).error).toBe('The file did not arrive. Upload it again.')
      await put(upload, '%PDF')
      expect((await post('/videos', { id: upload.id })).status).toBe(403)
      const [content, signature] = upload.id.split('.')
      const changed = Buffer.from(JSON.stringify({ ...JSON.parse(Buffer.from(content, 'base64url')), size: 9 })).toString('base64url')
      for (const id of [undefined, '', 'x', `${content}.`, `${content}x.${signature}`, `${changed}.${signature}`]) expect((await post('/content/files', { id })).status).toBe(403)

      const cut = await start(PDF)
      await put(cut, '%P')
      expect((await post('/content/files', { id: cut.id })).error).toBe('The file did not arrive completely. Upload it again.')
      expect(await holder.db.query('SELECT key FROM stored_files')).toEqual([])
    })
  })

  it('unfinished uploads are removed after a while, stored files are not', async () => {
    const kept = await start(PDF)
    await put(kept, '%PDF')
    const { file_path: address } = (await post('/content/files', { id: kept.id })).data
    const left = await start(PDF)
    await put(left, '%PDF')
    await fileStore.removeUnfinished(new Date(Date.now() - 3600_000))
    const { file } = JSON.parse(Buffer.from(left.id.split('.')[0], 'base64url'))
    expect(await fileStore.stat(`incoming/${file}`)).toEqual({ size: 4 })
    await fileStore.removeUnfinished(new Date(Date.now() + 60_000))
    expect(await fileStore.stat(`incoming/${file}`)).toBeNull()
    expect(await fileStore.stat(address.replace('/uploads/', ''))).toEqual({ size: 4 })
  })

  return { start, put, post, VIDEO, PDF }
}
