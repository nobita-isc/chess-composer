/**
 * Opens an artboard, or the app with canned API answers.
 */

import fs from 'fs'
import path from 'path'
import { fileURLToPath } from 'url'
import { PIECE_IMAGES } from '../../packages/client/src/puzzles/staticBoard.js'

const here = path.dirname(fileURLToPath(import.meta.url))
const design = path.resolve(here, '../../plans/261227-0009-chess-trainer-design-implementation/design')
const { P: PIECE_FILES } = await import(path.join(design, 'generator/lib.mjs'))
const pieceByFile = Object.fromEntries(Object.entries(PIECE_FILES).map(([piece, file]) => [file, PIECE_IMAGES[piece[0] + piece[1].toUpperCase()]]))

const settle = async (page) => {
  await page.mouse.move(0, 0)
  await page.evaluate(() => document.fonts.ready)
  await page.waitForTimeout(150)
}

export async function openArtboard(page, board) {
  await page.route('http://artboard.test/**', (route) => {
    const { pathname } = new URL(route.request().url())
    if (pathname.startsWith('/_blob/')) {
      return route.fulfill({ contentType: 'image/svg+xml', body: Buffer.from(pieceByFile[pathname.slice(7)].split(',')[1], 'base64') })
    }
    if (pathname.endsWith('.dc.html')) {
      return route.fulfill({ contentType: 'text/html', body: fs.readFileSync(path.join(design, 'artboards', path.basename(pathname)), 'utf8') })
    }
    return route.fulfill({ status: 404, body: '' })
  })
  await page.goto(`http://artboard.test/${board}.dc.html`)
  await settle(page)
}

const token = (claims) => ['{"alg":"none"}', JSON.stringify({ exp: 4102444800, ...claims }), 'x'].map((s) => Buffer.from(s).toString('base64url')).join('.')
const USERS = {
  admin: { id: 'u1', username: 'Admin User', role: 'admin' },
  student: { id: 'u2', username: 'Tanaka', role: 'student', student_id: 's1' }
}

/**
 * @param {object} screen - { hash, role, api, ready, prepare }
 *   api: { 'GET /path': answer | (request) => answer }
 * @returns {Promise<string[]>} API calls no answer was given for
 */
export async function openApp(page, { hash = '', role, api = {}, storage = {}, ready, prepare }) {
  const unanswered = []
  await page.clock.setFixedTime(new Date('2026-03-18T10:00:00'))
  await page.addInitScript((entries) => Object.entries(entries).forEach(([k, v]) => localStorage.setItem(k, v)), storage)
  if (role) await page.addInitScript((t) => { localStorage.setItem('chess_access_token', t); localStorage.setItem('chess_refresh_token', t) }, token(USERS[role]))
  await page.route(/^http:\/\/localhost:\d+\/api\//, (route) => {
    const request = route.request()
    const call = `${request.method()} ${new URL(request.url()).pathname.replace(/^\/api/, '')}`
    if (call === 'GET /profile' && !(call in api)) { const { username, role: own } = USERS[role]; return route.fulfill({ json: { success: true, data: { username, role: own, display_name: null, avatar: null, student_name: null } } }) }
    if (!(call in api)) { unanswered.push(call); return route.fulfill({ status: 404, json: { success: false, error: `No answer for ${call}` } }) }
    const answer = typeof api[call] === 'function' ? api[call](request) : api[call]
    return route.fulfill({ json: { success: true, data: answer } })
  })
  await page.goto(`/#${hash}`)
  if (ready) await page.locator(ready).first().waitFor()
  if (prepare) await prepare(page)
  await settle(page)
  return unanswered
}
