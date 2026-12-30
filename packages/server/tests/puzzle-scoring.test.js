/** Each puzzle of a weekly exercise counts once, and help costs points: through the real routes on SQLite. */
import Database from 'better-sqlite3'
import { Hono } from 'hono'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const shared = vi.hoisted(() => ({ db: null }))
vi.mock('../src/database/SqliteDatabase.js', () => ({
  database: {
    query: async (sql, params = []) => shared.db.prepare(sql).all(...params),
    queryOne: async (sql, params = []) => shared.db.prepare(sql).get(...params) ?? null,
    run: async (sql, params = []) => shared.db.prepare(sql).run(...params)
  }
}))
const { default: routes } = await import('../src/routes/student-exercises.js')
const { pointsOf } = await import('../src/exercises/puzzle-points.js')

const row = () => shared.db.prepare('SELECT * FROM student_exercises').get()
const put = async (user, action, body) => {
  const app = new Hono()
  app.use('*', async (c, next) => { c.set('user', user); await next() })
  app.route('/', routes)
  return (await app.request(`/a1/${action}`, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: body && JSON.stringify(body) })).status
}
const student = (action, body) => put({ role: 'student', student_id: 's1' }, action, body)
const admin = (action, body) => put({ role: 'admin' }, action, body)
const attempt = (puzzleResults, puzzleHints, more) => student('attempt', { puzzleResults, puzzleHints, ...more })

beforeEach(() => {
  shared.db = new Database(':memory:')
  shared.db.exec(`
    CREATE TABLE students (id TEXT PRIMARY KEY, name TEXT);
    CREATE TABLE weekly_exercises (id TEXT PRIMARY KEY, week_start TEXT, week_end TEXT);
    CREATE TABLE student_exercises (id TEXT PRIMARY KEY, student_id TEXT, exercise_id TEXT, score INTEGER, total_puzzles INTEGER, status TEXT DEFAULT 'assigned',
      graded_at TEXT, notes TEXT, answer_pdf_path TEXT, puzzle_results TEXT, puzzle_hints TEXT, puzzle_wrongs TEXT, is_final INTEGER DEFAULT 0);
    INSERT INTO students VALUES ('s1', 'A');
    INSERT INTO weekly_exercises VALUES ('e1', '2026-01-05', '2026-01-11');
    INSERT INTO student_exercises (id, student_id, exercise_id, total_puzzles) VALUES ('a1', 's1', 'e1', 4);`)
})

it.each([['1', 0, 0, 1], ['1', 1, 0, 0.75], ['1', 2, 0, 0], ['0', 0, 0, 0], ['0', 1, 0, 0], ['0', 2, 0, 0], ['', 0, 0, 0], ['', 1, 0, 0],
  ['1', 0, 1, 0.5], ['1', 0, 7, 0.5], ['1', 1, 1, 0.5], ['1', 2, 1, 0], ['0', 0, 2, 0], ['', 0, 2, 0]])(
  'result "%s" with help %i and %i wrong moves is worth %d', (result, help, wrongs, points) => expect(pointsOf({ result, help, wrongs })).toBe(points))

describe('answers of a student', () => {
  it('remember a hint before the puzzle is solved, also when a new page knows nothing of it', async () => {
    await attempt(',,,', '1,,,')
    await attempt('1,,,', '0,0,0,0')
    expect(row()).toMatchObject({ score: 0.75, puzzle_results: '1,,,', puzzle_hints: '1,0,0,0' })
  })

  it('count once: a settled puzzle takes no other result, no help and no score from the browser', async () => {
    await attempt('1,0,,', '0,2,0,0')
    expect(await attempt('0,1,1,', '2,1,0,0', { score: 4, puzzleWrongs: '3,3,0,0' })).toBe(200)
    expect(row()).toMatchObject({ score: 2, puzzle_results: '1,0,1,', puzzle_hints: '0,2,0,0', puzzle_wrongs: '0,0,0,0' })
  })

  it('settle a puzzle whose solution was opened, whatever is sent with it', async () => {
    await attempt('1,,,', '2,,,')
    await attempt('1,,,', '0,,,')
    expect(row()).toMatchObject({ score: 0, puzzle_results: '0,,,', puzzle_hints: '2,0,0,0' })
  })

  it('keep the number of wrong moves until the puzzle is solved, which then gives half a point', async () => {
    await attempt(',,,', '', { puzzleWrongs: '1,,,' })
    await attempt(',,,', '', { puzzleWrongs: '3,,,' })
    expect(row()).toMatchObject({ score: 0, puzzle_results: ',,,', puzzle_wrongs: '3,0,0,0' })
    await attempt('1,,,', '', { puzzleWrongs: '2,,,' }) // a second tab that saw fewer
    expect(row()).toMatchObject({ score: 0.5, puzzle_results: '1,,,', puzzle_wrongs: '3,0,0,0' })
  })

  it('from a page that still settles a puzzle after a wrong move count as one wrong move', async () => {
    await attempt('0,,,', '')
    expect(row()).toMatchObject({ puzzle_results: ',,,', puzzle_wrongs: '1,0,0,0' })
    await attempt('1,,,', '')
    expect(row().score).toBe(0.5)
  })

  it('leave a puzzle settled that went wrong before wrong moves were counted', async () => {
    shared.db.exec("UPDATE student_exercises SET puzzle_results = '0,,,', puzzle_hints = '0,0,0,0'")
    await attempt('1,1,,', '')
    expect(row()).toMatchObject({ score: 1, puzzle_results: '0,1,,' })
  })

  it('are all kept when two tabs save at the same moment', async () => {
    await Promise.all([attempt('1,,,', ''), attempt(',1,,', ',1'), attempt(',,,', '', { puzzleWrongs: ',,2,' })])
    expect(row()).toMatchObject({ score: 1.75, puzzle_results: '1,1,,', puzzle_wrongs: '0,0,2,0' })
  })

  it('are open again after a reset', async () => {
    await attempt('0,0,0,', '2,2,2,', { puzzleWrongs: ',,,2' })
    await admin('reset-score')
    await attempt('1,,,1', '')
    expect(row()).toMatchObject({ score: 2, puzzle_results: '1,,,1', puzzle_wrongs: '0,0,0,0' })
  })

  it('are not refused when the database fails, so the browser keeps them', async () => {
    const prepare = shared.db.prepare.bind(shared.db)
    shared.db.prepare = (sql) => { if (sql.startsWith('UPDATE')) throw new Error('Connection terminated'); return prepare(sql) }
    expect(await attempt('1,,,', '')).toBe(500)
  })

  it('refuse unknown help and a number of wrong moves that is none', async () => {
    expect(await attempt('1,,,', '3,,,')).toBe(400)
    expect(await attempt('1,,,', '', { puzzleWrongs: '-1,,,' })).toBe(400)
  })
})

describe('the final score', () => {
  it('is the sum of the points; open puzzles count 0, feedback stays', async () => {
    await attempt('1,1,0,', '0,1,2,0')
    await admin('notes', { notes: 'Good' })
    expect(await admin('finalize')).toBe(200)
    expect(row()).toMatchObject({ score: 1.75, status: 'graded', notes: 'Good', graded_at: expect.any(String) })
    expect(await attempt(',,,1', '')).toBe(400)
  })

  it('keeps a grade typed in at the same moment', async () => {
    await attempt('1,,,', '')
    const prepare = shared.db.prepare.bind(shared.db)
    let graded = false
    shared.db.prepare = (sql) => { // the other teacher's grade lands between reading and writing
      if (sql.startsWith('UPDATE') && !graded) { graded = true; prepare("UPDATE student_exercises SET score = 3, status = 'graded'").run() }
      return prepare(sql)
    }
    expect(await admin('finalize')).toBe(400)
    expect(row().score).toBe(3)
  })

  it('is for the teacher only, and not for an exercise that is graded', async () => {
    expect(await student('finalize')).toBe(403)
    await admin('grade', { score: 4 })
    expect(await admin('finalize')).toBe(400)
    expect(row().score).toBe(4)
  })

  it.each([['is_final = 1'], ["status = 'submitted'"]])('works with %s', async (change) => {
    await attempt('1,,,', '')
    shared.db.exec(`UPDATE student_exercises SET ${change}`)
    expect(await admin('finalize')).toBe(200)
    expect(row()).toMatchObject({ score: 1, status: 'graded' })
  })
})

describe('marks by hand', () => {
  it('go one after another, keep the answers without a mark, and count the help', async () => {
    await attempt(',1,,', '0,1,0,2')
    expect(await admin('grade', { score: 0, puzzleResults: '1,,,' })).toBe(200)
    expect(row()).toMatchObject({ score: 1.75, puzzle_results: '1,1,,0' })
    shared.db.exec('UPDATE student_exercises SET is_final = 1')
    expect(await admin('grade', { score: 0, puzzleResults: '0,1,1,1' })).toBe(200)
    expect(row()).toMatchObject({ score: 1.75, puzzle_results: '0,1,1,1', status: 'graded' }) // the opened solution stays 0
  })

  it('count the wrong moves', async () => {
    await attempt(',,,', '', { puzzleWrongs: '2,,,' })
    await admin('grade', { score: 0, puzzleResults: '1,1,,' })
    expect(row()).toMatchObject({ score: 1.5, puzzle_wrongs: '2,0,0,0' })
  })

  it('a score typed in may have quarters, nothing finer', async () => {
    expect(await admin('grade', { score: 2.75 })).toBe(200)
    expect(row().score).toBe(2.75)
    expect(await admin('grade', { score: 2.3 })).toBe(400)
  })
})
