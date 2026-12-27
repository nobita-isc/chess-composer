/**
 * lesson-editor-pane.js
 * Right pane of the course editor: lesson title and description, saved while typing, and the lesson content.
 */

import { createLessonContentList } from './lesson-content-list.js'
import { createAutosave } from '../shared/autosave.js'
import { badge, emptyState, escapeHtml } from '../shared/ui-parts.js'

const SAVED = badge('Saved', 'success', 'check')

/**
 * @param {HTMLElement} container
 * @param {object} opts
 * @param {object|null} opts.lesson
 * @param {(lessonId: string, fields: object) => Promise<void>} opts.onPatch
 * @param {() => void} opts.onContentChanged - the number of items changed
 * @returns {{ destroy: () => void }}
 */
export function renderLessonEditorPane(container, { lesson, apiClient, onPatch, onContentChanged }) {
  if (!lesson) {
    container.innerHTML = emptyState('No lesson selected', 'Choose a lesson to edit it, or add one.')
    return { destroy: () => {} }
  }

  const saver = createAutosave(`lesson:${lesson.id}`, { send: (fields) => onPatch(lesson.id, fields), onState: () => {} })
  const draft = saver.draft()
  const shown = { ...lesson, ...draft }
  container.innerHTML = `
    <div class="ct-lesson-title"><div class="ct-field"><label for="lesson-title">Lesson title</label><input class="ct-input" id="lesson-title" data-field="title" type="text" value="${escapeHtml(shown.title)}"></div><div class="ct-save-state" aria-live="polite">${SAVED}</div></div>
    <div class="ct-field"><label for="lesson-desc">Description</label><textarea class="ct-input" id="lesson-desc" data-field="description" rows="3">${escapeHtml(shown.description)}</textarea></div>
    <div class="ct-stack" id="lesson-content"></div>`
  const state = container.querySelector('.ct-save-state')
  const LABELS = { saving: badge('Saving…'), saved: SAVED, failed: badge('Not saved', 'danger') }
  saver.listen((name) => { state.innerHTML = LABELS[name] })
  if (Object.keys(draft).length) {
    state.innerHTML = LABELS.saving
    saver.flush()
  }

  container.querySelectorAll('[data-field]').forEach((input) => {
    input.addEventListener('input', () => {
      const value = input.dataset.field === 'title' ? input.value.trim() : input.value
      if (input.dataset.field === 'title' && !value) {
        saver.unset('title')
        state.innerHTML = badge('Enter a title', 'danger')
        return
      }
      saver.set(input.dataset.field, value)
      state.innerHTML = badge('Saving…')
    })
    input.addEventListener('blur', () => {
      if (input.dataset.field === 'title' && !input.value.trim()) {
        input.value = lesson.title || ''
        if (!Object.keys(saver.draft()).length) state.innerHTML = SAVED
      }
      saver.flush()
    })
  })

  const content = createLessonContentList({ container: container.querySelector('#lesson-content'), apiClient, lesson, onCountChanged: onContentChanged })
  return { destroy: () => { saver.close(); content.destroy() } }
}
