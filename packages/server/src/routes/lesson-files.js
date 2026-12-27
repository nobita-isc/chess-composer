/** Uploaded lesson files. Only for links the server signed (lessons/file-links.js). */

import { Hono } from 'hono'
import { fileStore } from '../files/file-store.js'
import { existingFiles } from '../files/stored-files.js'
import { keyValidFor } from '../lessons/file-links.js'

const lessonFiles = new Hono()

lessonFiles.get('/:folder{videos|courses}/:filename', async (c) => {
  const { folder, filename } = c.req.param()
  const seconds = keyValidFor(folder, filename, c.req.query('key'))
  if (seconds === 0) return c.json({ success: false, error: 'This link has ended. Open the lesson again.' }, 403, { 'Cache-Control': 'no-store' })
  const key = `${folder}/${filename}`
  if (!(await existingFiles([key])).has(key)) return c.json({ success: false, error: 'Not found' }, 404, { 'Cache-Control': 'no-store' })
  return fileStore.respond(c, key, { seconds })
})

export default lessonFiles
