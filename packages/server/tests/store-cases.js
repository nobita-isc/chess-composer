/** What every file store does, whether it is a folder or a bucket. */
import { Readable } from 'stream'
import { Hono } from 'hono'
import { expect, it } from 'vitest'

export const textOf = async (stream) => Buffer.concat(await Array.fromAsync(stream)).toString()

/** @param {() => object} getStore */
export function storeCases(getStore) {
  it('keeps, reads, lists and removes files', async () => {
    const store = getStore()
    await store.put('videos/1_a.mp4', Buffer.from('0123456789'))
    await store.put('courses/1_a.pdf', Readable.from([Buffer.from('ab'), Buffer.from('cd')]), { size: 4 })
    await store.put('answers/answer_1.pdf', Buffer.from('%PDF'))
    await store.put('incoming/2_b.mp4', Buffer.from('half'))
    expect(await textOf(await store.read('courses/1_a.pdf'))).toBe('abcd')
    expect([await store.stat('videos/1_a.mp4'), await store.stat('videos/none.mp4')]).toEqual([{ size: 10 }, null])
    await expect(store.read('videos/none.mp4')).rejects.toThrow()
    // What is still being uploaded is no stored file.
    expect((await store.list()).sort((a, b) => (a.key < b.key ? -1 : 1))).toEqual([
      { key: 'answers/answer_1.pdf', size: 4 }, { key: 'courses/1_a.pdf', size: 4 }, { key: 'videos/1_a.mp4', size: 10 }
    ])
    await store.remove('courses/1_a.pdf')
    await store.remove('courses/1_a.pdf')
    expect(await store.stat('courses/1_a.pdf')).toBeNull()
  })

  it.each(['videos/../answer.pdf', '../x', 'videos/a/b', 'other/a.pdf', 'videos/.hidden', 'videos/', '/etc/passwd'])('refuses the name %s', async (key) => {
    const store = getStore()
    await expect((async () => store.put(key, Buffer.from('x')))()).rejects.toThrow('Invalid file name')
    await expect((async () => store.read(key))()).rejects.toThrow('Invalid file name')
  })

  it('streams a personal file through the server, never by a link', async () => {
    const store = getStore()
    const app = new Hono().get('/:name', (c) => store.respond(c, `answers/${c.req.param('name')}`, { stream: true, headers: { 'Content-Disposition': 'attachment' } }))
    await store.put('answers/answer_2.pdf', Buffer.from('%PDF-1'))
    const response = await app.request('/answer_2.pdf')
    expect([response.status, await response.text(), response.headers.get('Content-Type'), response.headers.get('Content-Disposition')])
      .toEqual([200, '%PDF-1', 'application/pdf', 'attachment'])
    expect((await app.request('/none.pdf')).status).toBe(404)
  })
}
