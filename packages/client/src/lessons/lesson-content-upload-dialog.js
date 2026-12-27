/**
 * lesson-content-upload-dialog.js
 * Add a video (by address or file) or a PDF to a lesson.
 */

import { videoUrlError } from './lesson-content-item.js'
import { fileSize } from './video-table.js'
import { openDialog } from '../shared/dialog.js'
import { createMarkdownEditor } from '../shared/markdown-editor.js'
import { button, setActiveTab, tabs } from '../shared/ui-parts.js'

const SOURCES = [{ id: 'url', label: 'Video address' }, { id: 'file', label: 'Upload file' }]

async function uploadFile(apiClient, file) {
  const formData = new FormData()
  formData.append('file', file)
  const token = apiClient._authManager?.getAccessToken() || ''
  const response = await fetch('/api/content/upload', { method: 'POST', headers: { Authorization: `Bearer ${token}` }, body: formData })
  const result = await response.json()
  if (!result.success) throw new Error(result.error)
  return result.data
}

/**
 * @param {object} opts
 * @param {object} opts.apiClient
 * @param {'video'|'pdf'} [opts.contentType]
 * @param {boolean} [opts.replacing] - only the file is asked for
 * @returns {Promise<object|null>} fields for the new content, or null when cancelled
 */
export function showUploadDialog({ apiClient, contentType = 'video', replacing = false }) {
  return new Promise((resolve) => {
    let source = contentType === 'pdf' ? 'file' : 'url'
    let result = null
    let editor = null
    const title = replacing ? 'Replace file' : contentType === 'pdf' ? 'Add PDF' : 'Add video'
    const dialog = openDialog({
      title,
      width: 560,
      zIndex: 60000,
      bodyHtml: `
        ${contentType === 'video' ? tabs(SOURCES, source, 'Where the video comes from') : ''}
        <div class="ct-field" data-source="url"><label for="uc-url">YouTube or Vimeo address</label><input class="ct-input" id="uc-url" type="text" inputmode="url" placeholder="https://youtube.com/watch?v=…"></div>
        <div class="ct-field" data-source="file"><label for="uc-file">${contentType === 'pdf' ? 'PDF file' : 'Video file'}, up to 100 MB</label><input class="ct-input ct-file" id="uc-file" type="file" accept="${contentType === 'pdf' ? '.pdf' : '.mp4'}"><div class="ct-note" id="uc-file-info"></div></div>
        ${replacing ? '' : `<div class="ct-field"><label for="uc-title">Title</label><input class="ct-input" id="uc-title" type="text"></div>
        <div class="ct-field"><span class="ct-label">Description (optional)</span><div id="uc-desc"></div></div>`}
        <div class="ct-field-error" id="uc-error" role="alert" hidden></div>`,
      footerHtml: button('Cancel', { attrs: { 'data-dialog-close': true } }) + button(replacing ? 'Replace' : 'Add to lesson', { kind: 'primary', attrs: { 'data-action': 'add' } }),
      onClose: () => { editor?.destroy(); resolve(result) }
    })
    const $ = (selector) => dialog.el.querySelector(selector)
    const submit = $('[data-action="add"]')
    const fail = (message) => { $('#uc-error').hidden = !message; $('#uc-error').textContent = message || '' }
    const showSource = () => dialog.body.querySelectorAll('[data-source]').forEach((el) => { el.style.display = el.dataset.source === source ? '' : 'none' })

    showSource()
    if (!replacing) editor = createMarkdownEditor($('#uc-desc'), { placeholder: 'What students should know', height: 120 })

    $('.ct-tabs')?.addEventListener('click', (e) => {
      const id = e.target.closest('[data-tab]')?.dataset.tab
      if (!id) return
      source = id
      setActiveTab($('.ct-tabs'), id)
      showSource()
      fail('')
    })
    $('#uc-file').addEventListener('change', () => {
      const file = $('#uc-file').files[0]
      $('#uc-file-info').textContent = file ? fileSize(file.size) : ''
      if (file && $('#uc-title') && !$('#uc-title').value) $('#uc-title').value = file.name.replace(/\.[^.]+$/, '')
    })

    submit.addEventListener('click', async () => {
      fail('')
      const name = $('#uc-title')?.value.trim()
      const description = editor?.getValue()?.trim() || null
      const url = $('#uc-url').value.trim()
      const file = $('#uc-file').files[0]
      if (source === 'url' && !url) return fail('Enter the video address')
      if (source === 'url' && videoUrlError(url)) return fail(videoUrlError(url))
      if (source === 'file' && !file) return fail('Choose a file')
      if (!replacing && !name) return fail('Enter a title')

      if (source === 'url') {
        result = { content_type: 'video', title: name, video_url: url, description, xp_reward: 10 }
        return dialog.close()
      }
      submit.disabled = true
      submit.textContent = 'Uploading…'
      try {
        const { file_path, file_size } = await uploadFile(apiClient, file)
        const isPdf = file.name.toLowerCase().endsWith('.pdf')
        result = { content_type: isPdf ? 'pdf' : 'video', title: name, file_path, file_size, description, xp_reward: isPdf ? 5 : 10 }
        dialog.close()
      } catch (error) {
        submit.disabled = false
        submit.textContent = replacing ? 'Replace' : 'Add to lesson'
        fail(`Upload failed: ${error.message}`)
      }
    })
  })
}
