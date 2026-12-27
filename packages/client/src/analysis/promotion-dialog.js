/** Which piece a pawn becomes on the last rank. */

import { openDialog } from '../shared/dialog.js'
import { button } from '../shared/ui-parts.js'

const PIECES = [['q', 'Queen'], ['r', 'Rook'], ['b', 'Bishop'], ['n', 'Knight']]

/** @returns {{ choice: Promise<'q'|'r'|'b'|'n'|null>, close: () => void }} choice: null when the dialog is closed without one */
export function choosePromotion() {
  let dialog
  const choice = new Promise((resolve) => {
    let piece = null
    dialog = openDialog({
      title: 'Promote to',
      width: 320,
      bodyHtml: `<div class="ct-promotion">${PIECES.map(([letter, name]) => button(name, { size: 44, block: true, attrs: { 'data-piece': letter } })).join('')}</div>`,
      onClose: () => resolve(piece)
    })
    dialog.body.addEventListener('click', (e) => {
      const picked = e.target.closest('[data-piece]')
      if (!picked) return
      piece = picked.dataset.piece
      dialog.close()
    })
  })
  return { choice, close: dialog.close }
}
