/** Which course content a student account gets: only courses assigned to the student, and only the fields the screens read. */
import Database from 'better-sqlite3'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'fs'
import { tmpdir } from 'os'
import path from 'path'
import { Hono } from 'hono'
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { runMigrations } from '../src/database/migration-runner.js'
import { SqliteDriver } from '../src/database/drivers/sqlite-driver.js'

const holder = vi.hoisted(() => ({ db: null }))
vi.mock('../src/database/SqliteDatabase.js', () => ({ database: new Proxy({}, { get: (_t, key) => (typeof holder.db[key] === 'function' ? holder.db[key].bind(holder.db) : holder.db[key]) }) }))
const uploads = mkdtempSync(path.join(tmpdir(), 'chess-course-files-'))
mkdirSync(path.join(uploads, 'courses'))
writeFileSync(path.join(uploads, 'courses/real.pdf'), 'pdf')
vi.stubEnv('UPLOADS_DIR', uploads)
afterAll(() => { vi.unstubAllEnvs(); rmSync(uploads, { recursive: true }) })
const { default: courses } = await import('../src/routes/courses.js')
const { default: lessonContent } = await import('../src/routes/lesson-content.js')
const { recordUnknownFiles } = await import('../src/files/stored-files.js')

let raw
beforeEach(async () => {
  vi.spyOn(console, 'log').mockImplementation(() => {})
  holder.db = new SqliteDriver()
  raw = holder.db.db = new Database(':memory:')
  raw.pragma('foreign_keys = ON')
  await runMigrations(holder.db)
  await recordUnknownFiles()
  raw.exec(`
    INSERT INTO students (id, name, created_at, updated_at) VALUES ('s1', 'Mai', '', ''), ('s2', 'An', '', '');
    INSERT INTO courses (id, title, description, created_at, updated_at) VALUES ('mine', 'Forks', 'About forks', '', ''), ('other', 'Pins', NULL, '', '');
    INSERT INTO lessons (id, course_id, title, created_at) VALUES ('l1', 'mine', 'One', ''), ('l2', 'other', 'Two', '');
    INSERT INTO lesson_content (id, lesson_id, content_type, title, created_at) VALUES ('i1', 'l1', 'puzzle', 'Fork it', ''), ('i2', 'l2', 'puzzle', 'Pin it', '');
    INSERT INTO course_assignments VALUES ('a1', 'mine', 's1', '2026-01-01'), ('a2', 'other', 's2', '2026-01-01');
  `)
})

async function call(user, method, url, body) {
  const app = new Hono()
  app.use('*', async (c, next) => { c.set('user', { id: 'u', ...user }); await next() })
  app.route('/courses', courses)
  app.route('/', lessonContent)
  const res = await app.request(url, { method, headers: { 'Content-Type': 'application/json' }, body: method === 'GET' ? undefined : JSON.stringify(body ?? {}) })
  return { status: res.status, ...(await res.json()) }
}
const mai = { role: 'student', student_id: 's1' }
const admin = { role: 'admin', student_id: null }
const count = (table) => raw.prepare(`SELECT COUNT(*) AS n FROM ${table}`).get().n

describe('the teacher routes', () => {
  it.each(['/courses', '/courses/mine', '/courses/mine/lessons', '/lessons/l1/content', '/courses/mine/preview', '/courses/mine/assignments'])('%s is for admins only', async (url) => {
    expect((await call(mai, 'GET', url)).status).toBe(403)
    expect((await call(admin, 'GET', url)).status).toBe(200)
  })
})

describe('a student', () => {
  it('opens an assigned course and no other', async () => {
    expect((await call(mai, 'GET', '/my/courses')).data.map((c) => c.course_id)).toEqual(['mine'])
    expect((await call(mai, 'GET', '/my/courses/mine')).status).toBe(200)
    const other = await call(mai, 'GET', '/my/courses/other')
    expect(other.status).toBe(403)
    expect(other.data).toBeUndefined()
    expect(await call(mai, 'GET', '/my/courses/unknown')).toEqual(other)
  })

  it('completes and resets items of assigned courses only', async () => {
    for (const item of ['i2', 'unknown']) {
      expect((await call(mai, 'PUT', `/my/content/${item}/complete`, { course_id: 'mine' })).status).toBe(403)
      expect((await call(mai, 'PUT', `/my/content/${item}/reset`)).status).toBe(403)
    }
    expect(count('lesson_progress')).toBe(0)
    expect(count('student_gamification')).toBe(0)

    expect((await call(mai, 'PUT', '/my/content/i1/complete')).status).toBe(200)
    expect((await call(mai, 'GET', '/my/courses/mine')).data.lessons[0].completed_items).toBe(1)
    expect((await call(mai, 'PUT', '/my/content/i1/reset')).status).toBe(200)
    expect((await call(mai, 'GET', '/my/courses/mine')).data.lessons[0].completed_items).toBe(0)
    expect((await call(mai, 'GET', '/my/courses')).data[0].completed_items).toBe(0)
  })

  it('gets the points of the item, 10 when it has none, and keeps the puzzle result', async () => {
    raw.exec("UPDATE lesson_content SET xp_reward = 25 WHERE id = 'i1'")
    expect((await call(mai, 'PUT', '/my/content/i1/complete', { puzzle_result: '1' })).xp_earned).toBe(25)
    expect(raw.prepare('SELECT puzzle_result, xp_earned FROM lesson_progress').get()).toEqual({ puzzle_result: '1', xp_earned: 25 })
    raw.exec("UPDATE lesson_content SET xp_reward = NULL WHERE id = 'i1'")
    raw.exec('DELETE FROM lesson_progress')
    expect((await call(mai, 'PUT', '/my/content/i1/complete')).xp_earned).toBe(10)
  })

  it('gets the points of an item once, also after a reset or with two requests at the same time', async () => {
    const complete = async (body) => (await call(mai, 'PUT', '/my/content/i1/complete', body)).xp_earned
    const total = async () => (await call(mai, 'GET', '/my/gamification')).data.total_xp
    expect((await Promise.all([complete(), complete()])).sort()).toEqual([0, 10])
    expect(await complete()).toBe(0)
    await call(mai, 'PUT', '/my/content/i1/reset')
    expect(await complete({ puzzle_result: '1' })).toBe(0)
    expect(await total()).toBe(10)
    expect(raw.prepare('SELECT completed, puzzle_result, xp_earned FROM lesson_progress').all()).toEqual([{ completed: 1, puzzle_result: '1', xp_earned: 10 }])
    raw.exec("UPDATE student_gamification SET last_activity_date = '2020-01-01', current_streak = 0")
    await complete()
    expect((await call(mai, 'GET', '/my/gamification')).data.current_streak).toBe(1) // repeating still counts as activity
  })

  it('still gets the points with a second try when saving them failed', async () => {
    raw.exec("INSERT INTO student_gamification (student_id) VALUES ('s1')")
    raw.exec("CREATE TRIGGER no_points BEFORE UPDATE OF total_xp ON student_gamification BEGIN SELECT RAISE(ABORT, 'not now'); END")
    expect((await call(mai, 'PUT', '/my/content/i1/complete')).status).toBe(500)
    expect(count('lesson_progress')).toBe(0)
    raw.exec('DROP TRIGGER no_points')
    expect((await call(mai, 'PUT', '/my/content/i1/complete')).xp_earned).toBe(10)
    expect((await call(mai, 'GET', '/my/gamification')).data.total_xp).toBe(10)
  })

  it('gets the badge of the course the item belongs to, whatever the request names', async () => {
    const { new_badges: badges } = await call(mai, 'PUT', '/my/content/i1/complete', { course_id: 'other' })
    expect(badges).toEqual(expect.arrayContaining(['course-mine', 'first-course']))
    expect(badges).not.toContain('course-other')
  })

  it('gets the fields the screens read and no more', async () => {
    const [card] = (await call(mai, 'GET', '/my/courses')).data
    expect(Object.keys(card).sort()).toEqual(['completed_items', 'course_id', 'cover_fen', 'lesson_count', 'skill_level', 'title', 'total_items'])
    const { lessons, ...course } = (await call(mai, 'GET', '/my/courses/mine')).data
    expect(Object.keys(course).sort()).toEqual(['id', 'title'])
    const { content, ...lesson } = lessons[0]
    expect(Object.keys(lesson).sort()).toEqual(['completed_items', 'id', 'title'])
    expect(Object.keys(content[0]).sort()).toEqual(['completed', 'content_type', 'description', 'file_path', 'id', 'puzzle_challenges', 'puzzle_fen', 'puzzle_hints',
      'puzzle_instruction', 'puzzle_moves', 'puzzle_video_url', 'quiz_data', 'title', 'video_url', 'xp_reward'])
  })
})

it('gets the content of an item as the teacher saved it', async () => {
  const saved = {
    content_type: 'puzzle', title: 'All fields', description: '## Notes', xp_reward: 20, video_url: 'https://example.com/v', file_path: '/uploads/courses/a.pdf',
    quiz_data: '[{"question":"?"}]', puzzle_fen: 'fen', puzzle_moves: 'Qxf7#', puzzle_hints: '[{"move":"Qxf7#","hint":"Look at f7"}]',
    puzzle_instruction: 'Mate in one', puzzle_video_url: 'https://example.com/p', puzzle_challenges: '[{"title":"One"},{"title":"Two"}]'
  }
  const { id } = (await call(admin, 'POST', '/lessons/l1/content', { ...saved, quiz_data: JSON.parse(saved.quiz_data) })).data
  const item = (await call(mai, 'GET', '/my/courses/mine')).data.lessons[0].content.find((i) => i.id === id)
  expect(item).toEqual({ id, ...saved, completed: 0 })
})

describe('taking a course away from a student', () => {
  it('closes the course for this student only and keeps the progress for a later assignment', async () => {
    raw.exec("INSERT INTO course_assignments VALUES ('a3', 'mine', 's2', '2026-01-01')")
    await call(mai, 'PUT', '/my/content/i1/complete')
    expect((await call(mai, 'DELETE', '/courses/mine/assignments/s1')).status).toBe(403)
    for (let i = 0; i < 2; i++) expect((await call(admin, 'DELETE', '/courses/mine/assignments/s1')).status).toBe(200) // the second one finds nothing
    expect((await call(mai, 'GET', '/my/courses')).data).toEqual([])
    expect((await call(mai, 'GET', '/my/courses/mine')).status).toBe(403)
    expect((await call(admin, 'GET', '/courses/mine/assignments')).data.map((a) => a.student_id)).toEqual(['s2'])

    await call(admin, 'POST', '/courses/mine/assign', { studentIds: ['s1'] })
    expect((await call(mai, 'GET', '/my/courses')).data[0].completed_items).toBe(1)
  })
})

it('files have a key for the student and in the preview, and none in the editor', async () => {
  const file = '/uploads/courses/real.pdf'
  const fields = { video_url: `https://app.example${file}`, file_path: file, puzzle_video_url: file, description: `[Sheet](${file})`, puzzle_challenges: JSON.stringify([{ puzzle_video_url: file }]) }
  const { id } = (await call(admin, 'POST', '/lessons/l1/content', { content_type: 'pdf', title: 'Sheet', ...fields })).data
  const itemOf = (course) => course.lessons[0].content.find((i) => i.id === id)
  const key = expect.stringMatching(/\/uploads\/courses\/real\.pdf\?key=\d+\.[\w-]{43}/)
  const withKeys = Object.fromEntries(Object.keys(fields).map((name) => [name, key]))
  expect(itemOf((await call(mai, 'GET', '/my/courses/mine')).data)).toMatchObject(withKeys)
  expect(itemOf((await call(admin, 'GET', '/courses/mine/preview')).data)).toMatchObject(withKeys)
  const inEditor = async (item = id) => (await call(admin, 'GET', '/lessons/l1/content')).data.find((i) => i.id === item)
  expect(await inEditor()).toMatchObject(fields)
  const copied = itemOf((await call(mai, 'GET', '/my/courses/mine')).data).video_url
  expect((await call(admin, 'PUT', `/content/${id}`, { video_url: copied })).status).toBe(200)
  expect((await inEditor()).video_url).toBe(file)
  const copy = (await call(admin, 'POST', '/lessons/l1/content', { content_type: 'pdf', title: 'Copy', file_path: copied })).data
  expect((await inEditor(copy.id)).file_path).toBe(file)
})

it('an account without a student record gets nothing', async () => {
  for (const nobody of [{ role: 'student', student_id: null }, admin]) for (const [method, url] of [['GET', '/my/courses'], ['GET', '/my/courses/mine'], ['PUT', '/my/content/i1/complete'], ['PUT', '/my/content/i1/reset']]) {
    expect(await call(nobody, method, url)).toEqual({ status: 403, success: false, error: 'Student account required' }) // the courses page looks for this text
  }
})
