/** Add games: PGN files, dropped or chosen, or pasted text. */

import { openDialog } from '../shared/dialog.js'
import { icon } from '../shared/ui-icons.js'
import { badge, button } from '../shared/ui-parts.js'

/** @param {{ apiClient: object, onCreated: (rows: Array) => void }} opts */
export function showUploader({ apiClient, onCreated }) {
  const dialog = openDialog({
    title: 'Add games',
    width: 560,
    bodyHtml: `
      <label class="ct-drop">${icon('upload', 24)}<span><strong>Drop PGN files here</strong>, or click to choose</span><input type="file" class="ct-visually-hidden" accept=".pgn,.txt" multiple><span class="ct-actions" data-files></span></label>
      <div class="ct-field"><label for="pgn-text">Or paste the PGN</label><textarea class="ct-input ct-code" id="pgn-text" rows="6" placeholder="1. e4 e5 2. Nf3 …"></textarea></div>
      <div class="ct-field-error" data-error role="alert" hidden></div>`,
    footerHtml: button('Cancel', { attrs: { 'data-dialog-close': true } }) + button('Add games', { kind: 'primary', attrs: { 'data-action': 'add' } })
  })
  const $ = (selector) => dialog.el.querySelector(selector)
  const drop = $('.ct-drop')
  const submit = $('[data-action="add"]')
  let files = []

  const fail = (message) => { $('[data-error]').hidden = !message; $('[data-error]').textContent = message }
  const choose = (list) => {
    files = [...(list || [])]
    $('[data-files]').innerHTML = files.map((f) => badge(f.name)).join('')
    fail('')
  }

  drop.querySelector('input').addEventListener('change', (e) => choose(e.target.files))
  drop.addEventListener('dragover', (e) => { e.preventDefault(); drop.dataset.over = '' })
  drop.addEventListener('dragleave', () => { delete drop.dataset.over })
  drop.addEventListener('drop', (e) => { e.preventDefault(); delete drop.dataset.over; choose(e.dataTransfer.files) })

  submit.addEventListener('click', async () => {
    const text = $('#pgn-text').value.trim()
    if (!files.length && !text) return fail('Choose a file or paste a PGN')
    fail('')
    submit.disabled = true
    submit.textContent = 'Adding…'
    try {
      const rows = files.length
        ? await apiClient.uploadPgnFiles(files, (percent) => { submit.textContent = `Adding… ${percent}%` })
        : await apiClient.createGameAnalyses(text)
      dialog.close()
      onCreated(rows || [])
    } catch (error) {
      submit.disabled = false
      submit.textContent = 'Add games'
      fail(error.message)
    }
  })
}
