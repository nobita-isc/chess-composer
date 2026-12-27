/** Copies uploaded files from one store to another, and proves that both are the same. */

import { createHash } from 'crypto'

/** @returns {Promise<string>} SHA-256 of a stored file */
export async function checksum(store, key) {
  const hash = createHash('sha256')
  for await (const chunk of await store.read(key)) hash.update(chunk)
  return hash.digest('hex')
}

/** @returns {Promise<string>} the SHA-256 of both @throws when the copy is not the same */
export async function copyFile(from, to, { key, size }) {
  await to.put(key, await from.read(key), { size })
  const [source, copy] = await Promise.all([checksum(from, key), checksum(to, key)])
  if (source !== copy) {
    await to.remove(key) // or the next look at name and size would take it for a good one
    throw new Error('The copy is not the same as the file')
  }
  return source
}
