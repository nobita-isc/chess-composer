/**
 * lesson-content-list.js
 * The content of one lesson: add, reorder, edit and delete items.
 */

import { createContentItem } from './lesson-content-item.js'
import { CONTENT_TYPES } from './lesson-content-types.js'
import { showUploadDialog } from './lesson-content-upload-dialog.js'
import { openPuzzleComposer } from './puzzle-composer.js'
import { showAppPrompt } from '../shared/app-dialogs.js'
import { showToast } from '../shared/toast.js'
import { button, emptyState, errorState, loadingState } from '../shared/ui-parts.js'

/**
 * @param {{ container: HTMLElement, apiClient: object, lesson: object, onCountChanged: () => void }} opts
 * @returns {{ destroy: () => void }}
 */
export function createLessonContentList({ container, apiClient, lesson, onCountChanged }) {
  let items = []
  let alive = true

  container.innerHTML = `
    <div class="ct-content-head"><h2 class="ct-h2">Content</h2><div class="ct-actions">${Object.entries(CONTENT_TYPES)
      .map(([type, { label }]) => button(label, { icon: type, attrs: { 'data-add': type, 'aria-label': `Add ${label}` } })).join('')}</div></div>
    <div class="ct-stack" data-items>${loadingState('Loading content…')}</div>`
  const listEl = container.querySelector('[data-items]')

  const drop = () => { items.forEach((i) => i.destroy()); items = [] }

  const load = async () => {
    try {
      const content = await apiClient.getLessonContent(lesson.id)
      if (!alive) return
      // An open form stays as it is: it may hold text that cannot be saved yet.
      const open = new Map(items.filter((i) => i.isOpen() && content.some((c) => c.id === i.id)).map((i) => [i.id, i]))
      items.forEach((i) => { if (!open.has(i.id)) i.destroy() })
      if (!content.length) listEl.innerHTML = emptyState('No content yet', 'Add a video, PDF, quiz or puzzle.')
      items = content.map((item) => open.get(item.id) || createContentItem({
        item, apiClient, lessonTitle: lesson.title || '', onRefresh: reload,
        onPatch: (id, fields) => apiClient.updateContent(id, fields),
        onDelete: async (id) => {
          try { await apiClient.deleteContent(id); return true } catch (error) { showToast(error.message, 'error'); return false }
        }
      }))
      if (items.length) listEl.replaceChildren(...items.map((i) => i.element))
    } catch (error) {
      if (alive) listEl.innerHTML = errorState(error.message)
    }
  }
  const reload = async () => { await load(); onCountChanged() }

  const add = async (type) => {
    try {
      if (type === 'puzzle') return openPuzzleComposer({ apiClient, lessonId: lesson.id, lessonTitle: lesson.title || '', onSave: reload, onClose: () => {} })
      let data
      if (type === 'quiz') {
        const title = await showAppPrompt({ title: 'Add quiz', placeholder: 'Quiz title' })
        data = title && { content_type: 'quiz', title, quiz_data: [], xp_reward: 15 }
      } else {
        data = await showUploadDialog({ apiClient, contentType: type })
      }
      if (!data) return
      await apiClient.createContent(lesson.id, data)
      reload()
    } catch (error) {
      showToast(error.message, 'error')
    }
  }

  const saveOrder = async () => {
    try {
      await apiClient.reorderContent(lesson.id, [...listEl.querySelectorAll('[data-content-id]')].map((el) => el.dataset.contentId))
    } catch (error) {
      showToast(error.message, 'error')
      load()
    }
  }

  container.querySelectorAll('[data-add]').forEach((btn) => btn.addEventListener('click', () => add(btn.dataset.add)))

  // Reorder: drag by the handle, or arrow keys on it.
  let dragged = null
  listEl.addEventListener('pointerdown', (e) => {
    const grip = e.target.closest('[data-action="move"]')
    if (grip) grip.closest('.ct-item').draggable = true
  })
  // Pressed without dragging: a draggable row would get in the way of selecting text in its form.
  listEl.addEventListener('pointerup', () => listEl.querySelectorAll('.ct-item[draggable="true"]').forEach((el) => { el.draggable = false }))
  listEl.addEventListener('dragstart', (e) => {
    dragged = e.target.closest?.('.ct-item[draggable="true"]')
    if (dragged) e.dataTransfer.effectAllowed = 'move'
  })
  listEl.addEventListener('dragover', (e) => {
    if (!dragged) return
    e.preventDefault()
    const over = e.target.closest('.ct-item')
    if (!over || over === dragged) return
    const box = over.getBoundingClientRect()
    over[e.clientY > box.top + box.height / 2 ? 'after' : 'before'](dragged)
  })
  listEl.addEventListener('dragend', () => {
    if (!dragged) return
    dragged.draggable = false
    dragged = null
    saveOrder()
  })
  listEl.addEventListener('keydown', (e) => {
    const grip = e.target.closest('[data-action="move"]')
    if (!grip || !['ArrowUp', 'ArrowDown'].includes(e.key)) return
    e.preventDefault()
    const row = grip.closest('.ct-item')
    const other = e.key === 'ArrowUp' ? row.previousElementSibling : row.nextElementSibling
    if (!other) return
    other[e.key === 'ArrowUp' ? 'before' : 'after'](row)
    grip.focus()
    saveOrder()
  })

  load()
  return { destroy: () => { alive = false; drop() } }
}
