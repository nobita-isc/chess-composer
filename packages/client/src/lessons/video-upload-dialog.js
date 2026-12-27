/** Upload one or more videos, with progress for each file. */

import { openDialog } from '../shared/dialog.js'
import { badge, button, escapeHtml } from '../shared/ui-parts.js'

export function showVideoUploadDialog(apiClient, { folders, onUploaded }) {
  const dialog = openDialog({
    title: 'Upload videos',
    bodyHtml: `
      <div class="ct-field"><label for="upload-folder">Folder (optional)</label><input class="ct-input" id="upload-folder" list="upload-folders" placeholder="For example, openings"><datalist id="upload-folders">${folders.map((f) => `<option value="${escapeHtml(f)}"></option>`).join('')}</datalist></div>
      <div class="ct-field"><label for="upload-files">Video files</label><input class="ct-input ct-file" id="upload-files" type="file" multiple accept="video/*"></div>
      <div class="ct-list" id="upload-queue" aria-live="polite"></div>`,
    footerHtml: button('Close', { attrs: { 'data-dialog-close': true } }) + button('Upload', { kind: 'primary', icon: 'upload', attrs: { 'data-action': 'upload', disabled: true } })
  })
  const input = dialog.body.querySelector('#upload-files')
  const queue = dialog.body.querySelector('#upload-queue')
  const uploadBtn = dialog.footer.querySelector('[data-action="upload"]')

  input.addEventListener('change', () => { uploadBtn.disabled = !input.files.length })

  uploadBtn.addEventListener('click', async () => {
    const folder = dialog.body.querySelector('#upload-folder').value.trim() || undefined
    const files = [...input.files]
    uploadBtn.disabled = true
    input.disabled = true
    queue.innerHTML = files.map((f) => `<div class="ct-list-row"><div class="ct-list-main">${escapeHtml(f.name)}</div><span>${badge('0%')}</span></div>`).join('')
    await Promise.all(files.map(async (file, i) => {
      const state = queue.children[i].lastElementChild
      try {
        await apiClient.uploadVideo(file, folder, (percent) => { state.innerHTML = badge(percent < 100 ? `${percent}%` : 'Processing…', 'info') })
        state.innerHTML = badge('Uploaded', 'success', 'check')
      } catch (error) {
        state.innerHTML = badge('Failed', 'danger')
        queue.children[i].firstElementChild.insertAdjacentHTML('beforeend', `<div class="ct-field-error">${escapeHtml(error.message)}</div>`)
      }
    }))
    input.value = ''
    input.disabled = false
    onUploaded()
  })
}
