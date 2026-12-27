/**
 * Brings back uploaded files: deleted ones for 30 days, lost ones from the second bucket.
 *   node packages/server/src/cli/restore-file.js videos/<name>    one file
 *   node packages/server/src/cli/restore-file.js --missing        all that are lost; not the deleted ones
 *   ... --from-backup    when a file and its copy differ and the copy is the good one
 * Only says what it would do; --yes does it.
 */

import path from 'path'
import { pathToFileURL } from 'url'
import { parseArgs } from 'util'
import { database } from '../database/SqliteDatabase.js'
import { backupStore } from '../files/backup-files.js'
import { checksum, copyFile } from '../files/copy-file.js'
import { contentTypeOf, FOLDERS, splitKey } from '../files/file-keys.js'
import { fileStore } from '../files/file-store.js'
import { recordFile } from '../files/stored-files.js'
import { VideoLibraryRepository } from '../lessons/VideoLibraryRepository.js'

const videos = new VideoLibraryRepository(database)

/** @returns {Promise<string[]>} files that are neither stored nor deleted */
export async function lostFiles({ store, backup }) {
  const rows = await database.query('SELECT key, deleted_at FROM stored_files')
  const stored = new Set((await store.list()).map(({ key }) => key))
  const deleted = new Set(rows.filter((row) => row.deleted_at).map(({ key }) => key))
  const known = [...rows.map(({ key }) => key), ...(await backup?.list() ?? []).map(({ key }) => key)]
  return [...new Set(known)].filter((key) => !stored.has(key) && !deleted.has(key)).sort()
}

/**
 * @param {string} key
 * @param {{ store: object, backup: object|null, apply: boolean, fromBackup?: boolean }} opts
 * @returns {Promise<string[]>} what is done, or would be @throws when no copy is left, or when the two differ and fromBackup is not set
 */
export async function restoreFile(key, { store, backup, apply, fromBackup = false }) {
  if (!FOLDERS.includes(splitKey(key)?.folder)) throw new Error(`${key} is not the name of an uploaded file`)
  const steps = []
  const step = async (text, work) => {
    if (apply) await work()
    steps.push(text)
  }
  const stored = await store.stat(key)
  const copy = await backup?.stat(key) ?? null
  if (!stored && !copy) throw new Error(`${key}: no copy is left`)
  const differ = stored && copy && (stored.size !== copy.size || await checksum(store, key) !== await checksum(backup, key))
  if (differ && !fromBackup) throw new Error(`${key} (${stored.size} bytes) and its copy (${copy.size} bytes) differ. If the copy is the good one, add --from-backup`)
  const file = differ || !stored ? copy : stored
  if (file === copy) await step('copy it back', () => copyFile(backup, store, { key, size: copy.size }))
  const row = await database.queryOne('SELECT deleted_at FROM stored_files WHERE key = ?', [key])
  if (!row || row.deleted_at) {
    await step('make it available again', async () => {
      await recordFile(key, file.size)
      await database.run('UPDATE stored_files SET deleted_at = NULL WHERE key = ?', [key])
    })
  }
  if (key.startsWith('videos/') && !await videos.findVideoByFile(`/uploads/${key}`)) {
    await step('add it to the video library, with the file name as title', () => videos.createVideo({
      title: path.basename(key), file_path: `/uploads/${key}`, file_size: file.size, mime_type: contentTypeOf(key)
    }))
  }
  return steps
}

async function main() {
  const { values, positionals } = parseArgs({ allowPositionals: true, options: { missing: { type: 'boolean' }, yes: { type: 'boolean' }, 'from-backup': { type: 'boolean' } } })
  if (values.missing ? positionals.length > 0 : positionals.length !== 1) throw new Error('Name one file, or --missing')
  database.initialize()
  await database.initAsync()
  const stores = { store: fileStore, backup: fileStore.kind === 'bucket' ? backupStore() : null }
  const keys = values.missing ? await lostFiles(stores) : positionals
  if (keys.length === 0) console.log('No file is missing.')
  for (const key of keys) {
    try {
      const steps = await restoreFile(key, { ...stores, apply: Boolean(values.yes), fromBackup: values['from-backup'] })
      console.log(`${key}: ${steps.join(', ') || 'nothing to do'}`)
    } catch (error) {
      console.error(error.message)
      process.exitCode = 1
    }
  }
  if (!values.yes) console.log('Nothing was changed. Add --yes to do it.')
  await database.close()
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  await main().catch((error) => { console.error(error.message); process.exit(1) })
}
