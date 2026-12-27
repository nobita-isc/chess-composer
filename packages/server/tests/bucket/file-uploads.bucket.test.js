/** Uploads that go straight to a bucket. */
import { expect, it, vi } from 'vitest'
import { uploadCases } from '../upload-cases.js'
import { newBucket } from './test-bucket.js'

const holder = vi.hoisted(() => ({ db: null }))
vi.mock('../../src/database/SqliteDatabase.js', () => ({ database: new Proxy({}, { get: (_t, key) => (typeof holder.db[key] === 'function' ? holder.db[key].bind(holder.db) : holder.db[key]) }) }))
const { settings } = await newBucket()
for (const [name, value] of Object.entries({ FILE_STORE: 'bucket', S3_ENDPOINT: settings.endpoint, S3_REGION: settings.region, S3_BUCKET: settings.bucket, S3_ACCESS_KEY: settings.accessKey, S3_SECRET_KEY: settings.secretKey })) vi.stubEnv(name, value)

const { start, put, post, PDF } = await uploadCases(holder, (_app, url, options) => fetch(url, options))

it('checks the size afterwards, because a bucket takes any', async () => {
  const upload = await start(PDF)
  expect(upload.url.startsWith(settings.endpoint)).toBe(true)
  expect((await put(upload, '%PDF and more')).status).toBe(200)
  expect((await post('/content/files', { id: upload.id })).status).toBe(400)
})
