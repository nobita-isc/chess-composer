/** Uploaded files in a folder, and the settings that choose between folder and bucket. */
import { existsSync, mkdtempSync, readdirSync, rmSync } from 'fs'
import { tmpdir } from 'os'
import path from 'path'
import { Readable } from 'stream'
import { afterAll, describe, expect, it } from 'vitest'
import { diskStore } from '../src/files/disk-store.js'
import { fileStoreProblems } from '../src/files/file-store.js'
import { storeCases } from './store-cases.js'

const root = mkdtempSync(path.join(tmpdir(), 'chess-store-'))
afterAll(() => rmSync(root, { recursive: true }))

describe('a folder', () => {
  const store = diskStore(root)
  storeCases(() => store)

  it('has answer PDFs in the folder itself, where they always were', async () => {
    await store.put('answers/answer_3.pdf', Buffer.from('%PDF'))
    expect(existsSync(path.join(root, 'answer_3.pdf'))).toBe(true)
  })

  it('keeps nothing of an upload that breaks off', async () => {
    const broken = Readable.from((async function* () { yield Buffer.from('half'); throw new Error('gone') })())
    await expect(store.put('videos/3_c.mp4', broken)).rejects.toThrow('gone')
    expect(readdirSync(path.join(root, 'videos')).filter((name) => name.includes('3_c'))).toEqual([])
  })
})

it('a bucket needs its settings, by name', () => {
  expect(fileStoreProblems({})).toEqual([])
  const complete = { FILE_STORE: 'bucket', S3_BUCKET: 'b', S3_ACCESS_KEY: 'a', S3_SECRET_KEY: 's' }
  expect(fileStoreProblems({ ...complete, S3_ENDPOINT: 'https://bucket.example' })).toEqual([])
  expect(fileStoreProblems({ ...complete, S3_ENDPOINT: 'bucket.example' })).toEqual(['S3_ENDPOINT must begin with https://'])
  expect(fileStoreProblems({ FILE_STORE: 'cloud' })).toEqual(['FILE_STORE must be disk or bucket'])
  expect(fileStoreProblems({ FILE_STORE: 'bucket', S3_BUCKET: 'b', S3_SECRET_KEY: 'hidden' }))
    .toEqual(['FILE_STORE=bucket needs S3_ENDPOINT', 'FILE_STORE=bucket needs S3_ACCESS_KEY'])
})
