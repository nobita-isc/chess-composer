/** Button that opens the menu of extra actions for one table row. */

import { button } from './ui-parts.js'

export function rowMoreButton(rowName) {
  return button('', { icon: 'more', size: 32, kind: 'quiet', name: `More actions for ${rowName}`, className: 'ct-more', attrs: { 'data-action': 'more', 'aria-haspopup': 'menu', 'aria-expanded': 'false' } })
}
