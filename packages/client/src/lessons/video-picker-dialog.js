/** Choose an uploaded video for a lesson. */

import { renderVideoLibrary } from './video-manager-page.js'
import { videoPath } from './video-table.js'
import { openDialog } from '../shared/dialog.js'

export function openVideoPicker(onPick) {
  const dialog = openDialog({ title: 'Choose a video', width: 860 })
  renderVideoLibrary(dialog.body, { onPick: (video) => { onPick(videoPath(video)); dialog.close() } })
}
