/**
 * lesson-content-item.js
 * One content item in the lesson editor: a row, and an edit form that opens below it.
 * Fields save on their own shortly after typing, or at once when the field loses focus.
 */

import { contentNote, contentType, CONTENT_TYPES } from './lesson-content-types.js'
import { showUploadDialog } from './lesson-content-upload-dialog.js'
import { openPuzzleComposer } from './puzzle-composer.js'
import { openVideoPicker } from './video-picker-dialog.js'
import { showAppConfirm } from '../shared/app-dialogs.js'
import { createAutosave } from '../shared/autosave.js'
import { showToast } from '../shared/toast.js'
import { icon } from '../shared/ui-icons.js'
import { badge, button, escapeHtml } from '../shared/ui-parts.js'
import { resolveVideoUrl } from '../shared/video-url-resolver.js'

const SAVE_DELAY_MS = 600
const SAVE_LABELS = { saving: badge('Saving…'), saved: badge('Saved', 'success', 'check'), failed: badge('Not saved', 'danger') }

/** @returns {string|null} what is wrong with the address, or null */
export function videoUrlError(value) {
  if (!value || value.startsWith('/uploads/videos/') || value.startsWith('/uploads/courses/')) return null
  try {
    return ['http:', 'https:'].includes(new URL(value).protocol) ? null : 'The address must start with http or https'
  } catch {
    return 'This is not a web address'
  }
}

/** @returns {{ value?: string, error?: string }} the quiz questions as stored, or what is wrong with them */
export function parseQuizData(text) {
  try {
    const parsed = JSON.parse(text.trim() || '[]')
    return Array.isArray(parsed) ? { value: JSON.stringify(parsed) } : { error: 'Questions must be a JSON list' }
  } catch (error) {
    return { error: error.message }
  }
}

function quizText(data) {
  try {
    return JSON.stringify(typeof data === 'string' ? JSON.parse(data) : data || [], null, 2)
  } catch {
    return typeof data === 'string' ? data : '[]'
  }
}

function field(item, name, label, control) {
  const id = `ci-${item.id}-${name}`
  return `<div class="ct-field"><label for="${escapeHtml(id)}">${label}</label>${control(`id="${escapeHtml(id)}" data-field="${name}"`)}<div class="ct-field-error" data-error="${name}" role="alert" hidden></div></div>`
}

function videoPreview(url) {
  const video = resolveVideoUrl(url || '')
  return video.kind === 'youtube' && video.videoId
    ? `<img class="ct-video-preview" src="https://img.youtube.com/vi/${encodeURIComponent(video.videoId)}/mqdefault.jpg" alt="Video preview" loading="lazy">`
    : ''
}

function formHtml(item) {
  const type = contentType(item)
  const fileName = (item.file_path || '').split('/').pop()
  return `<div class="ct-item-form">
    ${field(item, 'title', 'Title', (a) => `<input ${a} class="ct-input" type="text" value="${escapeHtml(item.title)}">`)}
    ${type === 'video' ? field(item, 'video_url', 'Video address', (a) => `<div class="ct-input-row"><input ${a} class="ct-input" type="text" inputmode="url" value="${escapeHtml(item.video_url)}" placeholder="https://youtube.com/watch?v=…">${button('Library', { icon: 'folder', attrs: { 'data-action': 'pick' } })}</div>`) + videoPreview(item.video_url) : ''}
    ${field(item, 'description', 'Description (optional)', (a) => `<textarea ${a} class="ct-input" rows="3">${escapeHtml(item.description)}</textarea>`)}
    ${type === 'quiz' ? field(item, 'quiz_data', 'Questions (JSON list)', (a) => `<textarea ${a} class="ct-input ct-code" rows="8" spellcheck="false">${escapeHtml(quizText(item.quiz_data))}</textarea>`) : ''}
    <div class="ct-item-form-foot">
      ${type === 'pdf' ? `<span class="ct-puzzle-meta">${escapeHtml(fileName || 'No file')}</span>${button('Replace file', { size: 32, icon: 'upload', attrs: { 'data-action': 'replace' } })}` : ''}
      <span class="ct-spacer"></span><span data-save aria-live="polite"></span>
    </div>
  </div>`
}

const VALIDATE = {
  video_url: (value) => { const error = videoUrlError(value); return error ? { error } : { value } },
  quiz_data: parseQuizData
}

/**
 * @param {object} opts
 * @param {object} opts.item
 * @param {(id: string, fields: object) => Promise<void>} opts.onPatch
 * @param {(id: string) => Promise<boolean>} opts.onDelete - resolves to whether it was deleted
 * @param {() => void} opts.onRefresh - fetch the list again, after a delete or the puzzle composer
 */
export function createContentItem({ item: initial, onPatch, onDelete, onRefresh, apiClient, lessonTitle }) {
  const showSave = (state) => { const el = element.querySelector('[data-save]'); if (el) el.innerHTML = SAVE_LABELS[state] || '' }
  const saver = createAutosave(`content:${initial.id}`, { send: (fields) => onPatch(initial.id, fields), onState: showSave, delay: SAVE_DELAY_MS })
  const unsent = Object.keys(saver.draft()).length > 0
  const item = { ...initial, ...saver.draft() }
  const type = contentType(item)
  let gone = false
  const element = document.createElement('div')
  element.className = 'ct-item'
  element.dataset.contentId = item.id

  const name = () => item.title || `Untitled ${CONTENT_TYPES[type].noun}`
  element.innerHTML = `<div class="ct-item-row">
      <button type="button" class="ct-grip" data-action="move" aria-label="Move ${escapeHtml(name())}" title="Drag, or use the arrow keys">${icon('grip', 18)}</button>
      <span class="ct-item-icon">${icon(type, 20)}</span>
      <div class="ct-list-main"><div class="ct-item-title">${escapeHtml(name())}</div><div class="ct-item-note">${escapeHtml(contentNote(item))}</div></div>
      ${button('', { icon: 'edit', kind: 'quiet', name: `Edit ${name()}`, attrs: { 'data-action': 'edit', ...(type === 'puzzle' ? {} : { 'aria-expanded': 'false' }) } })}
      ${button('', { icon: 'trash', kind: 'danger-quiet', name: `Delete ${name()}`, attrs: { 'data-action': 'delete' } })}
    </div>`

  const change = (input) => {
    const key = input.dataset.field
    const { value, error } = (VALIDATE[key] || ((v) => ({ value: v })))(input.value)
    const errorEl = element.querySelector(`[data-error="${key}"]`)
    errorEl.hidden = !error
    errorEl.textContent = error || ''
    input.setAttribute('aria-invalid', String(Boolean(error)))
    if (error) { saver.keepUnfinished(key, input.value); return }
    item[key] = value
    saver.set(key, value)
    if (key === 'title') element.querySelector('.ct-item-title').textContent = name()
  }

  const toggleForm = () => {
    const open = element.querySelector('.ct-item-form')
    element.querySelector('[data-action="edit"]').setAttribute('aria-expanded', String(!open))
    if (open) { saver.flush(); open.remove(); return }
    element.insertAdjacentHTML('beforeend', formHtml(item))
    element.querySelectorAll('[data-field]').forEach((input) => {
      input.addEventListener(input.dataset.field === 'quiz_data' ? 'change' : 'input', () => change(input))
      input.addEventListener('blur', () => saver.flush())
    })
    element.querySelector('[data-action="pick"]')?.addEventListener('click', () => openVideoPicker((url) => {
      const input = element.querySelector('[data-field="video_url"]')
      if (!input) return
      input.value = url
      change(input)
      saver.flush()
    }))
    element.querySelector('[data-action="replace"]')?.addEventListener('click', async () => {
      const file = await showUploadDialog({ apiClient, contentType: 'pdf', replacing: true })
      if (!file) return
      Object.assign(item, { file_path: file.file_path, file_size: file.file_size })
      saver.set('file_path', file.file_path)
      saver.set('file_size', file.file_size)
      await saver.flush()
      toggleForm(); toggleForm()
    })
    for (const [key, text] of Object.entries(saver.unfinished())) {
      const input = element.querySelector(`[data-field="${key}"]`)
      if (input) { input.value = text; change(input) }
    }
    element.querySelector('[data-field="title"]').focus()
  }

  element.querySelector('[data-action="edit"]').addEventListener('click', () => {
    if (type !== 'puzzle') return toggleForm()
    openPuzzleComposer({ apiClient, lessonId: item.lesson_id, lessonTitle, existingContent: item, onSave: () => onRefresh(), onClose: () => {} })
  })
  element.querySelector('[data-action="delete"]').addEventListener('click', async () => {
    const { noun } = CONTENT_TYPES[type]
    if (await showAppConfirm({ title: `Delete ${noun}?`, message: `"${name()}" will be removed from the lesson.`, confirmLabel: `Delete ${noun}` })) {
      if (!(await onDelete(item.id))) return
      gone = true
      saver.forget()
      onRefresh()
    }
  })

  if (unsent) saver.flush()
  return {
    element,
    id: item.id,
    isOpen: () => Boolean(element.querySelector('.ct-item-form')),
    destroy() {
      if (gone) return
      // The quiz questions are read when the field loses focus; the page may go away before that.
      const quiz = element.querySelector('[data-field="quiz_data"]')
      if (quiz && quiz.value !== quiz.defaultValue) change(quiz)
      if (Object.keys(saver.unfinished()).length) showToast(`"${name()}" has text that is not saved yet. Open it again to finish it.`, 'error')
      saver.close()
    }
  }
}
