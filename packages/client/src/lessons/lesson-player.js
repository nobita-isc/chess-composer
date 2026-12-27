/**
 * lesson-player.js
 * Full-page lesson player: course contents on the left, one item at a time on the right.
 * Students learn in it; teachers open it to preview, which saves nothing.
 */

import { openLessonPuzzlePlayer } from './lesson-puzzle-player.js'
import { hasNotes, lessonFooterHtml, lessonItemHtml, lessonSidebarHtml, notesHtml, readChallenges } from './lesson-player-view.js'
import { readQuestions, renderQuiz } from './lesson-quiz.js'
import { downloadAllNotes, downloadAsStyledHtml } from '../shared/content-download-helper.js'
import { isTopLayer, keepTabInside } from '../shared/dialog.js'
import { icon } from '../shared/ui-icons.js'
import { showToast } from '../shared/toast.js'
import { button } from '../shared/ui-parts.js'

/**
 * @param {object} course - { id, title, lessons: [{ id, title, content: [...] }] }
 * @param {{ apiClient?: object, readOnly?: boolean, onClose?: () => void, startLessonId?: * }} [options]
 */
export function openLessonPlayer(course, { apiClient, readOnly = false, onClose, startLessonId } = {}) {
  const items = (course.lessons || []).flatMap((lesson) => (lesson.content || []))
  if (!items.length) {
    showToast('This course has no lessons yet', 'info')
    return
  }
  const startLesson = startLessonId != null && (course.lessons || []).find((l) => l.id === startLessonId)
  let index = Math.max(0, startLesson?.content?.length ? items.indexOf(startLesson.content[0]) : items.findIndex((i) => !i.completed))
  let tab = 'content'
  let busy = false

  const before = document.activeElement
  const overlay = document.createElement('div')
  overlay.className = 'pv-overlay ct-lesson role-student'
  overlay.setAttribute('role', 'dialog')
  overlay.setAttribute('aria-modal', 'true')
  overlay.setAttribute('aria-label', course.title)
  overlay.tabIndex = -1
  overlay.innerHTML = `
    ${readOnly ? `<div class="ct-lesson-preview-bar"><span>Preview: progress is not saved</span>${button('Close preview', { size: 32, attrs: { 'data-action': 'close' } })}</div>` : ''}
    <div class="ct-lesson-frame"><aside></aside><main><button type="button" class="ct-lesson-back ct-lesson-back--top" data-action="close">${icon('left', 20)}My courses</button><div class="ct-lesson-page"></div><footer></footer></main></div>`
  document.body.appendChild(overlay)
  document.body.style.overflow = 'hidden'
  const [sidebar, page, footer] = ['aside', '.ct-lesson-page', 'footer'].map((s) => overlay.querySelector(s))

  const current = () => items[index]
  const quizOpen = (item) => item.content_type === 'quiz' && !item.completed && !readOnly && !item.quizPassed && readQuestions(item.quiz_data).length > 0

  function drawFrame() {
    sidebar.innerHTML = lessonSidebarHtml({ course, items, current: index, tab })
    footer.innerHTML = lessonFooterHtml({ item: current(), index, total: items.length, readOnly, blocked: quizOpen(current()) })
  }

  function draw() {
    const item = current()
    drawFrame()
    page.innerHTML = `<div data-item></div>${notesHtml(item)}`
    const slot = page.querySelector('[data-item]')
    if (item.content_type === 'quiz') renderQuiz(slot, item, { onPassed: () => { item.quizPassed = true; complete().then(drawFrame) } })
    else slot.innerHTML = lessonItemHtml(item)
    page.querySelectorAll('.lp-description a').forEach((a) => { a.target = '_blank'; a.rel = 'noopener noreferrer' })
  }

  const go = (next) => { index = next; draw(); overlay.scrollTop = 0 }

  /** @returns {Promise<boolean>} whether the item counts as done, on the server too */
  async function complete(item = current()) {
    if (readOnly || !apiClient || item.completed) return true
    try {
      // One request per item: each one the server gets adds the points again.
      item.completing ||= apiClient.markContentComplete(item.id, { xp_earned: item.xp_reward || 10, course_id: course.id })
      await item.completing
      item.completed = 1
      return true
    } catch (error) {
      showToast(`Your progress was not saved: ${error.message}`, 'error')
      return false
    } finally {
      item.completing = null
    }
  }

  function solve() {
    const item = current()
    const challenges = readChallenges(item)
    const solved = new Set()
    const open = (i) => openLessonPuzzlePlayer({
      item: challenges[i],
      courseTitle: course.title,
      challengeIndex: i,
      totalChallenges: challenges.length,
      solvedCount: solved.size,
      onComplete: () => {
        solved.add(i)
        if (solved.size === challenges.length) complete(item).then(() => { if (current() === item) drawFrame() })
      },
      onClose: draw,
      onNext: () => open(i + 1),
      onPrev: () => open(i - 1)
    })
    open(0)
  }

  function close() {
    document.removeEventListener('keydown', onKey)
    document.body.style.overflow = ''
    overlay.remove()
    if (before?.isConnected) before.focus()
    onClose?.()
  }

  const ACTIONS = {
    close, solve,
    prev: () => go(index - 1),
    next: async () => {
      if (!(await complete())) return
      if (index < items.length - 1) go(index + 1)
      else close()
    },
    reset: async () => {
      try {
        const item = current()
        await apiClient.resetContentProgress(item.id)
        Object.assign(item, { completed: 0, quizPassed: false })
        draw()
      } catch (error) {
        showToast(error.message, 'error')
      }
    },
    download: () => downloadAsStyledHtml(current().title, current().description, { courseName: course.title, contentType: current().content_type }),
    'download-all': () => downloadAllNotes(course.title, items.filter(hasNotes))
  }

  overlay.addEventListener('click', async (e) => {
    const target = e.target.closest('[data-go], [data-tab], [data-action]')
    if (!target) return
    if (target.dataset.go) { go(Number(target.dataset.go)); return }
    if (target.dataset.tab) { tab = target.dataset.tab; drawFrame(); sidebar.querySelector(`[data-tab="${tab}"]`).focus(); return }
    if (busy) return
    busy = true
    try { await ACTIONS[target.dataset.action]?.() } finally { busy = false }
  })

  function onKey(e) {
    // Escape closes the puzzle first when one is open on top.
    if (!isTopLayer(overlay)) return
    if (e.key === 'Escape') close()
    else keepTabInside(overlay, e)
  }
  document.addEventListener('keydown', onKey)
  draw()
  overlay.focus()
}
