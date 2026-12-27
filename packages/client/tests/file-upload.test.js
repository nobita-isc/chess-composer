// @vitest-environment jsdom
/** A large file: ask for an address, send it there, say that it has arrived. */
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { uploadFile } from '../src/api/file-upload.js'

let sent, answer
class FakeRequest {
  upload = {}
  headers = {}
  open(method, url) { Object.assign(this, { method, url }) }
  setRequestHeader(name, value) { this.headers[name] = value }
  send(body) {
    sent = { method: this.method, url: this.url, headers: this.headers, body }
    this.upload.onprogress({ lengthComputable: true, loaded: 1, total: 4 })
    this.upload.onprogress({ lengthComputable: true, loaded: 4, total: 4 })
    if (answer === 'offline') return this.onerror()
    this.status = answer
    this.responseText = answer === 413 ? '{"error":"The file is larger than announced"}' : '<Error/>'
    this.onload()
  }
}
const file = new File(['%PDF'], 'a.pdf', { type: 'application/pdf' })
const api = { post: vi.fn(async () => ({ data: { id: 'i1', url: 'https://bucket.example/x', headers: { 'Content-Type': 'application/pdf' } } })) }
beforeEach(() => { sent = null; answer = 200; vi.stubGlobal('XMLHttpRequest', FakeRequest) })
afterEach(() => { vi.unstubAllGlobals(); vi.clearAllMocks() })

it('goes to the given address without a login, and reports how far it is', async () => {
  const progress = []
  const finish = vi.fn(async () => ({ data: 'done' }))
  expect(await uploadFile(api, 'lesson', file, { onProgress: (percent) => progress.push(percent), finish })).toBe('done')
  expect(api.post).toHaveBeenCalledWith('/file-uploads', { kind: 'lesson', name: 'a.pdf', type: 'application/pdf', size: 4 })
  expect(sent).toEqual({ method: 'PUT', url: 'https://bucket.example/x', headers: { 'Content-Type': 'application/pdf' }, body: file })
  expect(finish).toHaveBeenCalledWith('i1')
  expect(progress).toEqual([25, 100])
})

it.each([[403, 'The file was refused (403)'], [413, 'The file is larger than announced'], ['offline', 'Network error during upload']])('is not finished when sending fails: %s', async (status, message) => {
  answer = status
  const finish = vi.fn()
  await expect(uploadFile(api, 'lesson', file, { finish })).rejects.toThrow(message)
  expect(finish).not.toHaveBeenCalled()
})

it('asks again when only the last answer got lost, without sending the file twice', async () => {
  vi.useFakeTimers()
  const lost = Object.assign(new Error('Network request failed'), { status: 0 })
  const finish = vi.fn().mockRejectedValueOnce(lost).mockResolvedValue({ data: 'done' })
  const done = uploadFile(api, 'lesson', file, { finish })
  await vi.runAllTimersAsync()
  vi.useRealTimers()
  expect(await done).toBe('done')
  expect(finish.mock.calls).toEqual([['i1'], ['i1']])

  const refused = vi.fn().mockRejectedValue(Object.assign(new Error('This file was deleted'), { status: 410 }))
  await expect(uploadFile(api, 'lesson', file, { finish: refused })).rejects.toThrow('This file was deleted')
  expect(refused).toHaveBeenCalledTimes(1)
})
