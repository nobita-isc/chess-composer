/** The check that runs on a new bucket before the app uses it. */
import { expect, it } from 'vitest'
import { checkBucket } from '../../src/cli/check-bucket.js'
import { bucketStore } from '../../src/files/bucket-store.js'
import { newBucket } from './test-bucket.js'

it('passes on a bucket that can do everything, and leaves nothing behind', async () => {
  const { settings, client } = await newBucket()
  const results = await checkBucket(bucketStore(settings), 'https://app.example')
  expect(results.filter(({ ok }) => !ok)).toEqual([])
  expect(await Array.fromAsync(client.listObjectsV2(settings.bucket, '', true))).toEqual([])
})

it('reports what fails', async () => {
  const { settings } = await newBucket()
  const results = await checkBucket(bucketStore({ ...settings, secretKey: 'wrong' }), 'https://app.example')
  expect(results.find(({ name }) => name === 'open it by a link').ok).toBe(false)
})
