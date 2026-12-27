/** Where this server keeps uploaded files: a folder, or a bucket with FILE_STORE=bucket. */

import { UPLOADS_DIR } from '../config/uploads-dir.js'
import { bucketStore } from './bucket-store.js'
import { diskStore } from './disk-store.js'

const SETTINGS = { endpoint: 'ENDPOINT', region: 'REGION', bucket: 'BUCKET', accessKey: 'ACCESS_KEY', secretKey: 'SECRET_KEY' }

export const bucketSettings = (prefix = 'S3_', env = process.env) =>
  Object.fromEntries(Object.entries(SETTINGS).map(([field, name]) => [field, env[prefix + name] || undefined]))

/** @returns {string[]} what is wrong with the settings; never contains a value */
export function fileStoreProblems(env = process.env) {
  if (!['disk', 'bucket', undefined, ''].includes(env.FILE_STORE)) return ['FILE_STORE must be disk or bucket']
  if (env.FILE_STORE !== 'bucket') return []
  const problems = Object.values(SETTINGS).filter((name) => name !== 'REGION' && !env[`S3_${name}`]).map((name) => `FILE_STORE=bucket needs S3_${name}`)
  if (env.S3_ENDPOINT && !/^https?:\/\/[^/]/.test(env.S3_ENDPOINT)) problems.push('S3_ENDPOINT must begin with https://')
  return problems
}

export const fileStore = process.env.FILE_STORE === 'bucket' ? bucketStore(bucketSettings()) : diskStore(UPLOADS_DIR)
