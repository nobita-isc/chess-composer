/**
 * Copies the uploaded files between the folder and the bucket, and proves every copy by its SHA-256.
 *   node packages/server/src/cli/copy-uploads.js --to bucket
 *   node packages/server/src/cli/copy-uploads.js --to disk     before going back to the folder
 * Can be repeated. Deletes nothing. Exit codes: 0 = all files are the same, 1 = not all, or it could not run.
 */

import { pathToFileURL } from 'url'
import { parseArgs } from 'util'
import { UPLOADS_DIR } from '../config/uploads-dir.js'
import { database } from '../database/SqliteDatabase.js'
import { isExpired } from '../files/backup-files.js'
import { bucketStore } from '../files/bucket-store.js'
import { checksum, copyFile } from '../files/copy-file.js'
import { diskStore } from '../files/disk-store.js'
import { bucketSettings, fileStoreProblems } from '../files/file-store.js'

/**
 * @param {{ from: object, to: object, now?: number }} opts
 * @returns {Promise<{ copied: number, same: number, left: number, bytes: number, failed: string[] }>} left: deleted long ago
 */
export async function copyUploads({ from, to, now = Date.now() }) {
  const rows = new Map((await database.query('SELECT key, deleted_at FROM stored_files')).map((row) => [row.key, row]))
  const result = { copied: 0, same: 0, left: 0, bytes: 0, failed: [] }
  for (const file of await from.list()) {
    const { key, size } = file
    if (isExpired(rows.get(key), now)) { result.left += 1; continue } // nothing removed for good comes back
    try {
      const there = await to.stat(key)
      if (there?.size === size && await checksum(from, key) === await checksum(to, key)) result.same += 1
      else {
        await copyFile(from, to, file)
        result.copied += 1
      }
      result.bytes += size
    } catch (error) {
      result.failed.push(`${key}: ${error.message}`)
    }
  }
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
  const { copied, same, left, bytes, failed } = await copyUploads(values.to === 'bucket' ? { from: folder, to: bucket } : { from: bucket, to: folder })
  for (const problem of failed) console.error(`FAILED ${problem}`)
  console.log(`To the ${values.to}: ${copied} copied, ${same} already the same, ${left} deleted long ago and left out, ${failed.length} failed; ${bytes} bytes checked by SHA-256.`)
  await database.close()
  if (failed.length > 0) process.exitCode = 1
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  await main().catch((error) => { console.error(error.message); process.exit(1) })
}
