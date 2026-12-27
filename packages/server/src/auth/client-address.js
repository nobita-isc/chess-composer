/** The internet address a request comes from, as a key for counting. */

import { getConnInfo } from '@hono/node-server/conninfo'
import { isProduction } from '../config/production-checks.js'

/** One household or phone has a whole IPv6 /64 network, so its addresses count as one. */
export function addressKey(address) {
  const text = address.trim().slice(0, 100).toLowerCase()
  const mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/.exec(text)
  if (mapped) return mapped[1]
  if (!text.includes(':')) return text
  const [head, tail] = text.split('::')
  const groups = head ? head.split(':') : []
  if (tail !== undefined) {
    const end = tail ? tail.split(':') : []
    while (groups.length + end.length < 8) groups.push('0')
    groups.push(...end)
  }
  return `${groups.slice(0, 4).map((group) => group.replace(/^0+(?=.)/, '')).join(':')}::/64`
}

/** In production the proxy in front sets X-Real-IP; anywhere else a client could write it itself. */
export function clientAddress(c) {
  const fromProxy = isProduction() ? c.req.header('X-Real-IP') : null
  return addressKey(fromProxy || getConnInfo(c).remote.address || 'unknown')
}
