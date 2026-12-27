/** Start of an upload, and the way for the file itself when it is kept in a folder of this server. See files/uploads.js. */

import { Hono } from 'hono'
import { Readable } from 'stream'
import { fileStore } from '../files/file-store.js'
import { receiveUpload, startUpload, UploadProblem } from '../files/uploads.js'
import { requireRole } from '../middleware/roleMiddleware.js'

/** An answer for what the user can put right; everything else goes on to the error handler. */
export function uploadProblem(c, error) {
  if (!(error instanceof UploadProblem)) throw error
  return c.json({ success: false, error: error.message }, error.status)
}

const fileUploads = new Hono()

fileUploads.post('/', requireRole('admin'), async (c) => {
  try {
    return c.json({ success: true, data: await startUpload(await c.req.json()) })
  } catch (error) {
    return uploadProblem(c, error)
  }
})

export default fileUploads

/** Without a login: the key in the address is the permission, as in a link to a bucket. */
export const uploadContent = async (c) => {
  if (fileStore.kind !== 'disk' || !c.req.raw.body) return c.json({ success: false, error: 'Not found' }, 404)
  try {
    await receiveUpload(c.req.query('key'), Readable.fromWeb(c.req.raw.body))
    return c.json({ success: true })
  } catch (error) {
    return uploadProblem(c, error)
  }
}
