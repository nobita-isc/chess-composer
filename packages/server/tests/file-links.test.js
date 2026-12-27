/** Uploaded lesson files are sent only for a link the server signed. */
import Database from 'better-sqlite3'
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'fs'
import { tmpdir } from 'os'
import path from 'path'
import { marked } from 'marked'
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { SqliteDriver } from '../src/database/drivers/sqlite-driver.js'
import { runMigrations } from '../src/database/migration-runner.js'

const holder = vi.hoisted(() => ({ db: null }))
vi.mock('../src/database/SqliteDatabase.js', () => ({ database: { query: (...args) => holder.db.query(...args), run: (...args) => holder.db.run(...args) } }))

let root, signFileLinks, signFileLinksInMarkdown, withoutKeys, files, hideKeys, stored, signerFor
beforeAll(async () => {
  root = mkdtempSync(path.join(tmpdir(), 'chess-links-'))
  for (const dir of ['videos', 'courses']) mkdirSync(path.join(root, dir))
  writeFileSync(path.join(root, 'videos/17_ab.mp4'), '0123456789')
  writeFileSync(path.join(root, 'videos/18_cd.mp4'), 'other')
  writeFileSync(path.join(root, 'courses/17_ab.mp4'), 'course')
  writeFileSync(path.join(root, 'answer.pdf'), 'answer')
  vi.stubEnv('UPLOADS_DIR', root)
  vi.resetModules()
  vi.spyOn(console, 'log').mockImplementation(() => {})
  holder.db = new SqliteDriver()
  holder.db.db = new Database(':memory:')
  await runMigrations(holder.db)
  stored = await import('../src/files/stored-files.js')
  await stored.recordUnknownFiles()
  ;({ withoutKeys, hideKeys, fileLinkSignerFor: signerFor } = await import('../src/lessons/file-links.js'))
  ;({ sign: signFileLinks, signMarkdown: signFileLinksInMarkdown } = await signerFor([VIDEO]))
  ;({ default: files } = await import('../src/routes/lesson-files.js'))
})
afterAll(() => { vi.unstubAllEnvs(); rmSync(root, { recursive: true }) })
beforeEach(() => { vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-01-01T10:20:00Z') }); return () => vi.useRealTimers() })

const VIDEO = '/uploads/videos/17_ab.mp4'
const get = (url, options) => files.request(url.replace('/uploads', ''), options)

describe('a file', () => {
  it('is sent for its signed link, whole or in parts, and kept by the own browser only', async () => {
    const link = signFileLinks(VIDEO)
    const whole = await get(link)
    expect([whole.status, await whole.text(), whole.headers.get('Cache-Control')]).toEqual([200, '0123456789', 'private, max-age=20400'])
    expect(whole.headers.get('Last-Modified')).toBeTruthy()
    const part = await get(link, { headers: { Range: 'bytes=2-4' } })
    expect([part.status, await part.text()]).toEqual([206, '234'])
    expect((await get(link, { method: 'HEAD' })).status).toBe(200)
  })

  it('is refused without a key, with a changed one, and with the key of another file', async () => {
    const key = signFileLinks(VIDEO).split('?key=')[1]
    const [ends, signature] = key.split('.')
    const refused = [
      VIDEO, `${VIDEO}?key=`, `${VIDEO}?key=x`, `${VIDEO}?key=${ends}`, `${VIDEO}?key=${ends}.`, `${VIDEO}?key=.${signature}`,
      `${VIDEO}?key=${Number(ends) + 1}.${signature}`, `${VIDEO}?key=${key}x`, `${VIDEO}?key=${ends}.${'é'.repeat(signature.length)}`,
      `/uploads/videos/18_cd.mp4?key=${key}`, `/uploads/courses/17_ab.mp4?key=${key}`, '/uploads/videos/none.mp4', '/uploads/videos/..%2Fanswer.pdf'
    ]
    for (const url of refused) {
      const response = await get(url)
      expect(response.headers.get('Cache-Control')).toBe('no-store')
      expect([response.status, await response.json()], url).toEqual([403, { success: false, error: 'This link has ended. Open the lesson again.' }])
    }
  })

  it('has a link that stays the same within an hour and ends after 5 to 6 hours', async () => {
    const link = signFileLinks(VIDEO)
    vi.setSystemTime(new Date('2026-01-01T10:59:00Z'))
    expect(signFileLinks(VIDEO)).toBe(link)
    vi.setSystemTime(new Date('2026-01-01T15:59:59Z'))
    expect((await get(link)).status).toBe(200)
    vi.setSystemTime(new Date('2026-01-01T16:00:00Z'))
    expect((await get(link)).status).toBe(403)
  })
})

describe('signing a text', () => {
  const signed = () => signFileLinks(VIDEO)

  it.each([
    ['https://app.example/uploads/videos/17_ab.mp4', () => signed()],
    ['http://localhost:3000/uploads/videos/17_ab.mp4', () => signed()],
    ['/uploads/videos/17_ab.mp4?key=1.old', () => signed()],
    ['HTTPS://App.example/uploads/videos/17_ab.mp4', () => signed()],
    ['Video:https://app.example/uploads/videos/17_ab.mp4', () => `Video:${signed()}`],
    ['/uploads/videos/17_ab.mp4#t=30.', () => `${signed()}#t=30.`],
    ['/uploads/videos/17_ab.mp4?key=1.old#t=30', () => `${signed()}#t=30`],
    ['https://app.example/uploads/videos/17_ab.mp4?x=1&y=2', () => signed()],
    ['[{"puzzle_video_url":"/uploads/videos/17_ab.mp4"}]', () => `[{"puzzle_video_url":"${signed()}"}]`]
  ])('%s', (text, expected) => {
    expect(signed()).toMatch(/^\/uploads\/videos\/17_ab\.mp4\?key=\d+\.[\w-]{43}$/)
    expect(signFileLinks(text)).toBe(expected())
  })

  it.each([
    'https://youtu.be/abc', '/uploads/videos/none.mp4', '/uploads/answer.pdf', '/uploads/videos/../answer.pdf', '/uploads/videos/', 'plain',
    'https://other.example/files/uploads/videos/17_ab.mp4', '/api/uploads/videos/17_ab.mp4', '', null, undefined, 5
  ])('leaves %j as it is', (text) => {
    expect(signFileLinks(text)).toBe(text)
  })
})

describe('signing notes', () => {
  const URL_ = `https://app.example${VIDEO}`

  it.each([
    [`See ${URL_}.`], [`See <${URL_}>!`], [`(${URL_})`], [`[Clip](${URL_})`], [`[Clip](<${URL_}>)`], [`[Clip](${VIDEO} "Title")`], [`[Clip][1]\n\n[1]: ${URL_}`],
    [`<a href="${URL_}">Clip</a>`], [`<a class=x href=${VIDEO}>Clip</a>`], [`[${URL_}](${URL_})`], [`[See ${URL_}](${URL_})`], [`[See ${URL_}][1]\n\n[1]: ${URL_}`],
    [`Video:${URL_}`], [`Video = ${URL_}`], [`_${URL_}_`], [`**${URL_}?x=1**`], [`HTTPS://App.example${VIDEO}`], [`[${URL_}]`], [`- [ ] ${URL_}`]
  ])('%s has one link that opens', (markdown) => {
    const html = marked.parse(signFileLinksInMarkdown(markdown))
    const links = [...html.matchAll(/href="?([^"\s>]*)/g)].map(([, href]) => href)
    expect(links).toEqual([signFileLinks(VIDEO)])
  })

  it('marks and full stops around an address stay outside of the link', () => {
    const link = (end = '') => `[17_ab.mp4](${signFileLinks(VIDEO)}${end})`
    expect(signFileLinksInMarkdown(`_${URL_}_ **${URL_}?x=1** ${URL_}#t=30.`)).toBe(`_${link()}_ **${link()}** ${link('#t=30')}.`)
  })

  it('images show, the rest of the text stays', () => {
    expect(marked.parse(signFileLinksInMarkdown(`![](${VIDEO})`))).toContain(`src="${signFileLinks(VIDEO)}"`)
    for (const text of ['## Forks\n- **one** https://youtu.be/abc', `Type ${VIDEO}`, `Type \`${URL_}\``, `https://other.example/files${VIDEO}`, 'https://app.example/uploads/videos/none.mp4', null]) expect(signFileLinksInMarkdown(text)).toBe(text)
  })
})

describe('which files get a link', () => {
  it('are those that a text names, also when an underscore of markdown follows, found with one query', async () => {
    const query = vi.spyOn(holder.db, 'query')
    const { sign, signMarkdown } = await signerFor([`_https://app.example${VIDEO}_`, null, 7, '{"a":"/uploads/courses/17_ab.mp4"}', '/uploads/videos/none.mp4'])
    expect(query).toHaveBeenCalledTimes(1)
    query.mockRestore()
    expect(signMarkdown(`_https://app.example${VIDEO}_`)).toContain('?key=')
    expect(sign('/uploads/courses/17_ab.mp4')).toContain('?key=')
    expect(sign('/uploads/videos/none.mp4')).toBe('/uploads/videos/none.mp4')
  })

  it('are not the deleted ones, and an open link to one stops working', async () => {
    const other = '/uploads/videos/18_cd.mp4'
    const link = (await signerFor([other])).sign(other)
    expect((await get(link)).status).toBe(200)
    await stored.markFileDeleted('videos/18_cd.mp4')
    expect((await signerFor([other])).sign(other)).toBe(other)
    expect((await get(link)).status).toBe(404)
    await stored.recordUnknownFiles() // a restart does not bring it back
    expect((await get(link)).status).toBe(404)
  })
})

describe('the table of stored files', () => {
  const file = (key) => path.join(root, key)
  const has = async (key) => (await stored.existingFiles([key])).has(key)

  it('keeps a video deleted that it did not know', async () => {
    writeFileSync(file('videos/30_x.mp4'), 'late')
    await stored.markFileDeleted('videos/30_x.mp4')
    await stored.recordUnknownFiles()
    expect(await has('videos/30_x.mp4')).toBe(false)
  })

  it('forgets a file that is gone from the folder, until it is back', async () => {
    writeFileSync(file('videos/31_x.mp4'), 'a')
    expect((await stored.recordUnknownFiles()).added).toBe(1)
    rmSync(file('videos/31_x.mp4'))
    expect(await stored.recordUnknownFiles()).toEqual({ added: 0, gone: 1 })
    expect(await has('videos/31_x.mp4')).toBe(false)
    writeFileSync(file('videos/31_x.mp4'), 'a')
    await stored.recordUnknownFiles()
    expect(await has('videos/31_x.mp4')).toBe(true)
  })

  it('keeps no file that it could not record', async () => {
    const { run } = holder.db
    holder.db.run = async () => { throw new Error('database gone') }
    await expect(stored.saveFile('videos/32_x.mp4', Buffer.from('a'))).rejects.toThrow('database gone')
    holder.db.run = run
    expect(existsSync(file('videos/32_x.mp4'))).toBe(false)
  })
})

it('a copied key is not stored', () => {
  const data = { title: 'Q?key=1', video_url: signFileLinks(VIDEO), puzzle_challenges: [{ puzzle_video_url: `https://app.example${signFileLinks(VIDEO)}` }], xp_reward: 5 }
  expect(withoutKeys(data)).toEqual({ ...data, video_url: VIDEO, puzzle_challenges: [{ puzzle_video_url: `https://app.example${VIDEO}` }] })
  expect(withoutKeys({ description: `One\n${signFileLinks(VIDEO)}` }).description).toBe(`One\n${VIDEO}`)
  const other = { video_url: 'https://other.example/files/uploads/videos/a.mp4?key=abc', file_path: null }
  expect(withoutKeys(other)).toEqual(other)
})

it('keys and tokens are hidden in the log', () => {
  expect(hideKeys(`--> GET ${signFileLinks(VIDEO)} 200`)).toBe(`--> GET ${VIDEO}?key=*** 200`)
  expect(hideKeys('<-- GET /api/x?a=1&token=abc.def')).toBe('<-- GET /api/x?a=1&token=***')
})
