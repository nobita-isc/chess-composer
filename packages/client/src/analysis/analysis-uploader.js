/**
 * analysis-uploader.js
 * Modal for adding games: drag-drop / browse .pgn files, or paste PGN text.
 * Delegates to ApiClient (uploadPgnFiles / createGameAnalyses) and reports created records.
 */

import { escapeHtml } from '../shared/chess-puzzle-utils.js'

/**
 * @param {{ apiClient: object, onCreated: (rows:Array)=>void, onClose: ()=>void }} opts
 * @returns {HTMLElement} modal element (append to DOM)
 */
export function renderUploader({ apiClient, onCreated, onClose }) {
  const modal = document.createElement('div')
  modal.className = 'ga-modal'
  modal.innerHTML = `
    <div class="ga-uploader">
      <div class="ga-uploader-head">
        <h3>Add games</h3>
        <button class="ga-btn ga-up-close" title="Close">✕</button>
      </div>
      <div class="ga-dropzone" tabindex="0">
        <strong>Drop .pgn files</strong> here, or click to browse (multiple allowed)
        <input type="file" accept=".pgn,.txt" multiple hidden>
        <div class="ga-drop-files"></div>
      </div>
      <div class="ga-or">— or paste PGN —</div>
      <textarea class="ga-paste" rows="6" placeholder="[Event &quot;...&quot;]\n1. e4 e5 2. Nf3 ..."></textarea>
      <div class="ga-uploader-foot">
        <span class="ga-up-status"></span>
        <button class="ga-btn ga-primary ga-up-submit">Add games</button>
      </div>
    </div>`

  const fileInput = modal.querySelector('input[type=file]')
  const dropzone = modal.querySelector('.ga-dropzone')
  const dropFiles = modal.querySelector('.ga-drop-files')
  const paste = modal.querySelector('.ga-paste')
  const status = modal.querySelector('.ga-up-status')
  const submitBtn = modal.querySelector('.ga-up-submit')
  let chosen = []

  const close = () => { modal.remove(); if (onClose) onClose() }

  function showFiles() {
    dropFiles.innerHTML = chosen.map((f) => `<span class="ga-chip">${escapeHtml(f.name)}</span>`).join('')
  }

  dropzone.addEventListener('click', () => fileInput.click())
  fileInput.addEventListener('change', () => { chosen = Array.from(fileInput.files || []); showFiles() })
  dropzone.addEventListener('dragover', (e) => { e.preventDefault(); dropzone.classList.add('drag') })
  dropzone.addEventListener('dragleave', () => dropzone.classList.remove('drag'))
  dropzone.addEventListener('drop', (e) => {
    e.preventDefault()
    dropzone.classList.remove('drag')
    chosen = Array.from(e.dataTransfer.files || [])
    showFiles()
  })
  modal.querySelector('.ga-up-close').addEventListener('click', close)
  modal.addEventListener('click', (e) => { if (e.target === modal) close() })

  submitBtn.addEventListener('click', async () => {
    submitBtn.disabled = true
    status.textContent = 'Uploading…'
    try {
      let rows = []
      if (chosen.length > 0) {
        rows = await apiClient.uploadPgnFiles(chosen, (pct) => { status.textContent = `Uploading… ${pct}%` })
      } else if (paste.value.trim()) {
        rows = await apiClient.createGameAnalyses(paste.value.trim())
      } else {
        status.textContent = 'Choose a file or paste PGN.'
        submitBtn.disabled = false
        return
      }
      if (onCreated) onCreated(rows || [])
      close()
    } catch (err) {
      status.textContent = `Error: ${err.message}`
      submitBtn.disabled = false
    }
  })

  return modal
}
