/** Uploaded files in a real bucket. */
import { once } from 'events'
import { createServer } from 'net'
import { Hono } from 'hono'
import { beforeAll, describe, expect, it } from 'vitest'
import { bucketStore } from '../../src/files/bucket-store.js'
import { storeCases } from '../store-cases.js'
import { newBucket } from './test-bucket.js'

let store
beforeAll(async () => { store = bucketStore((await newBucket()).settings) })

describe('a bucket', () => {
  storeCases(() => store)

  const app = new Hono().get('/:name', (c) => store.respond(c, `videos/${c.req.param('name')}`, { seconds: 300 }))

  it('sends the browser to a link that opens the file, whole or in parts', async () => {
    await store.put('videos/5_e.mp4', Buffer.from('0123456789'))
    const response = await app.request('/5_e.mp4')
    expect([response.status, response.headers.get('Cache-Control')]).toEqual([302, 'private, max-age=240'])
    const link = response.headers.get('Location')
    const part = await fetch(link, { headers: { Range: 'bytes=2-4' } })
    expect([part.status, await part.text(), part.headers.get('Content-Range'), part.headers.get('Content-Type')]).toEqual([206, '234', 'bytes 2-4/10', 'video/mp4'])
    expect((await fetch(link.replace('5_e.mp4', '1_a.mp4'))).status).toBe(403)
    const head = await app.request('/5_e.mp4', { method: 'HEAD' })
    expect((await fetch(head.headers.get('Location'), { method: 'HEAD' })).status).toBe(200)
  })

  it('has links that end', async () => {
    const link = await store.linkTo('videos/5_e.mp4', 1)
    await new Promise((resolve) => setTimeout(resolve, 2500))
    expect((await fetch(link)).status).toBe(403)
  })
})

it('a server that never answers ends in an error', async () => {
  const silent = createServer(() => {}).listen(0, '127.0.0.1')
  await once(silent, 'listening')
  const store = bucketStore({ ...(await newBucket()).settings, endpoint: `http://127.0.0.1:${silent.address().port}`, idleMs: 100 })
  await expect(store.list()).rejects.toThrow('The bucket does not answer')
  silent.close()
})
