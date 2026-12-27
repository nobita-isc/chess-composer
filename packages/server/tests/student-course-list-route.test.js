/** GET /my/courses gives each course the board position its card shows. */
import { describe, it, expect, vi } from 'vitest'
import { Hono } from 'hono'

vi.mock('../src/lessons/CourseRepository.js', () => ({
  courseRepository: { findAssignmentsByStudent: vi.fn(), getStudentCourseProgress: vi.fn() }
}))
const { courseRepository } = await import('../src/lessons/CourseRepository.js')
const { default: lessonContent } = await import('../src/routes/lesson-content.js')

async function coverOf(progress) {
  courseRepository.findAssignmentsByStudent.mockResolvedValue([{ course_id: 'c1', title: 'Forks' }])
  courseRepository.getStudentCourseProgress.mockResolvedValue(progress)
  const app = new Hono()
  app.use('*', async (c, next) => { c.set('user', { id: 'u1', role: 'student', student_id: 's1' }); await next() })
  app.route('/', lessonContent)
  const res = await app.request('/my/courses')
  expect(res.status).toBe(200)
  return (await res.json()).data[0].cover_fen
}

describe('course card position', () => {
  it('is the first puzzle of the course', async () => {
    expect(await coverOf([{ puzzle_fen: null }, { puzzle_fen: 'first' }, { puzzle_fen: 'second' }])).toBe('first')
  })
  it('is null for a course without puzzles', async () => {
    expect(await coverOf([{ puzzle_fen: null }])).toBeNull()
  })
})
