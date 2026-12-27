/**
 * CourseManagementPage.js
 * Course editor: courses, the lessons of one course, and the lesson being edited, side by side.
 */

import { courseListHtml } from './course-list-pane.js'
import { showAssignDialog, showCourseDialog } from './course-mgmt-dialogs.js'
import { renderLessonEditorPane } from './lesson-editor-pane.js'
import { lessonListHtml } from './lesson-list-pane.js'
import { openLessonPlayer } from './lesson-player.js'
import * as selectionStore from './shared/selection-store.js'
import { openActionMenu } from '../shared/action-menu.js'
import { showAppConfirm, showAppPrompt } from '../shared/app-dialogs.js'
import { dropDraft } from '../shared/autosave.js'
import { showToast } from '../shared/toast.js'
import { button, errorState, loadingState, pageHead } from '../shared/ui-parts.js'

const START = 'Courses, lessons and their content'

/** @returns {Function} cleanup function to call when navigating away */
export function renderCoursesPage(container, apiClient) {
  let { courseId, lessonId } = selectionStore.read()
  let left = false
  let courses = []
  let course = null
  let editor = null
  let request = 0

  container.classList.add('ct-page--flush')
  container.innerHTML = `
    <div class="ct-course-head">${pageHead('Courses', START,
      button('Preview as student', { icon: 'eye', attrs: { 'data-action': 'preview' } }) + button('New course', { kind: 'primary', icon: 'plus', attrs: { 'data-action': 'new-course' } }))}</div>
    <div class="ct-panes">
      <section class="ct-pane ct-pane--courses" aria-label="Courses">${loadingState()}</section>
      <section class="ct-pane ct-pane--lessons" aria-label="Lessons"></section>
      <section class="ct-pane-editor" aria-label="Lesson"></section>
    </div>`
  const coursesEl = container.querySelector('.ct-pane--courses')
  const lessonsEl = container.querySelector('.ct-pane--lessons')
  const editorEl = container.querySelector('.ct-pane-editor')

  /** On a phone the panes stand below each other: go to the one that a choice has changed. */
  const showOnPhone = (pane) => { if (!left && window.matchMedia('(max-width: 767px)').matches) pane.scrollIntoView() }

  const currentLesson = () => course?.lessons?.find((l) => l.id === lessonId) || null

  const renderLists = () => {
    coursesEl.innerHTML = courseListHtml(courses, courseId)
    lessonsEl.innerHTML = lessonListHtml(course, lessonId)
    container.querySelector('.ct-subtitle').textContent = [course?.title, currentLesson()?.title].filter(Boolean).join(' / ') || START
    container.querySelector('[data-action="preview"]').disabled = !course
  }

  const renderEditor = () => {
    editor?.destroy()
    editor = renderLessonEditorPane(editorEl, {
      lesson: currentLesson(), apiClient,
      onPatch: async (id, fields) => {
        await apiClient.updateLesson(id, fields)
        const lesson = course?.lessons?.find((l) => l.id === id)
        if (lesson) { Object.assign(lesson, fields); renderLists() }
      },
      onContentChanged: () => load({ keepEditor: true })
    })
  }

  /** Fetch the lists again; answers that a newer request overtook are dropped. Resolves to true once shown. */
  const load = async ({ keepEditor = false } = {}) => {
    if (left) return // a late answer must not touch the address of the next page
    const mine = ++request
    try {
      const list = await apiClient.getCourses()
      const found = list.some((c) => c.id === courseId)
      const full = found ? await apiClient.getCourse(courseId) : null
      if (mine !== request) return
      courses = list
      course = full
      if (!found) courseId = null
      if (!currentLesson()) lessonId = null
      selectionStore.write({ courseId, lessonId })
      renderLists()
      if (!keepEditor) renderEditor()
      return true
    } catch (error) {
      if (mine === request) coursesEl.innerHTML = errorState(error.message)
    }
  }

  const attempt = async (work, message) => {
    try {
      await work()
      if (message) showToast(message)
      load()
    } catch (error) {
      showToast(error.message, 'error')
    }
  }

  const courseMenu = (anchor, c) => openActionMenu(anchor, [
    { label: 'Edit course', icon: 'edit', onSelect: () => showCourseDialog(apiClient, () => load({ keepEditor: true }), c) },
    { label: 'Assign to students', icon: 'users', onSelect: () => showAssignDialog(apiClient, c.id) },
    { label: 'Delete course', icon: 'trash', danger: true, onSelect: async () => {
      if (await showAppConfirm({ title: 'Delete course?', message: `"${c.title}" and all its lessons will be permanently deleted.`, confirmLabel: 'Delete course' })) attempt(() => apiClient.deleteCourse(c.id), 'Course deleted')
    } }
  ])

  const lessonMenu = (anchor, l) => openActionMenu(anchor, [
    { label: 'Rename', icon: 'edit', onSelect: async () => {
      const title = await showAppPrompt({ title: 'Rename lesson', defaultValue: l.title, placeholder: 'Lesson title' })
      if (title && title !== l.title) attempt(async () => { await apiClient.updateLesson(l.id, { title }); dropDraft(`lesson:${l.id}`, 'title') }, 'Lesson renamed')
    } },
    { label: 'Delete lesson', icon: 'trash', danger: true, onSelect: async () => {
      if (await showAppConfirm({ title: 'Delete lesson?', message: `"${l.title}" and all its content will be permanently deleted.`, confirmLabel: 'Delete lesson' })) attempt(() => apiClient.deleteLesson(l.id), 'Lesson deleted')
    } }
  ])

  coursesEl.addEventListener('click', (e) => {
    const action = e.target.closest('[data-action]')
    const id = action?.closest('[data-id]')?.dataset.id
    if (!id) return
    if (action.dataset.action === 'more') return courseMenu(action, courses.find((c) => c.id === id))
    if (id === courseId) return showOnPhone(lessonsEl)
    courseId = id
    lessonId = null
    load().then((shown) => shown && showOnPhone(lessonsEl))
  })

  lessonsEl.addEventListener('click', async (e) => {
    const action = e.target.closest('[data-action]')
    if (action?.dataset.action === 'add-lesson') {
      const title = await showAppPrompt({ title: 'Add lesson', placeholder: 'Lesson title' })
      if (title) attempt(async () => { lessonId = (await apiClient.createLesson(courseId, { title }))?.id || lessonId })
      return
    }
    const id = action?.closest('[data-id]')?.dataset.id
    if (!id) return
    if (action.dataset.action === 'more') return lessonMenu(action, course.lessons.find((l) => l.id === id))
    if (id === lessonId) return showOnPhone(editorEl)
    lessonId = id
    selectionStore.write({ courseId, lessonId })
    renderLists()
    renderEditor()
    showOnPhone(editorEl)
  })

  container.querySelector('[data-action="new-course"]').addEventListener('click', () => showCourseDialog(apiClient, () => load({ keepEditor: true })))
  container.querySelector('[data-action="preview"]').addEventListener('click', async () => {
    try {
      openLessonPlayer(await apiClient.previewCourse(courseId), { readOnly: true, startLessonId: lessonId || undefined })
    } catch (error) {
      showToast(error.message, 'error')
    }
  })

  const stopListening = selectionStore.onChange((sel) => {
    if (sel.courseId === courseId && sel.lessonId === lessonId) return
    courseId = sel.courseId
    lessonId = sel.lessonId
    load()
  })

  renderEditor()
  load()
  return () => { left = true; request++; stopListening?.(); editor?.destroy() }
}
