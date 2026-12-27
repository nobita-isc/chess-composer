/**
 * videos.js — Admin video library routes.
 * All routes gated by requireRole('admin').
 * Files are stored as videos/{ts}_{rand}.{ext}.
 */

import { Hono } from 'hono'
import { requireRole } from '../middleware/roleMiddleware.js'
import { VideoLibraryRepository } from '../lessons/VideoLibraryRepository.js'
import { database } from '../database/SqliteDatabase.js'
import path from 'path'
import { finishUpload, inTurn } from '../files/uploads.js'
import { uploadProblem } from './file-uploads.js'
import { markFileDeleted, saveFile } from '../files/stored-files.js'

const ALLOWED_MIMES = new Set(['video/mp4', 'video/webm', 'video/quicktime'])
const ALLOWED_EXTS = { 'video/mp4': '.mp4', 'video/webm': '.webm', 'video/quicktime': '.mov' }
const MAX_SIZE = 500 * 1024 * 1024 // 500 MB

/**
 * Sanitize folder string: strip leading slash, "..", and control chars; limit length.
 * @param {string} raw
 * @returns {string}
 */
function sanitizeFolder(raw) {
  if (!raw || typeof raw !== 'string') return ''
  return raw
    .replace(/\.\./g, '')
    .replace(/^\/+/, '')
    // eslint-disable-next-line no-control-regex
    .replace(/[\x00-\x1f]/g, '')
    .trim()
    .substring(0, 200)
}

const repo = new VideoLibraryRepository(database)
const videos = new Hono()

// Gate every route to admin only
videos.use('*', requireRole('admin'))

// POST /upload — multipart video upload
videos.post('/upload', async (c) => {
  try {
    const body = await c.req.parseBody()
    const file = body['file']
    if (!file || typeof file === 'string') {
      return c.json({ success: false, error: 'No file uploaded' }, 400)
    }

    const mime = file.type || ''
    if (!ALLOWED_MIMES.has(mime)) {
      return c.json({ success: false, error: `Unsupported media type: ${mime}` }, 415)
    }

    const buffer = Buffer.from(await file.arrayBuffer())
    if (buffer.length > MAX_SIZE) {
      return c.json({ success: false, error: 'File too large (max 500MB)' }, 400)
    }

    const ext = ALLOWED_EXTS[mime]
    const filename = `${Date.now()}_${Math.random().toString(36).substring(2, 8)}${ext}`
    await saveFile(`videos/${filename}`, buffer)

    const title = (typeof body['title'] === 'string' && body['title'].trim()) || file.name || filename
    const folder = sanitizeFolder(typeof body['folder'] === 'string' ? body['folder'] : '')
    const relativePath = `/uploads/videos/${filename}`

    const row = await repo.createVideo({
      title,
      description: typeof body['description'] === 'string' ? body['description'] : '',
      file_path: relativePath,
      file_size: buffer.length,
      mime_type: mime,
      folder,
    })

    return c.json({ success: true, data: { ...row, url: relativePath } }, 201)
  } catch (err) {
    return c.json({ success: false, error: err.message }, 500)
  }
})

// POST / — adds the video of an upload that has arrived (files/uploads.js). Repeated, it answers with the same video.
videos.post('/', async (c) => {
  try {
    const { id, title, folder, description } = await c.req.json() ?? {}
    const row = await inTurn(async () => {
      const file = await finishUpload('video', id)
      return await repo.findVideoByFile(file.address) ?? repo.createVideo({
        title: (typeof title === 'string' && title.trim()) || file.name || path.basename(file.key),
        description: typeof description === 'string' ? description : '',
        file_path: file.address,
        file_size: file.size,
        mime_type: file.type,
        folder: sanitizeFolder(folder)
      })
    })
    return c.json({ success: true, data: { ...row, url: row.file_path } }, 201)
  } catch (error) {
    return uploadProblem(c, error)
  }
})

// GET / — list videos with optional filters
videos.get('/', async (c) => {
  try {
    const { folder, q, limit = '50', offset = '0' } = c.req.query()
    const rows = await repo.findVideos({
      folder,
      q,
      limit: parseInt(limit, 10) || 50,
      offset: parseInt(offset, 10) || 0,
    })
    return c.json({ success: true, data: rows })
  } catch (err) {
    return c.json({ success: false, error: err.message }, 500)
  }
})

// GET /folders — distinct non-empty folder strings
videos.get('/folders', async (c) => {
  try {
    const folders = await repo.findDistinctFolders()
    return c.json({ success: true, data: folders })
  } catch (err) {
    return c.json({ success: false, error: err.message }, 500)
  }
})

// PUT /:id — partial update (title, description, folder)
videos.put('/:id', async (c) => {
  try {
    const body = await c.req.json()
    const updates = {}
    if (body.title !== undefined) updates.title = body.title
    if (body.description !== undefined) updates.description = body.description
    if (body.folder !== undefined) updates.folder = sanitizeFolder(body.folder)

    const row = await repo.updateVideo(c.req.param('id'), updates)
    if (!row) return c.json({ success: false, error: 'Video not found' }, 404)
    return c.json({ success: true, data: row })
  } catch (err) {
    return c.json({ success: false, error: err.message }, 500)
  }
})

// DELETE /:id — remove the row; the file is only marked and can come back for a while
videos.delete('/:id', async (c) => {
  try {
    const deleted = await inTurn(async () => {
      const video = await repo.findVideoById(c.req.param('id'))
      if (!video) return false
      await markFileDeleted(`videos/${path.basename(video.file_path)}`) // first: when it fails, the video is still there to delete again
      await repo.deleteVideo(video.id)
      return true
    })
    if (!deleted) return c.json({ success: false, error: 'Video not found' }, 404)
    return c.json({ success: true })
  } catch (err) {
    return c.json({ success: false, error: err.message }, 500)
  }
})

export default videos
