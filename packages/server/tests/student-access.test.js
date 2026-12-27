/** Student accounts reach what their screens use; the rest of the teacher's data stays closed. */
import { Hono } from 'hono'
import { describe, expect, it, vi } from 'vitest'

const assigned = vi.hoisted(() => ({ s1: ['e1'] }))
vi.mock('../src/database/SqliteDatabase.js', () => ({
  database: {
    name: 'sqlite',
    isReady: () => true,
    query: async () => [],
    queryScalar: async () => 0,
    run: async () => ({ changes: 1 }),
    queryOne: async (sql, params) => (sql.includes('student_exercises') && !assigned[params[0]]?.includes(params[1]) ? null : { id: 'x', puzzle_ids: 'p1' })
  }
}))
const routes = Object.fromEntries(await Promise.all(['students', 'puzzles', 'reports', 'exercises'].map(async (name) => [name, (await import(`../src/routes/${name}.js`)).default])))

const status = async (role, studentId, method, url) => {
  const app = new Hono()
  app.use('*', async (c, next) => { c.set('user', { id: 'u', role, student_id: studentId }); await next() })
  for (const [name, route] of Object.entries(routes)) app.route(`/${name}`, route)
  return (await app.request(url, { method, headers: { 'Content-Type': 'application/json' }, body: method === 'GET' || method === 'DELETE' ? undefined : '{}' })).status
}

const closed = [
  ['GET', '/students'], ['POST', '/students'], ['GET', '/students/s1'], ['PUT', '/students/s1'], ['DELETE', '/students/s1'], ['GET', '/students/s1/performance'],
  ['POST', '/puzzles'], ['GET', '/puzzles/custom/stats'], ['POST', '/puzzles/generate'], ['GET', '/puzzles/p1'],
  ['PUT', '/puzzles/p1/block'], ['PUT', '/puzzles/p1/unblock'], ['PUT', '/puzzles/p1/fen'],
  ['POST', '/reports'], ['GET', '/reports'], ['GET', '/reports/stats'], ['PUT', '/reports/1/dismiss'], ['DELETE', '/reports/1'],
  ['GET', '/exercises'], ['GET', '/exercises/current-week'], ['GET', '/exercises/e1/assignments'], ['POST', '/exercises'], ['PUT', '/exercises/e1'], ['DELETE', '/exercises/e1'],
  ['POST', '/exercises/e1/assign'], ['GET', '/exercises/e2'], ['GET', '/exercises/e2/pdf'],
  ['GET', '/students/s2/exercises'], ['GET', '/students/s2/theme-analytics']
]
const open = [['GET', '/students/s1/exercises'], ['GET', '/students/s1/theme-analytics'], ['GET', '/exercises/e1']]

describe('a student', () => {
  it.each(closed)('is refused: %s %s', async (method, url) => {
    expect(await status('student', 's1', method, url)).toBe(403)
    expect(await status('admin', null, method, url)).not.toBe(403)
  })
  it.each(open)('is let in: %s %s', async (method, url) => expect(await status('student', 's1', method, url)).not.toBe(403))
  it('without a student record sees no exercise', async () => {
    expect(await status('student', null, 'GET', '/exercises/e1')).toBe(403)
    expect(await status('student', undefined, 'GET', '/students/undefined/exercises')).toBe(403)
  })
})
