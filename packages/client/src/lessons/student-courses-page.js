/**
 * student-courses-page.js
 * The student's courses with their progress. A course opens in the lesson player.
 */

import { openLessonPlayer } from './lesson-player.js'
import { SKILL_LEVEL_LABELS } from '../exercises/skill-levels.js'
import { positionBoard } from '../shared/position-board.js'
import { showToast } from '../shared/toast.js'
import { icon } from '../shared/ui-icons.js'
import { button, emptyState, escapeHtml, pageHead, progressCount } from '../shared/ui-parts.js'

const START_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1'

const pill = (iconName, text) => `<span class="ct-pill">${icon(iconName, 18)}${escapeHtml(text)}</span>`

const head = (game) => pageHead('My courses', 'Continue your learning journey',
  game ? `${game.current_streak > 0 ? pill('bolt', `${game.current_streak} day streak`) : ''}${pill('star', `${Number(game.total_xp) || 0} XP`)}` : '')

function courseHtml(c) {
  const done = Number(c.completed_items) || 0
  const total = Number(c.total_items) || 0
  const started = done > 0 && done < total
  const label = started ? 'Continue learning' : total > 0 && done === total ? 'Review course' : 'Start course'
  const fen = c.cover_fen || START_FEN
  return `<div class="ct-card ct-card--12 ct-course" data-course-id="${escapeHtml(c.course_id)}">
    <div class="ct-course-board">${positionBoard(fen, { flipped: fen.split(' ')[1] === 'b', label: c.cover_fen ? `Position from ${c.title}` : undefined })}</div>
    <div class="ct-course-text">
      <div><h2 class="ct-h2">${escapeHtml(c.title)}</h2><div class="ct-note">${Number(c.lesson_count) || 0} lesson${Number(c.lesson_count) === 1 ? '' : 's'}, ${escapeHtml(SKILL_LEVEL_LABELS[c.skill_level] || c.skill_level || '')}</div></div>
      ${progressCount(done, total, 'items done')}
      ${button(label, { size: 44, kind: started ? 'primary' : 'secondary', name: `${label}: ${c.title}` })}
    </div>
  </div>`
}

/** @param {HTMLElement} content */
export async function renderStudentCourses(content, apiClient, context = {}) {
  let courses
  try {
    courses = await apiClient.getMyCourses()
  } catch (error) {
    if (!error.message?.includes('Student account required')) throw error
    content.innerHTML = head() + emptyState('Your account is not linked to a student', 'Ask your teacher to link it under Users.')
    return
  }
  const game = await apiClient.getMyGamification().catch(() => null)
  if (game) context.setPhoneSubtitle?.(`${Number(game.total_xp) || 0} XP earned`)
  content.innerHTML = head(game) + (courses?.length
    ? `<div class="ct-grid ct-courses" style="--min: 280px; --gap: 20px">${courses.map(courseHtml).join('')}</div>`
    : emptyState('No courses yet', 'Your teacher will assign courses for you to learn.'))

  let opening = false
  content.querySelectorAll('[data-course-id]').forEach((card) => card.addEventListener('click', async () => {
    if (opening) return
    opening = true
    try {
      openLessonPlayer(await apiClient.getMyCourse(card.dataset.courseId), {
        apiClient,
        onClose: () => { if (content.isConnected) renderStudentCourses(content, apiClient, context).catch((error) => showToast(error.message, 'error')) }
      })
    } catch (error) {
      showToast(error.message, 'error')
    } finally {
      opening = false
    }
  }))
}
