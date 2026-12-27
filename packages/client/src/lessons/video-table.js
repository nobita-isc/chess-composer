/** The uploaded videos as a table: to manage them, or to choose one. */

import { button, emptyState, escapeHtml, table } from '../shared/ui-parts.js'
import { shortDate } from '../shared/week-format.js'

const COLUMNS = [
  { label: 'Video', width: 38 },
  { label: 'Folder', width: 16 },
  { label: 'Size', width: 12, end: true },
  { label: 'Added', width: 14 },
  { label: 'Actions', width: 20, end: true }
]

export const videoTitle = (video) => video.title || video.original_name || 'Untitled'

/** Server path that a lesson stores for an uploaded video. */
export const videoPath = (video) => {
  const fileName = (video.file_path || '').split('/').pop()
  return fileName ? `/uploads/videos/${fileName}` : ''
}

export function fileSize(bytes) {
  if (!bytes) return ''
  return bytes < 1024 * 1024 ? `${Math.round(bytes / 1024)} KB` : `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}

const orNone = (text) => (text ? escapeHtml(text) : '<span class="ct-muted">None</span>')

export function videoTable(videos, { picking, filtered }) {
  if (!videos.length) {
    return filtered ? emptyState('No videos match', 'Try another folder or search.') : emptyState('No videos yet', 'Upload videos to use them in lessons.')
  }
  return table(COLUMNS, videos.map((video) => ({
    attrs: { 'data-id': video.id },
    cells: [
      escapeHtml(videoTitle(video)),
      orNone(video.folder),
      orNone(fileSize(video.file_size)),
      escapeHtml(shortDate(video.created_at)),
      `<div class="ct-row-actions">${picking
        ? button('Select', { size: 32, kind: 'primary', attrs: { 'data-action': 'pick' } })
        : button('', { size: 32, icon: 'link', name: `Copy link to ${videoTitle(video)}`, attrs: { 'data-action': 'copy' } }) +
          button('Rename', { size: 32, attrs: { 'data-action': 'rename' } }) +
          button('Delete', { size: 32, kind: 'danger', attrs: { 'data-action': 'delete' } })}</div>`
    ]
  })), { min: 760 })
}
