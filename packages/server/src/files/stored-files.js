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
  await recordFile(key, body.length)
}

export const markFileDeleted = (key) => database.run('UPDATE stored_files SET deleted_at = ? WHERE key = ? AND deleted_at IS NULL', [now(), key])

/** For a file nothing refers to. */
export async function discardFile(key) {
  await database.run('DELETE FROM stored_files WHERE key = ?', [key])
  await fileStore.remove(key)
}

/** Adds the files the table does not know yet. A deleted file stays deleted. @returns {Promise<number>} how many */
export async function recordUnknownFiles() {
  const known = new Set((await database.query('SELECT key FROM stored_files')).map((row) => row.key))
  const unknown = (await fileStore.list()).filter(({ key }) => !known.has(key))
  for (const { key, size } of unknown) await recordFile(key, size)
  return unknown.length
}
