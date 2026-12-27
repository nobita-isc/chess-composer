/** Which piece a pawn becomes on the last rank. */

import { openDialog } from '../shared/dialog.js'
import { button } from '../shared/ui-parts.js'

const PIECES = [['q', 'Queen'], ['r', 'Rook'], ['b', 'Bishop'], ['n', 'Knight']]

/** @returns {Promise<'q'|'r'|'b'|'n'|null>} null when the user closes the dialog */
export function choosePromotion() {
  return new Promise((resolve) => {
    let choice = null
    const dialog = openDialog({
      title: 'Promote to',
      width: 320,
      bodyHtml: `<div class="ct-promotion">${PIECES.map(([piece, name]) => button(name, { size: 44, block: true, attrs: { 'data-piece': piece } })).join('')}</div>`,
      onClose: () => resolve(choice)
    })
    dialog.body.addEventListener('click', (e) => {
      const picked = e.target.closest('[data-piece]')
      if (!picked) return
      choice = picked.dataset.piece
      dialog.close()
    })
  })
}
