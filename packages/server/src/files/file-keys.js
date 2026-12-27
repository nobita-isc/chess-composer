/** Names of stored files: folder and file name, such as "videos/17_ab.mp4". */

import path from 'path'

/** Answer PDFs are "answers/...". What is still being uploaded is "incoming/..." and no stored file yet. */
export const FOLDERS = ['videos', 'courses', 'answers']
const KEY = /^(videos|courses|answers|incoming)\/([\w-][\w.-]*)$/

const TYPES = {
  '.mp4': 'video/mp4', '.webm': 'video/webm', '.mov': 'video/quicktime', '.pdf': 'application/pdf',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg'
}

/** @returns {{ folder: string, name: string }|null} null for anything that could leave its folder */
export function splitKey(key) {
  const match = KEY.exec(key)
  return match && { folder: match[1], name: match[2] }
}

/** @throws {Error} */
export function checkedKey(key) {
  if (!splitKey(key)) throw new Error('Invalid file name')
  return key
}

/** By the name, never by what the uploader said. */
export const contentTypeOf = (name) => TYPES[path.extname(name).toLowerCase()] ?? 'application/octet-stream'
