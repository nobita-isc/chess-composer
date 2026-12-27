/** Sends stored files as a stream, whole or in the part a video player asks for. */

import fs from 'fs'
import path from 'path'
import { Readable } from 'stream'

const TYPES = {
  '.mp4': 'video/mp4', '.webm': 'video/webm', '.mov': 'video/quicktime', '.pdf': 'application/pdf',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg'
}

/**
 * @param {string|undefined} header - Range header
 * @param {number} size - bytes in the file
 * @returns {{ start: number, end: number }|'unsatisfiable'|null} null: send the whole file
 */
export function parseRange(header, size) {
  const match = /^bytes=(\d*)-(\d*)$/.exec(header?.trim() ?? '')
  if (!match || (!match[1] && !match[2])) return null // malformed or several parts: allowed to ignore
  const [, from, to] = match
  if (!from) { // the last n bytes
    const count = Math.min(Number(to), size)
    return count === 0 ? 'unsatisfiable' : { start: size - count, end: size - 1 }
  }
  const start = Number(from)
  const end = to ? Math.min(Number(to), size - 1) : size - 1
  if (to && Number(to) < start) return null
  return start >= size ? 'unsatisfiable' : { start, end }
}

/**
 * @param {import('hono').Context} c
 * @param {string} dir
 * @param {string} name - file name without folders
 * @param {Record<string, string>} [headers]
 */
export function sendStoredFile(c, dir, name, headers = {}) {
  const file = path.resolve(dir, name)
  if (path.dirname(file) !== path.resolve(dir)) return c.json({ success: false, error: 'Forbidden' }, 403)
  const stat = fs.statSync(file, { throwIfNoEntry: false })
  if (!stat?.isFile()) return c.json({ success: false, error: 'Not found' }, 404)

  const range = parseRange(c.req.header('Range'), stat.size)
  if (range === 'unsatisfiable') return c.body(null, 416, { 'Content-Range': `bytes */${stat.size}` })
  const { start, end } = range ?? { start: 0, end: stat.size - 1 }
  const empty = c.req.method === 'HEAD' || stat.size === 0
  return c.body(empty ? null : Readable.toWeb(fs.createReadStream(file, { start, end })), range ? 206 : 200, {
    'Content-Type': TYPES[path.extname(name).toLowerCase()] ?? 'application/octet-stream',
    'Content-Length': String(end - start + 1),
    'Accept-Ranges': 'bytes',
    'Last-Modified': stat.mtime.toUTCString(),
    ...(range && { 'Content-Range': `bytes ${start}-${end}/${stat.size}` }),
    ...headers
  })
}
