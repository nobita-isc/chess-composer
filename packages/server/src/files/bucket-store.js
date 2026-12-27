/** Uploaded files in a private S3 bucket. Browsers read them through links that end, straight from the bucket. */

import http from 'http'
import https from 'https'
import { Readable } from 'stream'
import { pipeline } from 'stream/promises'
import { Client } from 'minio'
import { checkedKey, contentTypeOf, FOLDERS, splitKey } from './file-keys.js'

const NOT_FOUND = new Set(['NotFound', 'NoSuchKey'])
/** The browser asks us again this long before its link to the bucket ends. */
const SPARE_SECONDS = 60

/** The client itself waits forever for a server that does not answer. */
const endingRequests = (protocol, idleMs) => ({
  request(options, onResponse) {
    const request = protocol.request(options, onResponse)
    request.setTimeout(idleMs, () => request.destroy(new Error('The bucket does not answer')))
    return request
  }
})

/** @param {{ endpoint: string, region?: string, bucket: string, accessKey: string, secretKey: string, idleMs?: number }} settings */
export function bucketStore({ endpoint, region = 'auto', bucket, accessKey, secretKey, idleMs = 60_000 }) {
  let client
  const s3 = () => { // on first use: the server first checks its settings and names what is missing
    if (client) return client
    const url = new URL(endpoint)
    const useSSL = url.protocol === 'https:'
    client = new Client({
      endPoint: url.hostname, port: Number(url.port) || (useSSL ? 443 : 80), useSSL, region, accessKey, secretKey,
      transport: endingRequests(useSSL ? https : http, idleMs)
    })
    return client
  }

  /** In one piece. The client would send a large file in parts, and cannot read how Railway's bucket confirms those. */
  async function sendStream(key, body, size) {
    const link = new URL(await store.linkTo(key, 3600, { method: 'PUT' }))
    const request = endingRequests(link.protocol === 'https:' ? https : http, idleMs)
      .request(link, { method: 'PUT', headers: { 'Content-Length': size, 'Content-Type': contentTypeOf(key) } })
    const answer = new Promise((resolve, reject) => { request.once('response', resolve).once('error', reject) })
    const refused = answer.then((response) => {
      response.resume()
      if (response.statusCode !== 200) throw new Error(`The bucket refused the file: ${response.statusCode}`)
    })
    try {
      await Promise.all([refused, pipeline(body, request)])
    } finally {
      body.destroy()
      request.destroy()
    }
  }

  const store = {
    kind: 'bucket',

    /** @param {Buffer|Readable} body @param {{ size?: number }} [opts] - size: needed for a stream */
    async put(key, body, { size = body.length } = {}) {
      if (!Buffer.isBuffer(body)) return sendStream(checkedKey(key), body, size)
      await s3().putObject(bucket, checkedKey(key), body, size, { 'Content-Type': contentTypeOf(key) })
    },

    async stat(key) {
      try {
        return { size: (await s3().statObject(bucket, checkedKey(key))).size }
      } catch (error) {
        if (NOT_FOUND.has(error.code)) return null
        throw error
      }
    },

    read: (key) => s3().getObject(bucket, checkedKey(key)),

    /** Replaces a file with the name `to`. */
    async move(from, to) {
      await s3().copyObject(bucket, checkedKey(to), `/${bucket}/${checkedKey(from)}`)
      await store.remove(from)
    },

    remove: (key) => s3().removeObject(bucket, checkedKey(key)),

    /** Uploads that nobody finished. */
    async removeUnfinished(before) {
      for await (const { name, lastModified } of s3().listObjectsV2(bucket, 'incoming/', true)) {
        if (splitKey(name) && lastModified < before) await store.remove(name)
      }
    },

    async list() {
      const found = []
      for (const folder of FOLDERS) {
        for await (const { name, size } of s3().listObjectsV2(bucket, `${folder}/`, true)) {
          if (splitKey(name)) found.push({ key: name, size })
        }
      }
      return found
    },

    /** A link to the file for whoever has it. Never log or store it. */
    linkTo(key, seconds, { method = 'GET' } = {}) {
      return s3().presignedUrl(method, bucket, checkedKey(key), seconds, method === 'PUT' ? {} : {
        'response-content-type': contentTypeOf(key),
        'response-content-disposition': 'inline',
        'response-cache-control': `private, max-age=${seconds}`
      })
    },

    /** Answers a request with the file (stream), or sends the browser to the bucket for `seconds`. */
    async respond(c, key, { seconds, headers = {}, stream = false } = {}) {
      if (!splitKey(key)) return c.json({ success: false, error: 'Not found' }, 404)
      const isHead = c.req.method === 'HEAD'
      if (!stream) {
        const link = await store.linkTo(key, seconds, { method: isHead ? 'HEAD' : 'GET' })
        return c.body(null, 302, { ...headers, Location: link, 'Cache-Control': `private, max-age=${Math.max(0, seconds - SPARE_SECONDS)}` })
      }
      const stat = await store.stat(key)
      if (!stat) return c.json({ success: false, error: 'Not found' }, 404)
      return c.body(isHead ? null : Readable.toWeb(await store.read(key)), 200, {
        'Content-Type': contentTypeOf(key), 'Content-Length': String(stat.size), ...headers
      })
    }
  }
  return store
}
