/**
 * Once a day: copies new files to a second bucket, because buckets have no backups of their own, and removes the files
 * that were deleted 30 days ago. Files never change, so a copy is never written again.
 */

import { database } from '../database/SqliteDatabase.js'
import { bucketStore } from './bucket-store.js'
import { copyFile } from './copy-file.js'
import { bucketSettings, fileStore } from './file-store.js'

const DAY_MS = 24 * 3600_000
const FIRST_AFTER_MS = 10 * 60_000 // not while the server starts
export const DELETED_KEPT_DAYS = 30

/** A deleted file that nobody can bring back any more. */
export const isExpired = (row, now) => Boolean(row?.deleted_at) && now - new Date(row.deleted_at) > DELETED_KEPT_DAYS * DAY_MS

/**
 * What the daily round has to do.
 * @param {{ rows: Array<{ key: string, deleted_at: string|null }>, files: Array<{ key: string, size: number }>,
 *   backup: Array<{ key: string, size: number }>|null, now: number }} state - backup: null without a second bucket
 * @returns {{ copy: Array<{ key: string, size: number }>, remove: string[], problems: string[] }}
 */
export function planBackup({ rows, files, backup, now }) {
  const known = new Map(rows.map((row) => [row.key, row]))
  const stored = new Map(files.map((file) => [file.key, file]))
  const copies = new Map((backup ?? []).map((file) => [file.key, file]))
  const expired = (key) => isExpired(known.get(key), now)

  const lost = new Set([...rows.filter((row) => !row.deleted_at).map(({ key }) => key), ...copies.keys()])
  return {
    copy: backup ? files.filter(({ key }) => !copies.has(key) && !expired(key)) : [],
    remove: [...new Set([...stored.keys(), ...copies.keys()])].filter(expired),
    // Never removed from the copy: it may be the last one.
    problems: [
      ...[...lost].filter((key) => !stored.has(key) && !known.get(key)?.deleted_at).map((key) => `${key} is missing`),
      ...files.filter(({ key, size }) => copies.has(key) && copies.get(key).size !== size).map(({ key }) => `${key} is not the same as its copy`)
    ]
  }
}

/**
 * @param {{ store: object, backup: object|null, now?: () => number, stopped?: () => boolean }} opts
 * @returns {Promise<{ copied: number, removed: number, problems: string[] }>}
 */
export async function backUpFiles({ store, backup, now = Date.now, stopped = () => false }) {
  // The table first: a file added after this is only missing in it, never taken for lost.
  const rows = await database.query('SELECT key, deleted_at FROM stored_files')
  const [files, copies] = await Promise.all([store.list(), backup?.list() ?? null])
  const { copy, remove, problems } = planBackup({ rows, files, backup: copies, now: now() })
  const result = { copied: 0, removed: 0, problems }

  const each = async (items, keyOf, work, done) => { // one at a time; one failure does not keep the others from their turn
    for (const item of items) {
      if (stopped()) return
      try {
        await work(item)
        result[done] += 1
      } catch (error) {
        problems.push(`${keyOf(item)}: ${error.message}`)
      }
    }
  }
  await each(copy, ({ key }) => key, (file) => copyFile(store, backup, file), 'copied')
  await each(remove, (key) => key, async (key) => {
    await store.remove(key)
    await backup?.remove(key)
  }, 'removed')
  return result
}

/** The second bucket, or null when its settings are missing. */
export function backupStore() {
  const settings = bucketSettings('S3_BACKUP_')
  return settings.endpoint && settings.bucket && settings.accessKey && settings.secretKey ? bucketStore(settings) : null
}

/** @returns {() => void} ends it: no further file is begun */
export function startDailyBackup() {
  const backup = fileStore.kind === 'bucket' ? backupStore() : null // the folder is backed up with its volume
  if (fileStore.kind === 'bucket' && !backup) console.error('WARNING: uploaded files have no backup. Set S3_BACKUP_*.')
  let ended = false
  const round = async () => {
    try {
      const { copied, removed, problems } = await backUpFiles({ store: fileStore, backup, stopped: () => ended })
      console.log(`Daily round of uploaded files: ${copied} copied, ${removed} removed for good, ${problems.length} problems`)
      for (const problem of problems) console.error(`Uploaded files: ${problem}`)
    } catch (error) {
      console.error('Daily round of uploaded files failed:', error.message)
    }
    if (!ended) timer = setTimeout(round, DAY_MS).unref()
  }
  let timer = setTimeout(round, FIRST_AFTER_MS).unref()
  return () => { ended = true; clearTimeout(timer) }
}
