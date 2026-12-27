/** Shared markup of the two list panes in the course editor. */

import { rowMoreButton } from '../shared/row-more-button.js'
import { escapeHtml } from '../shared/ui-parts.js'

export const paneHtml = (title, action, listHtml) =>
  `<div class="ct-pane-head"><h2 class="ct-h2">${title}</h2>${action}</div><div class="ct-pane-list">${listHtml}</div>`

export function listItem({ id, title, note, selected, number }) {
  return `<div class="ct-pane-item" data-id="${escapeHtml(id)}"${selected ? ' data-selected' : ''}>
    <button type="button" class="ct-pane-link" data-action="select"${selected ? ' aria-current="true"' : ''}>${number ? `<span class="ct-pane-number">${number}</span>` : ''}<span class="ct-pane-text">${escapeHtml(title)}<span class="ct-pane-note">${escapeHtml(note)}</span></span></button>${rowMoreButton(title)}
  </div>`
}
