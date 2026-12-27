/**
 * lesson-content.js — Lesson CRUD, content management, and student progress routes
 */

import { Hono } from 'hono'
import { courseRepository } from '../lessons/CourseRepository.js'
import { withoutKeys } from '../lessons/file-links.js'
import { studentCourse, studentCourseCard } from '../lessons/student-course-view.js'
import { requireRole } from '../middleware/roleMiddleware.js'
import path from 'path'
import { finishUpload, inTurn } from '../files/uploads.js'
import { uploadProblem } from './file-uploads.js'
import { saveFile } from '../files/stored-files.js'
import { emptiedFieldProblem, emptyNumbersAsNull, wholeNumberProblem } from '../shared/whole-numbers.js'

/** A file of the video library or of a course, as the picker returns it. */
const LIBRARY_FILE = /^\/uploads\/(videos|courses)\/[\w-][\w.-]*$/
const WHOLE_NUMBERS = ['order_index', 'file_size', 'duration_min', 'xp_reward']

/** The same answer for courses of others and for unknown ids. */
const notAssigned = (c) => c.json({ success: false, error: 'This course is not assigned to you' }, 403)

const lessonContent = new Hono()

// ==================== Admin: Lesson Management ====================

lessonContent.put('/lessons/:id', requireRole('admin'), async (c) => {
  try {
    const data = await c.req.json()
    const problem = wholeNumberProblem(data, ['order_index']) ?? emptiedFieldProblem(data, 'order_index')
    if (problem) return c.json({ success: false, error: problem }, 400)
    const result = await courseRepository.updateLesson(c.req.param('id'), data)
    if (!result.success) return c.json(result, 404)
    return c.json({ success: true })
  } catch (error) {
    return c.json({ success: false, error: error.message }, 500)
  }
})

lessonContent.delete('/lessons/:id', requireRole('admin'), async (c) => {
  try {
    const result = await courseRepository.deleteLesson(c.req.param('id'))
    if (!result.success) return c.json(result, 404)
    return c.json({ success: true })
  } catch (error) {
    return c.json({ success: false, error: error.message }, 500)
  }
})

// ==================== Admin: Content Items ====================

lessonContent.get('/lessons/:id/content', requireRole('admin'), async (c) => {
  try {
    const content = await courseRepository.findContentByLesson(c.req.param('id'))
    return c.json({ success: true, data: content })
  } catch (error) {
    return c.json({ success: false, error: error.message }, 500)
  }
})

lessonContent.post('/lessons/:id/content', requireRole('admin'), async (c) => {
  try {
    const data = emptyNumbersAsNull(withoutKeys(await c.req.json()), WHOLE_NUMBERS)
    const problem = wholeNumberProblem(data, WHOLE_NUMBERS)
    if (problem) return c.json({ success: false, error: problem }, 400)
    if (!data.content_type) return c.json({ success: false, error: 'content_type required' }, 400)
    if (!data.title?.trim()) return c.json({ success: false, error: 'title required' }, 400)
    const valid = ['video', 'pdf', 'puzzle', 'quiz']
    if (!valid.includes(data.content_type)) return c.json({ success: false, error: `content_type must be: ${valid.join(', ')}` }, 400)
    if (data.description && typeof data.description === 'string' && data.description.length > 10000) {
      return c.json({ success: false, error: 'Description too long (max 10,000 characters)' }, 400)
    }
    const result = await courseRepository.createContent(c.req.param('id'), { ...data, title: data.title.trim() })
    return c.json({ success: true, data: result.data }, 201)
  } catch (error) {
    return c.json({ success: false, error: error.message }, 500)
  }
})

lessonContent.put('/content/:id', requireRole('admin'), async (c) => {
  try {
    const data = emptyNumbersAsNull(withoutKeys(await c.req.json()), WHOLE_NUMBERS)
    const problem = wholeNumberProblem(data, WHOLE_NUMBERS) ?? emptiedFieldProblem(data, 'order_index')
    if (problem) return c.json({ success: false, error: problem }, 400)
    if (data.description && typeof data.description === 'string' && data.description.length > 10000) {
      return c.json({ success: false, error: 'Description too long (max 10,000 characters)' }, 400)
    }
    if (data.video_url && !LIBRARY_FILE.test(data.video_url)) {
      try {
        const u = new URL(data.video_url)
        if (!['http:', 'https:'].includes(u.protocol)) throw new Error('Protocol not allowed')
      } catch {
        return c.json({ success: false, error: 'video_url must be a valid http or https URL' }, 400)
      }
    }
    const result = await courseRepository.updateContent(c.req.param('id'), data)
    if (!result.success) return c.json(result, 404)
    return c.json({ success: true })
  } catch (error) {
    return c.json({ success: false, error: error.message }, 500)
  }
})

lessonContent.delete('/content/:id', requireRole('admin'), async (c) => {
  try {
    const result = await courseRepository.deleteContent(c.req.param('id'))
    if (!result.success) return c.json(result, 404)
    return c.json({ success: true })
  } catch (error) {
    return c.json({ success: false, error: error.message }, 500)
  }
})

lessonContent.put('/lessons/:id/reorder', requireRole('admin'), async (c) => {
  try {
    const { orderedIds } = await c.req.json()
    if (!Array.isArray(orderedIds)) return c.json({ success: false, error: 'orderedIds array required' }, 400)
    const result = await courseRepository.reorderContent(c.req.param('id'), orderedIds)
    return c.json(result)
  } catch (error) {
    return c.json({ success: false, error: error.message }, 500)
  }
})

// ==================== File Upload ====================

lessonContent.post('/content/upload', requireRole('admin'), async (c) => {
  try {
    const body = await c.req.parseBody()
    const file = body['file']
    if (!file || typeof file === 'string') return c.json({ success: false, error: 'No file uploaded' }, 400)

    const maxSize = 100 * 1024 * 1024
    const buffer = Buffer.from(await file.arrayBuffer())
    if (buffer.length > maxSize) return c.json({ success: false, error: 'File too large (max 100MB)' }, 400)

    const ext = path.extname(file.name || '').toLowerCase()
    const allowed = ['.mp4', '.pdf', '.png', '.jpg', '.jpeg', '.webm']
    if (!allowed.includes(ext)) return c.json({ success: false, error: `File type ${ext} not allowed` }, 400)

    const filename = `${Date.now()}_${Math.random().toString(36).substring(2, 8)}${ext}`
    await saveFile(`courses/${filename}`, buffer)

    return c.json({
      success: true,
      data: { file_path: `/uploads/courses/${filename}`, file_name: file.name, file_size: buffer.length }
    })
  } catch (error) {
    return c.json({ success: false, error: error.message }, 500)
  }
})

/** Keeps the file of an upload that has arrived (files/uploads.js). */
lessonContent.post('/content/files', requireRole('admin'), async (c) => {
  try {
    const { id } = await c.req.json() ?? {}
    const { address, name, size } = await inTurn(() => finishUpload('lesson', id))
    return c.json({ success: true, data: { file_path: address, file_name: name, file_size: size } }, 201)
  } catch (error) {
    return uploadProblem(c, error)
  }
})

// ==================== Student: My Courses ====================

lessonContent.get('/my/courses', async (c) => {
  try {
    const user = c.get('user')
    if (!user?.student_id) return c.json({ success: false, error: 'Student account required' }, 403)
    const assignments = await courseRepository.findAssignmentsByStudent(user.student_id)

    const coursesWithProgress = await Promise.all(assignments.map(async a => {
      return studentCourseCard(a, await courseRepository.getStudentCourseProgress(user.student_id, a.course_id))
    }))

    return c.json({ success: true, data: coursesWithProgress })
  } catch (error) {
    return c.json({ success: false, error: error.message }, 500)
  }
})

lessonContent.get('/my/courses/:id', async (c) => {
  try {
    const user = c.get('user')
    if (!user?.student_id) return c.json({ success: false, error: 'Student account required' }, 403)
    if (!(await courseRepository.isAssigned(c.req.param('id'), user.student_id))) return notAssigned(c)
    const course = await courseRepository.findCourseById(c.req.param('id'))
    if (!course) return notAssigned(c) // deleted a moment ago

    const lessons = await courseRepository.findLessonsByCourse(course.id)
    const progress = await courseRepository.getStudentCourseProgress(user.student_id, course.id)
    const withContent = await Promise.all(lessons.map(async lesson => ({ ...lesson, content: await courseRepository.findContentByLesson(lesson.id) })))
    return c.json({ success: true, data: await studentCourse(course, withContent, progress) })
  } catch (error) {
    return c.json({ success: false, error: error.message }, 500)
  }
})

lessonContent.put('/my/content/:id/complete', async (c) => {
  try {
    const user = c.get('user')
    if (!user?.student_id) return c.json({ success: false, error: 'Student account required' }, 403)
    const contentId = c.req.param('id')
    const content = await courseRepository.findAssignedContent(contentId, user.student_id)
    if (!content) return notAssigned(c)
    const body = await c.req.json()
    const xpEarned = await courseRepository.markContentComplete(user.student_id, contentId, {
      puzzle_result: body.puzzle_result || null,
      xp: content.xp_reward || 10
    })
    await courseRepository.recordActivity(user.student_id) // repeating an item counts too
    const newBadges = await courseRepository.checkAndAwardBadges(user.student_id, content.course_id)

    return c.json({ success: true, xp_earned: xpEarned, new_badges: newBadges })
  } catch (error) {
    return c.json({ success: false, error: error.message }, 500)
  }
})

lessonContent.put('/my/content/:id/reset', async (c) => {
  try {
    const user = c.get('user')
    if (!user?.student_id) return c.json({ success: false, error: 'Student account required' }, 403)
    const contentId = c.req.param('id')
    if (!(await courseRepository.findAssignedContent(contentId, user.student_id))) return notAssigned(c)
    await courseRepository.resetContentProgress(user.student_id, contentId)
    return c.json({ success: true })
  } catch (error) {
    return c.json({ success: false, error: error.message }, 500)
  }
})

lessonContent.get('/my/gamification', async (c) => {
  try {
    const user = c.get('user')
    if (!user?.student_id) return c.json({ success: false, error: 'Student account required' }, 403)
    const gam = await courseRepository.getOrCreateGamification(user.student_id)
    return c.json({ success: true, data: gam })
  } catch (error) {
    return c.json({ success: false, error: error.message }, 500)
  }
})

export default lessonContent
