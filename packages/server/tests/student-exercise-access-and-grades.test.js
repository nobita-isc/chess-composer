/** Real routes, service and repository on a database in memory: who may touch an assignment, and when a grade is safe. */
import { beforeEach, describe, expect, it, vi } from 'vitest'
import Database from 'better-sqlite3'
import { Hono } from 'hono'

const shared = vi.hoisted(() => ({ db: null }))
vi.mock('../src/database/SqliteDatabase.js', () => {
  const database = {
    query: async (sql, params = []) => shared.db.prepare(sql).all(...params),
    queryOne: async (sql, params = []) => shared.db.prepare(sql).get(...params) ?? null,
    run: async (sql, params = []) => shared.db.prepare(sql).run(...params)
  }
  return { database }
})
// Uploads stay off the disk.
vi.mock('fs', async (original) => {
  const fs = await original()
  const fake = { ...fs.default, existsSync: () => true, mkdirSync: () => {}, writeFileSync: () => {}, unlinkSync: () => {} }
  return { ...fs, default: fake }
})
const { default: routes } = await import('../src/routes/student-exercises.js')

const row = () => shared.db.prepare('SELECT * FROM student_exercises WHERE id = ?').get('a1')
const as = (role, student_id = null) => {
  const app = new Hono()
  app.use('*', async (c, next) => { c.set('user', { id: 'u', username: 'u', role, student_id }); await next() })
  app.route('/', routes)
  const call = (path, method = 'GET', body) => app.request(path, { method, headers: { 'Content-Type': 'application/json' }, body: body && JSON.stringify(body) })
  call.form = (path, body) => app.request(path, { method: 'POST', body })
  return call
}
const ANSWERS = { score: 1, puzzleResults: '1,0', puzzleHints: '0,0' }

beforeEach(() => {
  shared.db = new Database(':memory:')
  shared.db.exec(`
    CREATE TABLE students (id TEXT PRIMARY KEY, name TEXT);
    CREATE TABLE weekly_exercises (id TEXT PRIMARY KEY, name TEXT, week_start TEXT, week_end TEXT, puzzle_ids TEXT);
    CREATE TABLE student_exercises (id TEXT PRIMARY KEY, student_id TEXT, exercise_id TEXT, score INTEGER, total_puzzles INTEGER,
      status TEXT, assigned_at TEXT, graded_at TEXT, notes TEXT, answer_pdf_path TEXT, puzzle_results TEXT, puzzle_hints TEXT, is_final INTEGER DEFAULT 0);
    INSERT INTO students VALUES ('s1', 'A'), ('s2', 'B');
    INSERT INTO weekly_exercises VALUES ('e1', 'W', '2026-01-05', '2026-01-11', 'p1,p2');
    INSERT INTO student_exercises (id, student_id, exercise_id, total_puzzles, status) VALUES ('a1', 's1', 'e1', 2, 'assigned');`)
})

describe('who may use an assignment', () => {
  const calls = [['/a1'], ['/a1/attempt', 'PUT', ANSWERS], ['/a1/notes', 'PUT', { notes: 'x' }], ['/a1/upload', 'POST', {}], ['/a1/download']]

  it.each(calls)('%s is closed to another student and to an account without a student', async (...call) => {
    const before = row()
    expect((await as('student', 's2')(...call)).status).toBe(403)
    expect((await as('student')(...call)).status).toBe(403)
    expect(row()).toEqual(before)
  })

  it('lets the owner and an admin in', async () => {
    expect((await as('student', 's1')('/a1/attempt', 'PUT', ANSWERS)).status).toBe(200)
    expect(row().puzzle_results).toBe('1,0')
    expect((await as('student', 's1')('/a1')).status).toBe(200)
    expect((await as('admin')('/a1')).status).toBe(200)
  })

  it('answers 404 when there is no such assignment', async () => {
    expect((await as('student', 's1')('/nope/attempt', 'PUT', ANSWERS)).status).toBe(404)
  })
})

describe('a grade', () => {
  const grade = () => as('admin')('/a1/grade', 'PUT', { score: 2, notes: 'Good', puzzleResults: '1,1' })

  it('is not replaced by answers that arrive later', async () => {
    await grade()
    const graded = row()
    const late = await as('student', 's1')('/a1/attempt', 'PUT', ANSWERS)
    expect(late.status).toBe(400)
    expect(row()).toEqual(graded)
  })

  it('keeps its status and feedback when a PDF or a note comes later', async () => {
    const upload = (role, student) => {
      const body = new FormData()
      body.append('file', new File(['%PDF-1.4'], 'work.pdf', { type: 'application/pdf' }))
      return as(role, student).form('/a1/upload', body)
    }
    await grade()
    const graded = row()
    expect((await upload('student', 's1')).status).toBe(400)
    expect((await as('student', 's1')('/a1/notes', 'PUT', { notes: 'mine' })).status).toBe(400)
    expect(row()).toEqual(graded)
    expect((await upload('admin')).status).toBe(200)
    expect(row()).toMatchObject({ status: 'graded', score: 2, answer_pdf_path: expect.stringContaining('answer_a1') })
    expect((await as('student', 's1')('/a1/attempt', 'PUT', ANSWERS)).status).toBe(400)
  })

  it('that lands between the check and the write of an answer is safe', async () => {
    await grade()
    const { exerciseRepository } = await import('../src/exercises/ExerciseRepository.js')
    const result = await exerciseRepository.updateStudentExercise('a1', { score: 0 }, { onlyOpen: true })
    expect(result.success).toBe(false)
    expect(row().score).toBe(2)
  })

  it('opens the exercise for the student again when it is reset', async () => {
    await grade()
    await as('admin')('/a1/mark-final', 'PUT')
    await as('admin')('/a1/reset-score', 'PUT')
    expect(row()).toMatchObject({ status: 'assigned', graded_at: null, score: 0, puzzle_results: null, is_final: 0, notes: 'Good' })
    expect((await as('student', 's1')('/a1/attempt', 'PUT', ANSWERS)).status).toBe(200)
  })
})
