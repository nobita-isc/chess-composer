/** Every route family against the real server on an empty Postgres, as in production. */
import { execFileSync } from 'child_process'
import { fileURLToPath } from 'url'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'fs'
import { tmpdir } from 'os'
import path from 'path'
import pg from 'pg'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { createTemporaryDatabase } from '../../test-utils/temporary-postgres.js'
import { startServer } from '../../test-utils/server-process.js'
import { jpegOf } from '../../test-utils/small-jpeg.js'
import { PUBLIC_PASSWORD } from '../../src/auth/public-defaults.js'

const ADMIN_PASSWORD = 'Admin-for-this-test-1'
const STUDENT_PASSWORD = 'Student-test-1'
const FEN = 'r1bqkbnr/pppp1ppp/2n5/4p3/2B1P3/5Q2/PPPP1PPP/RNB1K1NR w KQkq - 2 3'
const PGN = '[White "A"]\n[Black "B"]\n[Result "1-0"]\n\n1. e4 e5 2. Qh5 Nc6 3. Bc4 Nf6 4. Qxf7# 1-0'

let temporary, server, uploads
const token = {}
const id = {}

async function call(who, method, url, body) {
  const form = body instanceof FormData
  const response = await fetch(`${server.base}${url}`, {
    method,
    headers: { ...(token[who] && { Authorization: `Bearer ${token[who]}` }), ...(body && !form && { 'Content-Type': 'application/json' }) },
    body: form ? body : body && JSON.stringify(body)
  })
  const text = await response.text()
  let json = null
  try { json = JSON.parse(text) } catch { /* a file */ }
  return { status: response.status, json, data: json?.data, text, headers: response.headers }
}
const ok = async (...args) => {
  const result = await call(...args)
  expect(result.status, `${args[1]} ${args[2]}: ${result.text.slice(0, 200)}`).toBeLessThan(300)
  return result
}
const login = async (who, username, password) => {
  token[who] = (await ok(null, 'POST', '/api/auth/login', { username, password })).data.access_token
}

beforeAll(async () => {
  temporary = await createTemporaryDatabase()
  uploads = mkdtempSync(path.join(tmpdir(), 'chess-uploads-'))
  mkdirSync(path.join(uploads, 'videos'))
  writeFileSync(path.join(uploads, 'videos/1_old.mp4'), 'from before')
  const settings = {
    NODE_ENV: 'production', DATABASE_URL: temporary.url, UPLOADS_DIR: uploads,
    JWT_SECRET: 'only-for-this-test-0123456789-0123456789'
  }
  server = await startServer(settings)
  const command = fileURLToPath(new URL('../../src/cli/set-admin-password.js', import.meta.url))
  execFileSync(process.execPath, [command], { input: `${ADMIN_PASSWORD}\n`, env: { PATH: process.env.PATH, ...settings }, stdio: ['pipe', 'pipe', 'inherit'] })
  await login('admin', 'admin', ADMIN_PASSWORD)
})
afterAll(async () => {
  await server?.stop()
  await temporary?.drop()
  if (uploads) rmSync(uploads, { recursive: true })
})

describe('the app on an empty Postgres', () => {
  it('manages students and accounts, and names duplicates', async () => {
    id.student = (await ok('admin', 'POST', '/api/students', { name: 'Mai', email: 'mai@example.com', skill_level: 'beginner' })).data.id
    id.other = (await ok('admin', 'POST', '/api/students', { name: 'Ben' })).data.id
    await ok('admin', 'PUT', `/api/students/${id.student}`, { notes: 'Plays e4' })
    expect((await ok('admin', 'GET', '/api/students')).data).toHaveLength(2)

    const account = { username: 'mai', password: STUDENT_PASSWORD, role: 'student', student_id: id.student }
    id.user = (await ok('admin', 'POST', '/api/users', account)).data.id
    const again = await call('admin', 'POST', '/api/users', { ...account, student_id: id.other })
    expect(again.status).toBe(400)
    expect(again.json.error).toMatch(/username/i)
    expect((await call('admin', 'PUT', `/api/users/${id.user}`, { username: 'admin' })).status).toBe(400)
    await ok('admin', 'PUT', `/api/users/${id.user}`, { username: 'mai2' })
    expect((await ok('admin', 'GET', '/api/users')).data).toHaveLength(2)
    await ok('admin', 'GET', `/api/users/${id.user}`)
    await login('student', 'mai2', STUDENT_PASSWORD)
    await ok('student', 'GET', '/api/auth/me')
  })

  it('refuses the public default password for anybody', async () => {
    const account = { username: 'ben', password: PUBLIC_PASSWORD, role: 'student', student_id: id.other }
    expect((await call('admin', 'POST', '/api/users', account)).status).toBe(400)
    expect((await call('admin', 'PUT', `/api/users/${id.user}`, { password: PUBLIC_PASSWORD })).status).toBe(400)
  })

  it('creates, finds, reports and blocks puzzles', async () => {
    const puzzle = (extra) => ({ fen: FEN, moves: ['Qxf7#'], themes: ['mateIn1', 'short'], rating: 1500, ...extra })
    id.puzzle = (await ok('admin', 'POST', '/api/puzzles', puzzle({ id: 'customOne' }))).data.id
    const duplicate = await call('admin', 'POST', '/api/puzzles', puzzle({ id: id.puzzle }))
    expect(duplicate.status).toBe(400)
    await ok('admin', 'POST', '/api/puzzles', puzzle({ id: 'customTwo' }))
    await ok('admin', 'GET', '/api/puzzles/custom/stats')
    expect((await ok('admin', 'POST', '/api/puzzles/generate', { theme: 'mateIn1', count: 5 })).data).toHaveLength(2)
    expect((await call('admin', 'POST', '/api/puzzles/generate', { count: 5, minRating: 1000.5 })).status).toBe(400)

    const report = (await ok('admin', 'POST', '/api/reports', { puzzleId: id.puzzle, reason: 'wrong_solution' })).data
    expect(report.reportId).toEqual(expect.any(Number))
    expect(JSON.stringify((await ok('admin', 'GET', '/api/reports')).data)).toContain(id.puzzle)
    await ok('admin', 'GET', '/api/reports/stats')
    await ok('admin', 'PUT', `/api/reports/${report.reportId}/dismiss`)
    await ok('admin', 'DELETE', `/api/reports/${report.reportId}`)

    await ok('admin', 'PUT', '/api/puzzles/customTwo/block')
    const left = (await ok('admin', 'POST', '/api/puzzles/generate', { theme: 'mateIn1', count: 5 })).data
    expect(left).toHaveLength(1)
    await ok('admin', 'PUT', '/api/puzzles/customTwo/unblock')
    await ok('admin', 'PUT', '/api/puzzles/customTwo/fen', { fen: FEN })
    await ok('admin', 'GET', '/api/puzzles/customTwo')
    for (const page of ['', '/categories', '/stats']) await ok('admin', 'GET', `/api/themes${page}`)
  })

  it('keeps an uploaded lesson file and opens it for a signed link', async () => {
    const form = new FormData()
    form.append('file', new File(['%PDF-1'], 'plan.pdf', { type: 'application/pdf' }))
    const { file_path: address } = (await ok('admin', 'POST', '/api/content/upload', form)).data
    const course = (await ok('admin', 'POST', '/api/courses', { title: 'Files' })).data.id
    const lesson = (await ok('admin', 'POST', `/api/courses/${course}/lessons`, { title: 'One' })).data.id
    await ok('admin', 'POST', `/api/lessons/${lesson}/content`, { content_type: 'pdf', title: 'Plan', file_path: address })
    await ok('admin', 'POST', `/api/lessons/${lesson}/content`, { content_type: 'video', title: 'Old', video_url: '/uploads/videos/1_old.mp4' })
    const [{ file_path: link }, { video_url: old }] = (await ok('admin', 'GET', `/api/courses/${course}/preview`)).data.lessons[0].content
    expect((await ok('admin', 'GET', old)).text).toBe('from before') // found when the server started
    expect(link).toContain('?key=')
    expect((await ok('admin', 'GET', link)).text).toBe('%PDF-1')
  })

  it('takes a large video in the three steps of an upload', async () => {
    const size = 13 * 1024 * 1024 // more than other requests may have
    const { id: upload, url, headers } = (await ok('admin', 'POST', '/api/file-uploads', { kind: 'video', name: 'large.mp4', type: 'video/mp4', size })).data
    expect((await fetch(`${server.base}${url}`, { method: 'PUT', headers, body: Buffer.alloc(size) })).status).toBe(200)
    const video = (await ok('admin', 'POST', '/api/videos', { id: upload })).data
    expect(Number(video.file_size)).toBe(size)
    expect((await ok('admin', 'POST', '/api/videos', { id: upload })).data.id).toBe(video.id)
    expect((await call('student', 'POST', '/api/file-uploads', { kind: 'video', name: 'a.mp4', type: 'video/mp4', size })).status).toBe(403)
    await ok('admin', 'DELETE', `/api/videos/${video.id}`)
  })

  it('runs an exercise from creation to grade', async () => {
    id.exercise = (await ok('admin', 'POST', '/api/exercises', { puzzleIds: ['customOne', 'customTwo'], name: 'Week 1' })).data.id
    const { assigned, errors } = (await ok('admin', 'POST', `/api/exercises/${id.exercise}/assign`, { studentIds: [id.student] })).data
    expect(errors).toEqual([])
    id.assignment = assigned[0].id
    await ok('admin', 'PUT', `/api/exercises/${id.exercise}`, { name: 'Week one' })
    for (const page of ['', '/current-week', `/${id.exercise}`, `/${id.exercise}/assignments`]) await ok('admin', 'GET', `/api/exercises${page}`)
    expect((await ok('student', 'GET', `/api/exercises/${id.exercise}/pdf`)).text).toMatch(/^%PDF/)

    const mine = `/api/student-exercises/${id.assignment}`
    await ok('student', 'PUT', `${mine}/attempt`, { puzzleResults: ',', puzzleHints: '1,' })
    const both = await Promise.all([{ puzzleResults: '1,', puzzleWrongs: '2,' }, { puzzleResults: ',0', puzzleHints: ',2' }].map((body) => ok('student', 'PUT', `${mine}/attempt`, body)))
    expect(both).toHaveLength(2)
    expect((await ok('student', 'GET', mine)).data).toMatchObject({ score: 0.5, puzzle_results: '1,0', puzzle_hints: '1,2', puzzle_wrongs: '2,0' })
    await ok('student', 'PUT', `${mine}/notes`, { notes: 'Hard' })
    const form = new FormData()
    form.append('file', new File(['%PDF-1.4 answer'], 'answer.pdf', { type: 'application/pdf' }))
    await ok('student', 'POST', `${mine}/upload`, form)
    expect((await ok('student', 'GET', `${mine}/download`)).text).toBe('%PDF-1.4 answer')
    expect((await ok('admin', 'PUT', `${mine}/finalize`)).data).toMatchObject({ score: 0.75, status: 'graded' })
    await ok('admin', 'PUT', `${mine}/grade`, { score: 1.25, notes: 'Good' })
    await ok('admin', 'PUT', `${mine}/mark-final`)
    await ok('student', 'GET', `/api/students/${id.student}/exercises`)
    await ok('student', 'GET', `/api/students/${id.student}/theme-analytics`)
    await ok('admin', 'GET', `/api/students/${id.student}/performance`)
    await ok('admin', 'PUT', `${mine}/reset-score`)
  })

  it('assigns an exercise once when two requests come at the same moment', async () => {
    const assign = () => ok('admin', 'POST', `/api/exercises/${id.exercise}/assign`, { studentIds: [id.other] })
    const results = await Promise.all([assign(), assign(), assign(), assign()])
    expect(results.flatMap((r) => r.data.assigned)).toHaveLength(1)
    expect(results.flatMap((r) => r.data.errors).every((e) => e.includes('already assigned'))).toBe(true)
  })

  it('runs a course from creation to badges', async () => {
    id.course = (await ok('admin', 'POST', '/api/courses', { title: 'Openings' })).data.id
    await ok('admin', 'PUT', `/api/courses/${id.course}`, { description: 'First moves' })
    id.lesson = (await ok('admin', 'POST', `/api/courses/${id.course}/lessons`, { title: 'One' })).data.id
    await ok('admin', 'PUT', `/api/lessons/${id.lesson}`, { title: 'Lesson one' })
    expect((await call('admin', 'PUT', `/api/lessons/${id.lesson}`, { order_index: 1.5 })).status).toBe(400)
    expect((await call('admin', 'PUT', `/api/lessons/${id.lesson}`, { order_index: '' })).status).toBe(400)
    const add = async (extra) => (await ok('admin', 'POST', `/api/lessons/${id.lesson}/content`, { title: 'Item', content_type: 'puzzle', puzzle_fen: FEN, ...extra })).data.id
    const items = [await add({ duration_min: '' }), await add({ xp_reward: '20' }), await add({ content_type: 'quiz', quiz_data: [{ q: '?' }] })]
    expect((await call('admin', 'PUT', `/api/content/${items[0]}`, { duration_min: 2.5 })).status).toBe(400)
    expect((await call('admin', 'PUT', `/api/content/${items[0]}`, { order_index: '' })).status).toBe(400)
    await ok('admin', 'PUT', `/api/content/${items[0]}`, { duration_min: '3', puzzle_hints: ['Look at f7'] })

    const order = [items[2], items[0], items[1]]
    const { json: { error } } = await call('admin', 'PUT', `/api/lessons/${id.lesson}/reorder`, { orderedIds: order, contentIds: order, ids: order })
    expect(error).toBeUndefined()
    expect((await ok('admin', 'GET', `/api/lessons/${id.lesson}/content`)).data.map((i) => i.id)).toEqual(order)

    const twice = await ok('admin', 'POST', `/api/courses/${id.course}/assign`, { studentIds: [id.student, id.student] })
    expect(twice.json.assigned).toBe(1)
    for (const page of ['', `/${id.course}`, `/${id.course}/lessons`, `/${id.course}/assignments`, `/${id.course}/preview`]) await ok('admin', 'GET', `/api/courses${page}`)

    const done = (item) => ok('student', 'PUT', `/api/my/content/${item}/complete`, { puzzle_result: '1', course_id: id.course })
    await Promise.all(items.map(done)) // the first completions arrive together: one gamification row, no error
    await Promise.all([done(items[0]), done(items[0])])
    await ok('student', 'GET', '/api/my/courses')
    expect((await ok('student', 'GET', `/api/my/courses/${id.course}`)).data.lessons[0].completed_items).toBe(3)
    expect((await ok('student', 'GET', '/api/my/gamification')).data.total_xp).toBe(40)
    await ok('student', 'PUT', `/api/my/content/${items[0]}/reset`)
    expect((await ok('student', 'GET', `/api/my/courses/${id.course}`)).data.lessons[0].completed_items).toBe(2)
    expect((await done(items[0])).json.xp_earned).toBe(0)

    const extra = await add({ xp_reward: 5 })
    expect((await Promise.all([done(extra), done(extra)])).map((r) => r.json.xp_earned).sort()).toEqual([0, 5])
    expect((await ok('student', 'GET', '/api/my/gamification')).data.total_xp).toBe(45)

    await ok('admin', 'DELETE', `/api/courses/${id.course}/assignments/${id.student}`)
    expect((await call('student', 'GET', `/api/my/courses/${id.course}`)).status).toBe(403)
    await ok('admin', 'POST', `/api/courses/${id.course}/assign`, { studentIds: [id.student] })
    expect((await ok('student', 'GET', `/api/my/courses/${id.course}`)).data.lessons[0].completed_items).toBe(4)
  })

  it('stores videos and course files, and serves parts of them', async () => {
    const upload = (field, name, type, content) => {
      const form = new FormData()
      form.append('file', new File([content], name, { type }))
      return ok('admin', 'POST', field, form)
    }
    const video = (await upload('/api/videos/upload', 'Opening Trap.mp4', 'video/mp4', '0123456789')).data
    expect((await ok('admin', 'GET', '/api/videos?q=opening')).data).toHaveLength(1)
    await ok('admin', 'PUT', `/api/videos/${video.id}`, { folder: 'Traps' })
    expect((await ok('admin', 'GET', '/api/videos/folders')).data).toHaveLength(1)
    const pdf = (await upload('/api/content/upload', 'a.pdf', 'application/pdf', '%PDF-1.4 course')).data

    const course = (await ok('admin', 'POST', '/api/courses', { title: 'Files' })).data
    const lesson = (await ok('admin', 'POST', `/api/courses/${course.id}/lessons`, { title: 'One' })).data
    await ok('admin', 'POST', `/api/lessons/${lesson.id}/content`, { content_type: 'video', title: 'Clip', video_url: video.url })
    await ok('admin', 'POST', `/api/lessons/${lesson.id}/content`, { content_type: 'pdf', title: 'Sheet', file_path: pdf.file_path })
    const [clip, sheet] = (await ok('admin', 'GET', `/api/courses/${course.id}/preview`)).data.lessons[0].content
    const get = (url, headers) => fetch(`${server.base}${url}`, { headers })
    const part = await get(clip.video_url, { Range: 'bytes=-3' })
    expect([part.status, await part.text(), part.headers.get('Referrer-Policy')]).toEqual([206, '789', 'no-referrer'])
    expect(await (await get(sheet.file_path)).text()).toBe('%PDF-1.4 course')
    for (const url of [video.url, pdf.file_path]) expect((await get(url)).status).toBe(403)

    await ok('admin', 'DELETE', `/api/videos/${video.id}`)
    expect((await get(clip.video_url)).status).toBe(404)
    await ok('admin', 'DELETE', `/api/courses/${course.id}`)
  })

  it('stores game analyses', async () => {
    const [game] = (await ok('student', 'POST', '/api/game-analyses', { pgn: PGN })).data
    await ok('student', 'PUT', `/api/game-analyses/${game.id}/analysis`, { analysis: { moves: [] }, accuracyWhite: 91.4, accuracyBlack: 40.2, engine: 'sf', depth: 14 })
    expect((await call('student', 'PUT', `/api/game-analyses/${game.id}/analysis`, { depth: 14.5 })).status).toBe(400)
    expect((await ok('student', 'GET', `/api/game-analyses/${game.id}`)).data.accuracy_white).toBeCloseTo(91.4)
    expect((await ok('student', 'GET', '/api/game-analyses')).data).toHaveLength(1)
    await ok('student', 'DELETE', `/api/game-analyses/${game.id}`)
  })

  it('goes on after the database drops its connections', async () => {
    const client = new pg.Client({ connectionString: temporary.url })
    await client.connect()
    await client.query('SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname = current_database() AND pid <> pg_backend_pid()')
    await client.end()
    await expect.poll(async () => (await call('admin', 'GET', '/api/students')).status).toBe(200)
  })

  it('lets people change their name, photo and password', async () => {
    const image = jpegOf(256, 256)
    await ok('admin', 'POST', '/api/users', { username: 'second_admin', password: ADMIN_PASSWORD, role: 'admin' })
    const session = async (password) => (await ok(null, 'POST', '/api/auth/login', { username: 'second_admin', password })).data
    const before = await session(ADMIN_PASSWORD)
    token.second = before.access_token
    await ok('second', 'PUT', '/api/profile', { display_name: 'Hà' })
    await ok('second', 'PUT', '/api/profile/avatar', { image })
    expect((await ok('second', 'GET', '/api/profile')).data).toMatchObject({ username: 'second_admin', display_name: 'Hà', avatar: image })
    const { data } = await ok('second', 'PUT', '/api/auth/password', { current_password: ADMIN_PASSWORD, new_password: 'Changed-by-me-1' })
    expect((await call(null, 'POST', '/api/auth/refresh', { refresh_token: before.refresh_token })).status).toBe(401)
    await ok(null, 'POST', '/api/auth/refresh', { refresh_token: data.refresh_token })
    await session('Changed-by-me-1')
  })

  it('keeps tokens out of the log and sends the safety headers', async () => {
    const { headers } = await call(null, 'GET', `/api/auth/me?token=${token.admin}`)
    expect(headers.get('x-content-type-options')).toBe('nosniff')
    expect(headers.get('strict-transport-security')).toBeTruthy()
    expect(server.output()).not.toContain(token.admin)
    expect(server.output()).not.toContain(ADMIN_PASSWORD)
    expect(server.output()).toContain('no admin account yet')
  })

  it('deletes with everything that hangs on it', async () => {
    await ok('admin', 'DELETE', `/api/lessons/${id.lesson}`)
    await ok('admin', 'DELETE', `/api/courses/${id.course}`)
    await ok('admin', 'DELETE', `/api/exercises/${id.exercise}`)
    await ok('admin', 'DELETE', `/api/students/${id.student}`)
    expect((await call(null, 'POST', '/api/auth/login', { username: 'mai2', password: STUDENT_PASSWORD })).status).toBe(401)
  })

  it('stops cleanly', async () => {
    expect(await server.stop()).toBe(0)
  })
})
