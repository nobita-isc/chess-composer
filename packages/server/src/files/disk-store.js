/** Uploaded files in a folder of this machine. */

import { randomUUID } from 'crypto'
import fs from 'fs'
import path from 'path'
import { Readable } from 'stream'
import { pipeline } from 'stream/promises'
import { sendStoredFile } from '../uploaded-files.js'
import { checkedKey, FOLDERS, splitKey } from './file-keys.js'

/** @param {string} root */
export function diskStore(root) {
  const dirOf = (folder) => (folder === 'answers' ? root : path.join(root, folder)) // answer PDFs lie in the root itself
  const fileOf = (key) => {
    const { folder, name } = splitKey(checkedKey(key))
    return path.join(dirOf(folder), name)
  }

  return {
    kind: 'disk',

    async put(key, body) {
      const file = fileOf(key)
      await fs.promises.mkdir(path.dirname(file), { recursive: true })
      const part = path.join(path.dirname(file), `.part-${randomUUID()}-${path.basename(file)}`) // a cut-off upload never looks complete
      const handle = await fs.promises.open(part, 'w') // open before anything can fail, so that removing it is the last step
      try {
        await pipeline(Buffer.isBuffer(body) ? Readable.from([body]) : body, handle.createWriteStream())
        await fs.promises.rename(part, file)
      } catch (error) {
        await fs.promises.rm(part, { force: true })
        throw error
      }
    },

    async stat(key) {
      const stat = await fs.promises.stat(fileOf(key)).catch(() => null)
      return stat?.isFile() ? { size: stat.size } : null
    },

    async read(key) {
      const file = await fs.promises.open(fileOf(key)) // fails here and not later in the stream
      return file.createReadStream()
    },

    /** Replaces a file with the name `to`. */
    async move(from, to) {
      await fs.promises.mkdir(path.dirname(fileOf(to)), { recursive: true })
      await fs.promises.rename(fileOf(from), fileOf(to))
    },

    remove: (key) => fs.promises.rm(fileOf(key), { force: true }),

    /** Uploads that nobody finished. */
    async removeUnfinished(before) {
      for (const folder of [...FOLDERS, 'incoming']) {
        for (const name of await fs.promises.readdir(dirOf(folder)).catch(() => [])) {
          if (folder !== 'incoming' && !name.startsWith('.part-')) continue
          const file = path.join(dirOf(folder), name)
          const stat = await fs.promises.stat(file).catch(() => null) // finished in the meantime
          if (stat?.mtime < before) await fs.promises.rm(file, { force: true })
        }
      }
    },

    async list() {
      const found = []
      for (const folder of FOLDERS) {
        const entries = await fs.promises.readdir(dirOf(folder), { withFileTypes: true }).catch((error) => {
          if (error.code === 'ENOENT') return []
          throw error // a folder that cannot be read is not an empty one
        })
        for (const entry of entries) {
          const key = `${folder}/${entry.name}`
          if (entry.isFile() && splitKey(key)) found.push({ key, size: (await fs.promises.stat(fileOf(key))).size })
        }
      }
      return found
    },

    /** @returns {Promise<string[]>} what lies in the folder and is no uploaded file by its name; the app cannot open it */
    async strangers() {
      const found = []
      for (const folder of ['', 'videos', 'courses']) {
        const entries = await fs.promises.readdir(path.join(root, folder), { withFileTypes: true }).catch(() => [])
        for (const entry of entries) {
          if (entry.name.startsWith('.') || (!folder && ['videos', 'courses', 'incoming', 'lost+found'].includes(entry.name))) continue
          if (!entry.isFile() || !splitKey(`${folder || 'answers'}/${entry.name}`)) found.push(path.posix.join(folder, entry.name))
        }
      }
      return found
    },

    /** Answers a request with the file. */
    respond(c, key, { seconds, headers = {} } = {}) {
      const { folder, name } = splitKey(key) ?? {}
      if (!name) return c.json({ success: false, error: 'Not found' }, 404)
      return sendStoredFile(c, dirOf(folder), name, { ...(seconds && { 'Cache-Control': `private, max-age=${seconds}` }), ...headers })
    }
  }
}
