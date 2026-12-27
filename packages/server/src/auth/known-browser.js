/**
 * Remembers in a signed cookie that a browser has logged in to an account before.
 * Its failed logins are counted apart, so wrong passwords typed by others do not lock its owner out.
 * One cookie per account, because computers are shared.
 */

import { createHash, randomUUID } from 'crypto'
import { deleteCookie, getCookie, setCookie } from 'hono/cookie'
import { isProduction } from '../config/production-checks.js'
import { authService } from './AuthService.js'

const PREFIX = 'known_browser_'
const PATH = '/api/auth'
const DAYS = 180
const MAX_ACCOUNTS = 20 // the request headers have a size limit

const nameOf = (username) => username.trim().toLowerCase()
const cookieOf = (username) => PREFIX + createHash('sha256').update(nameOf(username)).digest('hex').slice(0, 12)

/** @returns {string|null} id of the browser, when it is known for this username */
export function knownBrowser(c, username) {
  const known = authService.verifyToken(getCookie(c, cookieOf(username)) ?? '')
  return known?.type === 'browser' && known.username === nameOf(username) ? known.id : null
}

export function rememberBrowser(c, username) {
  if (knownBrowser(c, username)) return
  const others = Object.keys(getCookie(c)).filter((name) => name.startsWith(PREFIX) && name !== cookieOf(username))
  for (const name of others.slice(0, Math.max(0, others.length - MAX_ACCOUNTS + 1))) deleteCookie(c, name, { path: PATH })
  setCookie(c, cookieOf(username), authService.generateBrowserToken({ id: randomUUID(), username: nameOf(username) }, `${DAYS}d`), {
    httpOnly: true, secure: isProduction(), sameSite: 'Strict', path: PATH, maxAge: DAYS * 24 * 60 * 60
  })
}
