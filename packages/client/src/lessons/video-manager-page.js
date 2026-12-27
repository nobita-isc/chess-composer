/**
 * video-manager-page.js
 * Video library: upload, find, rename and delete videos. The library part also serves the video picker.
 */

import { showVideoUploadDialog } from './video-upload-dialog.js'
import { videoPath, videoTable, videoTitle } from './video-table.js'
import { debounce } from './shared/debounce.js'
import { apiClient } from '../api/ApiClient.js'
import { showAppConfirm, showAppPrompt } from '../shared/app-dialogs.js'
import { showToast } from '../shared/toast.js'
import { button, errorState, escapeHtml, loadingState, pageHead } from '../shared/ui-parts.js'

const SEARCH_DELAY_MS = 300

/**
 * Folder filter, search and the table.
 * @param {HTMLElement} container
 * @param {{ onPick?: (video: object) => void }} [opts] - with onPick, rows offer "Select" only
 * @returns {{ refresh: () => Promise<void>, folders: () => string[] }}
 */
export function renderVideoLibrary(container, { onPick } = {}) {
  let folders = []
  let request = 0
  container.innerHTML = `
    <div class="ct-card ct-filters">
      <div class="ct-field ct-filters-wide"><label for="video-search">Search</label><input type="search" class="ct-input" id="video-search" placeholder="Video title"></div>
      <div class="ct-field ct-filters-count"><label for="video-folder">Folder</label><select class="ct-input" id="video-folder"><option value="">All folders</option></select></div>
    </div>
    <div id="video-list">${loadingState('Loading videos…')}</div>`
  const listEl = container.querySelector('#video-list')
  const search = container.querySelector('#video-search')
  const folder = container.querySelector('#video-folder')

  const run = async (action, video) => {
    try {
      if (action === 'pick') return onPick(video)
      if (action === 'copy') {
        await navigator.clipboard.writeText(window.location.origin + videoPath(video))
        return showToast('Link copied. It plays only inside lessons.')
      }
      if (action === 'rename') {
        const title = await showAppPrompt({ title: 'Rename video', defaultValue: videoTitle(video), placeholder: 'Video title' })
        if (!title || title === videoTitle(video)) return
        await apiClient.updateVideo(video.id, { title })
        showToast('Video renamed')
      }
      if (action === 'delete') {
        const ok = await showAppConfirm({ title: 'Delete video?', message: `"${videoTitle(video)}" will be permanently deleted. Lessons that use it will no longer play it.`, confirmLabel: 'Delete video' })
        if (!ok) return
        await apiClient.deleteVideo(video.id)
        showToast('Video deleted')
      }
      refresh()
    } catch (error) {
      showToast(error.message, 'error')
    }
  }

  const loadList = async () => {
    const mine = ++request
    const q = search.value.trim()
    try {
      const videos = (await apiClient.getVideos({ q: q || undefined, folder: folder.value || undefined })) || []
      if (mine !== request) return
      listEl.innerHTML = videoTable(videos, { picking: Boolean(onPick), filtered: Boolean(q || folder.value) })
      listEl.querySelectorAll('[data-action]').forEach((btn) => btn.addEventListener('click', () =>
        run(btn.dataset.action, videos.find((v) => String(v.id) === btn.closest('tr').dataset.id))))
    } catch (error) {
      if (mine === request) listEl.innerHTML = errorState(error.message)
    }
  }

  const loadFolders = async () => {
    try {
      folders = (await apiClient.getVideoFolders()) || []
    } catch {
      return // the list still works without the folder filter
    }
    const chosen = folder.value
    folder.innerHTML = '<option value="">All folders</option>' + folders.map((f) => `<option value="${escapeHtml(f)}">${escapeHtml(f)}</option>`).join('')
    folder.value = folders.includes(chosen) ? chosen : ''
  }

  const refresh = async () => { await loadFolders(); await loadList() }

  folder.addEventListener('change', loadList)
  search.addEventListener('input', debounce(loadList, SEARCH_DELAY_MS))
  refresh()
  return { refresh, folders: () => folders }
}

export function renderVideoManagerPage(container) {
  container.innerHTML = `${pageHead('Video library', 'Upload and manage lesson videos', button('Upload videos', { kind: 'primary', icon: 'upload', attrs: { id: 'video-upload' } }))}<div class="ct-stack ct-stack--24" id="video-library"></div>`
  const library = renderVideoLibrary(container.querySelector('#video-library'))
  container.querySelector('#video-upload').addEventListener('click', () => showVideoUploadDialog(apiClient, { folders: library.folders(), onUploaded: library.refresh }))
  return () => {}
}
