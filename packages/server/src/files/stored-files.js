/**
 * The uploaded files this app has. The table stored_files knows them, so that links for a whole course need one query
 * and no request to the bucket. A deleted file is only marked, and can come back until it is removed for good.
 */

import { database } from '../database/SqliteDatabase.js'
import { fileStore } from './file-store.js'

const now = () => new Date().toISOString()

/** @param {string[]} keys @returns {Promise<Set<string>>} those that exist and are not deleted */
export async function existingFiles(keys) {
  const wanted = [...new Set(keys)]
  if (wanted.length === 0) return new Set()
  const rows = await database.query(
    `SELECT key FROM stored_files WHERE deleted_at IS NULL AND key IN (${wanted.map(() => '?').join(', ')})`, wanted
  )
  return new Set(rows.map((row) => row.key))
}

/** Adds a file that is in the store already. */
export const recordFile = (key, size) => database.run(
  'INSERT INTO stored_files (key, size, created_at) VALUES (?, ?, ?) ON CONFLICT (key) DO UPDATE SET size = excluded.size', [key, size, now()]
)

/** @param {string} key @param {Buffer} body */
export async function saveFile(key, body) {
  await fileStore.put(key, body)
  try {
    await recordFile(key, body.length)
  } catch (error) { // otherwise the next start would find a file that nobody was told about
    await fileStore.remove(key).catch(() => {})
    throw error
  }
}

export const isFileDeleted = async (key) => Boolean(await database.queryOne('SELECT key FROM stored_files WHERE key = ? AND deleted_at IS NOT NULL', [key]))

/** Also for a file the table does not know: the next start would add it as one that exists. */
export async function markFileDeleted(key) {
  const { size = 0 } = await fileStore.stat(key).catch(() => null) ?? {}
  await database.run(
    `INSERT INTO stored_files (key, size, created_at, deleted_at) VALUES (?, ?, ?, ?)
     ON CONFLICT (key) DO UPDATE SET deleted_at = COALESCE(stored_files.deleted_at, excluded.deleted_at)`, [key, size, now(), now()]
  )
}

/** For a file nothing refers to. The mark stays, so that a copy made in the meantime goes too. */
export async function discardFile(key) {
  await markFileDeleted(key)
  await fileStore.remove(key)
}

/**
 * Adds the files the table does not know yet; a deleted file stays deleted.
 * For a folder, where people remove files by hand, it also forgets those that are gone. It does not mark them as
 * deleted: when the folder was only missing, they are all there again after the next start.
 * @returns {Promise<{ added: number, gone: number }>}
 */
export async function recordUnknownFiles() {
  const rows = await database.query('SELECT key, deleted_at FROM stored_files')
  const files = await fileStore.list()
  const known = new Set(rows.map((row) => row.key))
  const unknown = files.filter(({ key }) => !known.has(key))
  for (const { key, size } of unknown) await recordFile(key, size)

  const there = new Set(files.map(({ key }) => key))
  const gone = fileStore.kind === 'disk' ? rows.filter((row) => !row.deleted_at && !there.has(row.key)) : []
  for (const { key } of gone) await database.run('DELETE FROM stored_files WHERE key = ?', [key])
  return { added: unknown.length, gone: gone.length }
}
