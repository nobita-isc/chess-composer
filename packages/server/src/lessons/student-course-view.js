import { fileLinkSignerFor } from './file-links.js'

/** What a student account gets of a course: the fields the course list and the lesson player read. */

const COURSE_CARD = ['course_id', 'title', 'skill_level', 'lesson_count']
const COURSE = ['id', 'title']
const LESSON = ['id', 'title']
// The player checks quizzes and puzzles in the browser, so it needs their data as stored (JSON text).
const ITEM = [
  'id', 'content_type', 'title', 'description', 'xp_reward', 'video_url', 'file_path', 'quiz_data',
  'puzzle_fen', 'puzzle_moves', 'puzzle_hints', 'puzzle_instruction', 'puzzle_video_url', 'puzzle_challenges'
]

const pick = (row, fields) => Object.fromEntries(fields.map((field) => [field, row[field] ?? null]))

/**
 * Lessons whose uploaded files can be opened. Every text field of an item, so that a new one with an address is not forgotten.
 * @param {Array<object & { content: object[] }>} lessons
 */
export async function withFileLinks(lessons) {
  const { sign, signMarkdown } = await fileLinkSignerFor(lessons.flatMap(({ content }) => content.flatMap(Object.values)))
  const signItem = (item) => Object.fromEntries(Object.entries(item).map(([field, value]) =>
    [field, field === 'description' ? signMarkdown(value) : sign(value)]))
  return lessons.map((lesson) => ({ ...lesson, content: lesson.content.map(signItem) }))
}

/** @param {object} assignment @param {object[]} progress - one row per item of the course */
export function studentCourseCard(assignment, progress) {
  return {
    ...pick(assignment, COURSE_CARD),
    total_items: progress.length,
    completed_items: progress.filter((p) => p.completed).length,
    cover_fen: progress.find((p) => p.puzzle_fen)?.puzzle_fen || null
  }
}

/**
 * @param {object} course
 * @param {Array<object & { content: object[] }>} lessons
 * @param {object[]} progress - one row per item of the course
 */
export async function studentCourse(course, lessons, progress) {
  const done = new Set(progress.filter((p) => p.completed).map((p) => p.content_id))
  return {
    ...pick(course, COURSE),
    lessons: await withFileLinks(lessons.map(({ content, ...lesson }) => ({
      ...pick(lesson, LESSON),
      completed_items: content.filter((item) => done.has(item.id)).length,
      content: content.map((item) => ({ ...pick(item, ITEM), completed: done.has(item.id) ? 1 : 0 }))
    })))
  }
}
