/**
 * Checks that the bucket of S3_* can do what the app needs, with files that are removed again:
 *   node packages/server/src/cli/check-bucket.js https://chess.sotatek.app
 * The argument is the address of the app, for the check of uploads from the browser. Prints no keys and no links.
 */

import { Readable } from 'stream'
import { pathToFileURL } from 'url'
import { bucketStore } from '../files/bucket-store.js'
import { bucketSettings } from '../files/file-store.js'

const BODY = '%PDF-0123456789'
const LARGE = 70 * 1024 * 1024 // clients often send this much in parts

/** @returns {Promise<Array<{ name: string, ok: boolean, seen: string }>>} */
export async function checkBucket(store, origin) {
  const results = []
  const check = async (name, run) => {
    try {
      const [ok, seen] = await run()
      results.push({ name, ok, seen: String(seen) })
    } catch (error) {
      results.push({ name, ok: false, seen: error.code || error.message })
    }
  }
  const stamp = `${Date.now()}_check`
  const key = `courses/${stamp}.pdf`
  const incoming = `incoming/${stamp}.pdf`
  const large = `videos/${stamp}.mp4`
  const moved = `videos/${stamp}_2.mp4`
  try {
    await check('save and find a file', async () => {
      await store.put(key, Buffer.from(BODY))
      const stat = await store.stat(key)
      return [stat?.size === BODY.length, `${stat?.size} bytes`]
    })
    await check('open it by a link', async () => {
      const response = await fetch(await store.linkTo(key, 60))
      return [response.status === 200 && await response.text() === BODY, response.status]
    })
    await check('a part of it, for jumping in a video', async () => {
      const response = await fetch(await store.linkTo(key, 60), { headers: { Range: 'bytes=5-7' } })
      return [response.status === 206 && await response.text() === '012', `${response.status} ${response.headers.get('content-range')}`]
    })
    await check('type and display are ours', async () => {
      const { headers } = await fetch(await store.linkTo(key, 60))
      const seen = ['content-type', 'content-disposition', 'cache-control'].map((name) => headers.get(name))
      return [seen[0] === 'application/pdf' && seen[1] === 'inline', seen.join(' | ')]
    })
    await check('may be shown in a frame', async () => {
      const { headers } = await fetch(await store.linkTo(key, 60))
      const seen = [headers.get('x-frame-options'), headers.get('content-security-policy')].filter(Boolean)
      return [seen.length === 0, seen.join(' | ') || 'nothing forbids it']
    })
    await check('HEAD by a link', async () => {
      const response = await fetch(await store.linkTo(key, 60, { method: 'HEAD' }), { method: 'HEAD' })
      return [response.status === 200, response.status]
    })
    await check('a link for another file is refused', async () => {
      const response = await fetch((await store.linkTo(key, 60)).replace(stamp, `${stamp}2`))
      return [response.status === 403, response.status]
    })
    await check('without a link it is refused', async () => {
      const response = await fetch((await store.linkTo(key, 60)).split('?')[0])
      return [[401, 403].includes(response.status), response.status]
    })
    await check('a link ends', async () => {
      const link = await store.linkTo(key, 1)
      await new Promise((resolve) => setTimeout(resolve, 3000))
      const { status } = await fetch(link)
      return [[400, 401, 403].includes(status), status]
    })
    await check('the browser may upload', async () => {
      const link = await store.linkTo(incoming, 60, { method: 'PUT' })
      const asked = await fetch(link, { method: 'OPTIONS', headers: { Origin: origin, 'Access-Control-Request-Method': 'PUT', 'Access-Control-Request-Headers': 'content-type' } })
      const allowed = asked.headers.get('access-control-allow-origin')
      const sent = await fetch(link, { method: 'PUT', body: BODY, headers: { Origin: origin, 'Content-Type': 'application/pdf' } })
      return [asked.ok && [origin, '*'].includes(allowed) && sent.ok, `${asked.status} ${allowed}, ${sent.status}`]
    })
    await check('save a large file', async () => {
      await store.put(large, Readable.from(Array.from({ length: 70 }, () => Buffer.alloc(LARGE / 70, 'x'))), { size: LARGE })
      const stat = await store.stat(large)
      return [stat?.size === LARGE, `${stat?.size} bytes`]
    })
    await check('move it', async () => {
      await store.move(large, moved)
      return [(await store.stat(moved))?.size === LARGE && await store.stat(large) === null, 'moved']
    })
    await check('list the files', async () => {
      const keys = (await store.list()).map((file) => file.key)
      return [keys.includes(key) && !keys.includes(incoming), `${keys.length} files`]
    })
  } finally {
    await check('remove them', async () => {
      const left = []
      for (const name of [key, incoming, large, moved]) {
        await store.remove(name)
        if (await store.stat(name)) left.push(name)
      }
      return [left.length === 0, left.join(', ') || 'gone']
    })
  }
  return results
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const results = await checkBucket(bucketStore(bucketSettings()), process.argv[2] ?? 'http://localhost:3000')
  for (const { name, ok, seen } of results) console.log(`${ok ? 'ok    ' : 'FAILED'} ${name}: ${seen}`)
  process.exitCode = results.every(({ ok }) => ok) ? 0 : 1
}
