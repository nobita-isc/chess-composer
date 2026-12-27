/**
 * courses.js — Course management for admins; students use the /my routes of lesson-content.js
 */

import { Hono } from 'hono'
import { courseRepository } from '../lessons/CourseRepository.js'
import { withFileLinks } from '../lessons/student-course-view.js'
import { requireRole } from '../middleware/roleMiddleware.js'
import { emptyNumbersAsNull, wholeNumberProblem } from '../shared/whole-numbers.js'

const courses = new Hono()

// ==================== Admin Routes ====================

courses.get('/', requireRole('admin'), async (c) => {
  try {
    const courseList = await courseRepository.findAllCourses()
    return c.json({ success: true, data: courseList })
  } catch (error) {
    return c.json({ success: false, error: error.message }, 500)
  }
})

courses.post('/', requireRole('admin'), async (c) => {
  try {
    const { title, description, skill_level, thumbnail_url } = await c.req.json()
    if (!title?.trim()) return c.json({ success: false, error: 'Title is required' }, 400)
    const result = await courseRepository.createCourse({ title: title.trim(), description, skill_level, thumbnail_url })
    return c.json({ success: true, data: result.data }, 201)
  } catch (error) {
    return c.json({ success: false, error: error.message }, 500)
  }
})

courses.get('/:id', requireRole('admin'), async (c) => {
  try {
    const course = await courseRepository.findCourseById(c.req.param('id'))
    if (!course) return c.json({ success: false, error: 'Course not found' }, 404)
    const lessons = await courseRepository.findLessonsByCourse(course.id)
    return c.json({ success: true, data: { ...course, lessons } })
  } catch (error) {
    return c.json({ success: false, error: error.message }, 500)
  }
})

courses.put('/:id', requireRole('admin'), async (c) => {
  try {
    const data = await c.req.json()
    const result = await courseRepository.updateCourse(c.req.param('id'), data)
    if (!result.success) return c.json(result, 404)
    return c.json({ success: true })
  } catch (error) {
    return c.json({ success: false, error: error.message }, 500)
  }
})

courses.delete('/:id', requireRole('admin'), async (c) => {
  try {
    const result = await courseRepository.deleteCourse(c.req.param('id'))
    if (!result.success) return c.json(result, 404)
    return c.json({ success: true })
  } catch (error) {
    return c.json({ success: false, error: error.message }, 500)
  }
})

// ==================== Lessons ====================

courses.get('/:id/lessons', requireRole('admin'), async (c) => {
  try {
    const lessons = await courseRepository.findLessonsByCourse(c.req.param('id'))
    return c.json({ success: true, data: lessons })
  } catch (error) {
    return c.json({ success: false, error: error.message }, 500)
  }
})

courses.post('/:id/lessons', requireRole('admin'), async (c) => {
  try {
    const data = emptyNumbersAsNull(await c.req.json(), ['order_index'])
    const problem = wholeNumberProblem(data, ['order_index'])
    if (problem) return c.json({ success: false, error: problem }, 400)
    if (!data.title?.trim()) return c.json({ success: false, error: 'Title is required' }, 400)
    const result = await courseRepository.createLesson(c.req.param('id'), { ...data, title: data.title.trim() })
    return c.json({ success: true, data: result.data }, 201)
  } catch (error) {
    return c.json({ success: false, error: error.message }, 500)
  }
})

// ==================== Assignments ====================

courses.post('/:id/assign', requireRole('admin'), async (c) => {
  try {
    const { studentIds } = await c.req.json()
    if (!Array.isArray(studentIds) || studentIds.length === 0) {
      return c.json({ success: false, error: 'studentIds array is required' }, 400)
    }
    const results = await Promise.all(studentIds.map(sid => courseRepository.assignCourse(c.req.param('id'), sid)))
    return c.json({ success: true, assigned: results.filter(r => r.success).length })
  } catch (error) {
    return c.json({ success: false, error: error.message }, 500)
  }
})

courses.get('/:id/assignments', requireRole('admin'), async (c) => {
  try {
    const assignments = await courseRepository.findAssignmentsByCourse(c.req.param('id'))
    return c.json({ success: true, data: assignments })
  } catch (error) {
    return c.json({ success: false, error: error.message }, 500)
  }
})

courses.delete('/:id/assignments/:studentId', requireRole('admin'), async (c) => {
  try {
    await courseRepository.unassignCourse(c.req.param('id'), c.req.param('studentId'))
    return c.json({ success: true })
  } catch (error) {
    return c.json({ success: false, error: error.message }, 500)
  }
})

// ==================== Preview ====================

courses.get('/:id/preview', requireRole('admin'), async (c) => {
  try {
    const course = await courseRepository.findCourseById(c.req.param('id'))
    if (!course) return c.json({ success: false, error: 'Course not found' }, 404)
    const lessons = await courseRepository.findLessonsByCourse(course.id)
    const lessonsWithContent = await Promise.all(lessons.map(async lesson => ({
      ...lesson,
      content: await courseRepository.findContentByLesson(lesson.id)
    })))
    return c.json({ success: true, data: { ...course, lessons: await withFileLinks(lessonsWithContent) } })
  } catch (error) {
    return c.json({ success: false, error: error.message }, 500)
  }
})

export default courses
