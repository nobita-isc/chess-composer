/** Serves the built client from the same address as the API. Does nothing when it has not been built. */

import fs from 'fs'
import path from 'path'
import { fileURLToPath } from 'url'
import { serveStatic } from '@hono/node-server/serve-static'

const DEFAULT_DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), '../../client/dist')

/** Hashed names never change; the page and its service worker must always be fresh, or an update never arrives. */
function cacheRule(file) {
  if (file.includes('/assets/')) return 'public, max-age=31536000, immutable'
  return /\.html$|\/(sw|registerSW|workbox-[^/]+)\.js$/.test(file) ? 'no-cache' : 'public, max-age=3600'
}

export function serveClient(app, dir = DEFAULT_DIR) {
  if (!fs.existsSync(path.join(dir, 'index.html'))) return false
  const send = serveStatic({ root: dir, onFound: (file, c) => c.set('clientFile', file.replaceAll('\\', '/')) })
  app.get('*', async (c, next) => {
    const response = await send(c, next)
    const file = c.get('clientFile')
    if (response && file) response.headers.set('Cache-Control', cacheRule(file))
    return response
  })
  return true
}
