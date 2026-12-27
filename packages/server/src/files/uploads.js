/**
 * Large uploads go from the browser straight to the file store, in three steps: startUpload gives out an address,
 * the browser sends the file there, finishUpload checks what arrived and keeps it. Until then it lies under incoming/.
 */

import { createHmac, timingSafeEqual } from 'crypto'
import path from 'path'
import { JWT_SECRET } from '../auth/auth-secret.js'
import { oneAtATime } from '../database/one-at-a-time.js'
import { contentTypeOf } from './file-keys.js'
import { fileStore } from './file-store.js'
import { isFileDeleted, recordFile } from './stored-files.js'

const MB = 1024 * 1024
const VALID_SECONDS = 3600
const KEPT_UNFINISHED_MS = 24 * 3600_000
const SWEEP_EVERY_MS = 3600_000
const VIDEO_TYPES = { 'video/mp4': '.mp4', 'video/webm': '.webm', 'video/quicktime': '.mov' }
const LESSON_EXTENSIONS = ['.mp4', '.pdf', '.png', '.jpg', '.jpeg', '.webm']

/** What may be uploaded: where it goes, how large it may be, and its extension or a problem. */
const KINDS = {
  video: {
    folder: 'videos', maxMB: 500,
    extension: ({ type }) => (Object.hasOwn(VIDEO_TYPES, type) ? VIDEO_TYPES[type] : null),
    problem: ({ type }) => `Unsupported media type: ${type}`
  },
  lesson: {
    folder: 'courses', maxMB: 100,
    extension: ({ name }) => LESSON_EXTENSIONS.find((known) => known === path.extname(name).toLowerCase()) ?? null,
    problem: ({ name }) => `File type ${path.extname(name).toLowerCase()} not allowed`
  }
}

export class UploadProblem extends Error {
  constructor(message, status = 400) {
    super(message)
    this.status = status
  }
}

const seconds = () => Math.floor(Date.now() / 1000)

/** The line break keeps these signatures apart from those of login tokens and file links. */
const signature = (content) => createHmac('sha256', JWT_SECRET).update(`upload\n${content}`).digest('base64url')

function idOf(upload) {
  const content = Buffer.from(JSON.stringify(upload)).toString('base64url')
  return `${content}.${signature(content)}`
}

/** @returns {{ kind: string, file: string, size: number, type: string, name: string, ends: number }} what startUpload allowed */
function uploadOf(id) {
  const [content, given = ''] = String(id ?? '').split('.')
  const expected = Buffer.from(signature(content))
  const actual = Buffer.from(given)
  if (actual.length !== expected.length || !timingSafeEqual(actual, expected)) throw new UploadProblem('Unknown upload', 403)
  return JSON.parse(Buffer.from(content, 'base64url').toString())
}

/**
 * @param {{ kind: 'video'|'lesson', name: string, type: string, size: number }} wanted
 * @returns {Promise<{ id: string, url: string, headers: Record<string, string> }>} where the browser sends the file with PUT
 * @throws {UploadProblem}
 */
export async function startUpload(wanted) {
  const { kind, name = '', type = '', size } = wanted ?? {}
  if (typeof name !== 'string' || typeof type !== 'string' || !Object.hasOwn(KINDS, kind)) throw new UploadProblem('Invalid upload')
  const { folder, maxMB, extension, problem } = KINDS[kind]
  const ending = extension({ name, type })
  if (!ending) throw new UploadProblem(problem({ name, type }), 415)
  if (!Number.isSafeInteger(size) || size <= 0) throw new UploadProblem('The file is empty')
  if (size > maxMB * MB) throw new UploadProblem(`File too large (max ${maxMB}MB)`)

  const file = `${Date.now()}_${Math.random().toString(36).substring(2, 8)}${ending}`
  const id = idOf({ kind, file, size, type, name: name.slice(0, 255), ends: seconds() + VALID_SECONDS })
  const url = fileStore.kind === 'bucket'
    ? await fileStore.linkTo(`incoming/${file}`, VALID_SECONDS, { method: 'PUT' })
    : `/api/file-uploads/content?key=${id}`
  return { id, url, headers: { 'Content-Type': contentTypeOf(`${folder}/${file}`) } }
}

/**
 * Takes the file itself, when it is kept in a folder of this server. The signed id is the permission.
 * @param {string} id
 * @param {ReadableStream} body - read as it is: made into a Node stream, an error before the first read would end the process
 */
export async function receiveUpload(id, body) {
  const { file, size, ends } = uploadOf(id)
  if (ends <= seconds()) throw new UploadProblem('This upload has ended. Start it again.', 403)
  let received = 0
  async function* limited() {
    for await (const chunk of body) {
      received += chunk.length
      if (received > size) throw new UploadProblem('The file is larger than announced', 413)
      yield chunk
    }
  }
  await fileStore.put(`incoming/${file}`, limited())
}

/** For finishing uploads and deleting their files: each sees what the one before has done. */
export const inTurn = oneAtATime()

/**
 * Keeps a file that has arrived. May be repeated, when the first answer got lost; a file that is kept never changes.
 * No end time: a slow upload that has arrived counts. Call it inside inTurn.
 * @param {'video'|'lesson'} kind
 * @param {string} id
 * @returns {Promise<{ key: string, address: string, size: number, type: string, name: string }>}
 * @throws {UploadProblem}
 */
export async function finishUpload(kind, id) {
  const { kind: allowed, file, size, type, name } = uploadOf(id)
  if (allowed !== kind) throw new UploadProblem('Unknown upload', 403)
  const incoming = `incoming/${file}`
  const key = `${KINDS[kind].folder}/${file}`

  if (await isFileDeleted(key)) throw new UploadProblem('This file was deleted', 410)
  let kept = await fileStore.stat(key)
  if (!kept) {
    const arrived = await fileStore.stat(incoming)
    if (!arrived) throw new UploadProblem('The file did not arrive. Upload it again.')
    if (arrived.size === size) {
      await fileStore.move(incoming, key)
      kept = await fileStore.stat(key) // the address in a bucket still takes files: another one may have come in between
    }
  }
  await fileStore.remove(incoming)
  if (kept?.size !== size) {
    await fileStore.remove(key)
    throw new UploadProblem('The file did not arrive completely. Upload it again.')
  }
  await recordFile(key, size)
  return { key, address: `/uploads/${key}`, size, type, name }
}

/** Removes uploads that nobody finished, now and every hour. @returns {Promise<void>} when the first round is done */
export function sweepUnfinishedUploads() {
  const sweep = () => fileStore.removeUnfinished(new Date(Date.now() - KEPT_UNFINISHED_MS))
    .catch((error) => console.error('Could not remove unfinished uploads:', error.message))
  setInterval(sweep, SWEEP_EVERY_MS).unref()
  return sweep()
}
