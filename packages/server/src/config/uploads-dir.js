/** Where uploaded files live. UPLOADS_DIR moves them, for example to a volume that survives a deploy. */

import fs from 'fs'
import path from 'path'
import { fileURLToPath } from 'url'

const DEFAULT_DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), '../../uploads')

/** Answer PDFs lie in the folder itself. */
export const UPLOADS_DIR = path.resolve(process.env.UPLOADS_DIR || DEFAULT_DIR)
export const VIDEOS_DIR = path.join(UPLOADS_DIR, 'videos')
export const COURSES_DIR = path.join(UPLOADS_DIR, 'courses')

export function createUploadFolders() {
  for (const dir of [VIDEOS_DIR, COURSES_DIR]) fs.mkdirSync(dir, { recursive: true })
}
