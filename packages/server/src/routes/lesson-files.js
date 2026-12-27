/** Uploaded lesson files, in parts for video seeking. Only for links the server signed (lessons/file-links.js). */

import { Hono } from 'hono'
import { COURSES_DIR, VIDEOS_DIR } from '../config/uploads-dir.js'
import { keyValidFor } from '../lessons/file-links.js'
import { sendStoredFile } from '../uploaded-files.js'

const lessonFiles = new Hono()

for (const [folder, dir] of Object.entries({ videos: VIDEOS_DIR, courses: COURSES_DIR })) {
  lessonFiles.get(`/${folder}/:filename`, (c) => {
    const name = c.req.param('filename')
    const validFor = keyValidFor(folder, name, c.req.query('key'))
    if (validFor === 0) return c.json({ success: false, error: 'This link has ended. Open the lesson again.' }, 403, { 'Cache-Control': 'no-store' })
    return sendStoredFile(c, dir, name, { 'Cache-Control': `private, max-age=${validFor}` })
  })
}

export default lessonFiles
