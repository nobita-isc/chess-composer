/** A new, empty bucket on the server of TEST_S3_ENDPOINT, removed after the tests of the file. */
import { Client } from 'minio'
import { afterAll } from 'vitest'

const made = []
afterAll(async () => { // the server has room for a limited number
  for (const { client, bucket } of made) {
    for await (const { name } of client.listObjectsV2(bucket, '', true)) await client.removeObject(bucket, name)
    await client.removeBucket(bucket)
  }
})

export async function newBucket() {
  const url = new URL(process.env.TEST_S3_ENDPOINT)
  const settings = {
    endpoint: url.origin, region: 'us-east-1', bucket: `test-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    accessKey: process.env.TEST_S3_ACCESS_KEY, secretKey: process.env.TEST_S3_SECRET_KEY
  }
  const client = new Client({
    endPoint: url.hostname, port: Number(url.port), useSSL: url.protocol === 'https:', region: settings.region,
    accessKey: settings.accessKey, secretKey: settings.secretKey
  })
  for (let attempt = 1; ; attempt += 1) { // a server that has just started answers before it can store anything
    try {
      if (!await client.bucketExists(settings.bucket)) await client.makeBucket(settings.bucket, settings.region)
      await client.putObject(settings.bucket, 'ready', 'x')
      await client.removeObject(settings.bucket, 'ready')
      break
    } catch (error) {
      if (attempt === 20) throw error
      await new Promise((resolve) => setTimeout(resolve, 1000))
    }
  }
  made.push({ client, bucket: settings.bucket })
  return { settings, client }
}
