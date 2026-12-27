/**
 * Copies the uploaded files between the folder and the bucket, and proves every copy by its SHA-256.
 *   node packages/server/src/cli/copy-uploads.js --to bucket
 *   node packages/server/src/cli/copy-uploads.js --to disk     before going back to the folder
 * Can be repeated. Deletes nothing. On the way back a file of the folder that differs is reported, never replaced. Exit codes: 0 = every file is there and the same, 1 = not all, or it could not run.
 */

import path from 'path'
import { pathToFileURL } from 'url'
import { parseArgs } from 'util'
import { UPLOADS_DIR } from '../config/uploads-dir.js'
import { database } from '../database/SqliteDatabase.js'
import { isExpired } from '../files/backup-files.js'
import { bucketStore } from '../files/bucket-store.js'
import { checksum, copyFile } from '../files/copy-file.js'
import { diskStore } from '../files/disk-store.js'
import { splitKey } from '../files/file-keys.js'
import { bucketSettings, fileStoreProblems } from '../files/file-store.js'

/** @returns {Promise<string[]>} files that the app would open */
async function namedInDatabase() {
  const files = await database.query(`
    SELECT file_path AS file, 'videos' AS folder FROM videos
    UNION SELECT file_path, 'courses' FROM lesson_content
    UNION SELECT video_url, '' FROM lesson_content
    UNION SELECT puzzle_video_url, '' FROM lesson_content
    UNION SELECT answer_pdf_path, 'answers' FROM student_exercises`)
  return files.map(({ file, folder }) => (/^\/uploads\//.test(file ?? '') ? file.slice('/uploads/'.length) : file && folder && `${folder}/${path.basename(file)}`))
    .filter((key) => key && splitKey(key))
}

/**
 * @param {{ from: object, to: object, now?: number }} opts
 * @returns {Promise<{ copied: number, same: number, left: number, bytes: number, replaced: string[], failed: string[], missing: string[] }>}
 *   left: deleted long ago; missing: named in the database, but not there after the copy
 */
export async function copyUploads({ from, to, now = Date.now() }) {
  const rows = new Map((await database.query('SELECT key, deleted_at FROM stored_files')).map((row) => [row.key, row]))
  const files = await from.list()
  const result = { copied: 0, same: 0, left: 0, bytes: 0, replaced: [], failed: [], missing: [] }
  if (files.length === 0) result.failed.push('No file was found. Is it the right place?')
  for (const name of await from.strangers?.() ?? []) result.failed.push(`${name}: not a name of an uploaded file, not copied`)
  const found = new Set(files.map(({ key }) => key))
  for (const [key, row] of rows) if (!row.deleted_at && !found.has(key)) result.failed.push(`${key}: known, but not there`)
  for (const file of files) {
    const { key, size } = file
    if (isExpired(rows.get(key), now)) { result.left += 1; continue } // nothing removed for good comes back
    try {
      const there = await to.stat(key)
      if (there?.size === size && await checksum(from, key) === await checksum(to, key)) result.same += 1
      else if (there && to.kind === 'disk') throw new Error('The folder has another file of this name; it was not replaced')
      else {
        await copyFile(from, to, file)
        result.copied += 1
        if (there) result.replaced.push(key)
      }
      result.bytes += size
    } catch (error) {
      result.failed.push(`${key}: ${error.message}`)
    }
  }
  const there = new Set((await to.list()).map(({ key }) => key))
  result.missing = [...new Set(await namedInDatabase())].filter((key) => !there.has(key))
  return result
}

async function main() {
  const { values } = parseArgs({ options: { to: { type: 'string' } } })
  if (!['bucket', 'disk'].includes(values.to)) throw new Error('Say where to: --to bucket or --to disk')
  const problems = fileStoreProblems({ ...process.env, FILE_STORE: 'bucket' })
  if (problems.length > 0) throw new Error(problems.join('\n'))
  database.initialize()
  await database.initAsync()
  const folder = diskStore(UPLOADS_DIR)
  const bucket = bucketStore(bucketSettings())
  const { copied, same, left, bytes, replaced, failed, missing } = await copyUploads(values.to === 'bucket' ? { from: folder, to: bucket } : { from: bucket, to: folder })
  for (const key of replaced) console.log(`Replaced, because it was not the same: ${key}`)
  for (const key of missing) console.log(`Named in the database, but there is no such file: ${key}`)
  for (const problem of failed) console.error(`FAILED ${problem}`)
  console.log(`To the ${values.to}: ${copied} copied, ${same} already the same, ${left} deleted long ago and left out, ${failed.length} failed; ${bytes} bytes checked by SHA-256.`)
  await database.close()
  if (failed.length > 0) process.exitCode = 1
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  await main().catch((error) => { console.error(error.message); process.exit(1) })
}
