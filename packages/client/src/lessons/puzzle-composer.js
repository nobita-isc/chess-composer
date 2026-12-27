/**
 * puzzle-composer.js
 * Full-screen puzzle composer for lesson content.
 * Chess.com-style: board preview (left), form fields (right),
 * per-move hints with student/computer roles.
 * Supports multi-puzzle batch creation and single-puzzle editing.
 */

import { Chess } from 'chess.js'
import { Chessground } from 'chessground'
import { icon } from '../shared/ui-icons.js'
import { badge, button, escapeHtml } from '../shared/ui-parts.js'

/**
 * Parse SAN moves string into move sequence with roles.
 * Odd moves (1st, 3rd, 5th) = student, even moves (2nd, 4th) = computer.
 */
function parseMoveSequence(movesStr, chess) {
  if (!movesStr?.trim()) return []
  const tokens = movesStr.trim().split(/\s+/)
  const tempChess = new Chess(chess.fen())
  const moves = []
  for (let i = 0; i < tokens.length; i++) {
    try {
      const result = tempChess.move(tokens[i])
      if (result) {
        moves.push({ move: result.san, role: i % 2 === 0 ? 'student' : 'computer', hint: '', explanation: '' })
      }
    } catch { break }
  }
  return moves
}

/** Create a blank puzzle data object */
function createBlankPuzzle() {
  return { title: '', puzzle_fen: '', puzzle_moves: '', puzzle_instruction: '', description: '', puzzle_hints: [], puzzle_video_url: '', xp_reward: 20 }
}

/** Extract puzzle data from an existing content item */
function contentToPuzzleData(content) {
  let hints = []
  if (content.puzzle_hints) {
    try {
      const parsed = typeof content.puzzle_hints === 'string' ? JSON.parse(content.puzzle_hints) : content.puzzle_hints
      hints = Array.isArray(parsed) ? parsed : []
    } catch { hints = [] }
  }
  if (hints.length === 0 && content.puzzle_moves && content.puzzle_fen) {
    try { hints = parseMoveSequence(content.puzzle_moves, new Chess(content.puzzle_fen)) } catch { /* */ }
  }
  return {
    title: content.title || '', puzzle_fen: content.puzzle_fen || '', puzzle_moves: content.puzzle_moves || '',
    puzzle_instruction: content.puzzle_instruction || '', description: content.description || '', puzzle_hints: hints,
    puzzle_video_url: content.puzzle_video_url || '', xp_reward: content.xp_reward || 20, id: content.id
  }
}

/**
 * Open the full-screen puzzle composer for a lesson.
 * @param {object} params
 * @param {ApiClient} params.apiClient
 * @param {string} params.lessonId
 * @param {string} params.lessonTitle
 * @param {Function} params.onSave - Called after all puzzles saved
 * @param {Function} params.onClose
 * @param {object|null} params.existingContent - Edit existing content item (single-puzzle mode)
 */
export function openPuzzleComposer({ apiClient, lessonId, lessonTitle, onSave, onClose, existingContent = null }) {
  let boardInstance = null
  let chess = new Chess()
  const isEdit = !!existingContent

  // Multi-puzzle state: load from puzzle_challenges if available, else single puzzle
  let puzzles = [createBlankPuzzle()]
  if (isEdit && existingContent) {
    if (existingContent.puzzle_challenges) {
      try {
        const parsed = typeof existingContent.puzzle_challenges === 'string'
          ? JSON.parse(existingContent.puzzle_challenges) : existingContent.puzzle_challenges
        if (Array.isArray(parsed) && parsed.length > 0) {
          puzzles = parsed.map(ch => contentToPuzzleData(ch))
        } else {
          puzzles = [contentToPuzzleData(existingContent)]
        }
      } catch { puzzles = [contentToPuzzleData(existingContent)] }
    } else {
      puzzles = [contentToPuzzleData(existingContent)]
    }
  }
  let currentPuzzleIndex = 0

  const overlay = document.createElement('div')
  overlay.className = 'pv-overlay ct-composer'
  overlay.setAttribute('role', 'dialog')
  overlay.setAttribute('aria-modal', 'true')
  overlay.setAttribute('aria-label', 'Puzzle composer')
  document.body.appendChild(overlay)
  document.body.style.overflow = 'hidden'

  const close = () => {
    if (boardInstance) boardInstance.destroy()
    document.body.style.overflow = ''
    overlay.remove()
    onClose?.()
  }

  // ==================== Full Render ====================

  function render() {
    const puzzle = puzzles[currentPuzzleIndex]
    overlay.innerHTML = buildComposerHTML(lessonTitle, puzzle, currentPuzzleIndex, puzzles.length, isEdit)

    // Wire events
    overlay.querySelector('#pc-back').addEventListener('click', close)
    overlay.querySelector('#pc-cancel').addEventListener('click', close)
    wireFenInput()
    wireMovesInput()
    wireMoveSequenceEvents()
    wireSaveEvents()
    wireMultiPuzzleEvents()

    // Populate form from current puzzle data
    populateForm(puzzle)
    initBoard()
    renderMoveSequence()
  }

  // ==================== Board ====================

  function initBoard() {
    const boardEl = overlay.querySelector('#pc-board')
    const puzzle = puzzles[currentPuzzleIndex]
    try { chess = new Chess(puzzle.puzzle_fen || undefined) } catch { chess = new Chess() }
    const turn = chess.turn()

    if (boardInstance) boardInstance.destroy()
    boardInstance = Chessground(boardEl, {
      fen: chess.fen(),
      orientation: turn === 'b' ? 'black' : 'white',
      viewOnly: true,
      coordinates: false,
      animation: { enabled: true, duration: 200 },
      highlight: { lastMove: true }
    })
    overlay.querySelector('#pc-turn-badge').textContent = turn === 'w' ? 'White to move' : 'Black to move'
  }

  function refreshBoard() {
    const fen = overlay.querySelector('#pc-fen').value.trim()
    if (!fen) return
    try {
      chess = new Chess(fen)
      boardInstance.set({ fen: chess.fen(), orientation: chess.turn() === 'b' ? 'black' : 'white' })
      overlay.querySelector('#pc-turn-badge').textContent = chess.turn() === 'w' ? 'White to move' : 'Black to move'
      overlay.querySelector('#pc-fen-error').textContent = ''
    } catch {
      overlay.querySelector('#pc-fen-error').textContent = 'Invalid FEN position'
    }
  }

  // ==================== Event Wiring ====================

  function wireFenInput() {
    let debounceTimer = null
    overlay.querySelector('#pc-fen').addEventListener('input', () => {
      clearTimeout(debounceTimer)
      debounceTimer = setTimeout(() => refreshBoard(), 300)
    })
  }

  function wireMovesInput() {
    overlay.querySelector('#pc-parse-moves').addEventListener('click', () => {
      const movesStr = overlay.querySelector('#pc-moves').value.trim()
      const fenStr = overlay.querySelector('#pc-fen').value.trim()
      if (!movesStr || !fenStr) return
      try {
        const tempChess = new Chess(fenStr)
        puzzles = puzzles.map((p, i) => i === currentPuzzleIndex ? { ...p, puzzle_hints: parseMoveSequence(movesStr, tempChess) } : p)
        renderMoveSequence()
      } catch { /* ignore */ }
    })
  }

  function wireMoveSequenceEvents() {
    overlay.querySelector('#pc-add-move').addEventListener('click', () => {
      const hints = getCurrentHints()
      const nextRole = hints.length % 2 === 0 ? 'student' : 'computer'
      puzzles = puzzles.map((p, i) => i === currentPuzzleIndex ? { ...p, puzzle_hints: [...hints, { move: '', role: nextRole, hint: '', explanation: '' }] } : p)
      renderMoveSequence()
    })
  }

  function wireSaveEvents() {
    overlay.querySelector('#pc-save').addEventListener('click', async () => {
      // Save current form state first
      saveCurrentFormState()

      // Auto-generate titles for untitled puzzles
      puzzles = puzzles.map((p, i) => p.title ? p : { ...p, title: `Challenge ${i + 1}` })

      // Validate all puzzles — FEN + moves
      for (let i = 0; i < puzzles.length; i++) {
        const p = puzzles[i]
        if (!p.puzzle_fen) {
          currentPuzzleIndex = i
          render()
          overlay.querySelector('#pc-fen-error').textContent = 'FEN position is required'
          return
        }
        try { new Chess(p.puzzle_fen) } catch {
          currentPuzzleIndex = i
          render()
          overlay.querySelector('#pc-fen-error').textContent = 'Invalid FEN position'
          return
        }
        const moveError = validatePuzzleMoves(p)
        if (moveError) {
          currentPuzzleIndex = i
          render()
          overlay.querySelector('#pc-save-error').textContent = `Puzzle ${i + 1}: ${moveError}`
          return
        }
      }

      const saveBtn = overlay.querySelector('#pc-save')
      saveBtn.textContent = 'Saving…'
      saveBtn.disabled = true

      try {
        // Build challenges array — each puzzle becomes one challenge
        const challenges = puzzles.map(p => ({
          title: p.title,
          puzzle_fen: p.puzzle_fen,
          puzzle_moves: (p.puzzle_hints || []).map(m => m.move).filter(Boolean).join(' ') || p.puzzle_moves,
          puzzle_instruction: p.puzzle_instruction || null,
          puzzle_hints: p.puzzle_hints || [],
          puzzle_video_url: p.puzzle_video_url || null,
          xp_reward: p.xp_reward || 20
        }))

        // Use first puzzle's data for the top-level fields (backward compat)
        const first = challenges[0]
        const data = {
          title: first.title,
          puzzle_fen: first.puzzle_fen,
          puzzle_moves: first.puzzle_moves,
          puzzle_instruction: first.puzzle_instruction,
          puzzle_hints: first.puzzle_hints?.length > 0 ? JSON.stringify(first.puzzle_hints) : null,
          puzzle_video_url: first.puzzle_video_url,
          puzzle_challenges: JSON.stringify(challenges),
          description: puzzles[0].description || null,
          xp_reward: challenges.reduce((sum, c) => sum + (c.xp_reward || 20), 0)
        }

        if (isEdit && existingContent?.id) {
          await apiClient.updateContent(existingContent.id, data)
        } else {
          await apiClient.createContent(lessonId, { content_type: 'puzzle', ...data })
        }
        onSave?.()
        close()
      } catch (err) {
        saveBtn.textContent = puzzles.length > 1 ? 'Save all puzzles' : isEdit ? 'Save changes' : 'Save puzzle'
        saveBtn.disabled = false
        overlay.querySelector('#pc-save-error').textContent = err.message
      }
    })
  }

  function wireMultiPuzzleEvents() {
    // Add Puzzle button
    const addBtn = overlay.querySelector('#pc-add-puzzle')
    if (addBtn) {
      addBtn.addEventListener('click', () => {
        saveCurrentFormState()
        puzzles = [...puzzles, createBlankPuzzle()]
        currentPuzzleIndex = puzzles.length - 1
        render()
      })
    }

    // Delete current puzzle
    const deleteBtn = overlay.querySelector('#pc-delete-puzzle')
    if (deleteBtn) {
      deleteBtn.addEventListener('click', () => {
        if (puzzles.length <= 1) return
        puzzles = puzzles.filter((_, i) => i !== currentPuzzleIndex)
        currentPuzzleIndex = Math.min(currentPuzzleIndex, puzzles.length - 1)
        render()
      })
    }

    // Prev/Next puzzle navigation with move validation
    overlay.querySelector('#pc-prev-puzzle')?.addEventListener('click', () => {
      if (currentPuzzleIndex <= 0) return
      validateCurrentPuzzle() // warn but allow navigation
      currentPuzzleIndex--
      render()
    })
    overlay.querySelector('#pc-next-puzzle')?.addEventListener('click', () => {
      if (currentPuzzleIndex >= puzzles.length - 1) return
      validateCurrentPuzzle() // warn but allow navigation
      currentPuzzleIndex++
      render()
    })
  }

  // ==================== Validation ====================

  /**
   * Validate that all moves in a puzzle's hint sequence are legal from its FEN.
   * Returns null if valid, or an error string if invalid.
   */
  function validatePuzzleMoves(puzzle) {
    if (!puzzle.puzzle_fen) return null // no FEN = nothing to validate
    const hints = puzzle.puzzle_hints || []
    if (hints.length === 0) return null

    try {
      const tempChess = new Chess(puzzle.puzzle_fen)
      for (let i = 0; i < hints.length; i++) {
        const move = hints[i].move
        if (!move) return `Move ${i + 1} is empty`
        try {
          const result = tempChess.move(move)
          if (!result) return `Move ${i + 1} "${move}" is not legal in this position`
        } catch {
          return `Move ${i + 1} "${move}" is not a valid move`
        }
      }
    } catch {
      return 'Invalid FEN position'
    }
    return null
  }

  /**
   * Validate current puzzle and show warning. Returns true if valid or user can proceed.
   */
  function validateCurrentPuzzle() {
    saveCurrentFormState()
    const puzzle = puzzles[currentPuzzleIndex]
    const error = validatePuzzleMoves(puzzle)
    if (error) {
      overlay.querySelector('#pc-save-error').textContent = `Puzzle ${currentPuzzleIndex + 1}: ${error}`
      return false
    }
    overlay.querySelector('#pc-save-error').textContent = ''
    return true
  }

  // ==================== State Management ====================

  function getCurrentHints() {
    return puzzles[currentPuzzleIndex].puzzle_hints || []
  }

  function saveCurrentFormState() {
    const el = overlay
    puzzles = puzzles.map((p, i) => {
      if (i !== currentPuzzleIndex) return p
      return {
        ...p,
        title: el.querySelector('#pc-title')?.value?.trim() || '',
        puzzle_fen: el.querySelector('#pc-fen')?.value?.trim() || '',
        puzzle_moves: el.querySelector('#pc-moves')?.value?.trim() || '',
        puzzle_instruction: el.querySelector('#pc-instruction')?.value?.trim() || '',
        description: el.querySelector('#pc-description')?.value?.trim() || '',
        puzzle_video_url: el.querySelector('#pc-video-url')?.value?.trim() || '',
        xp_reward: parseInt(el.querySelector('#pc-xp')?.value) || 20
      }
    })
  }

  function populateForm(puzzle) {
    const el = overlay
    el.querySelector('#pc-title').value = puzzle.title || ''
    el.querySelector('#pc-fen').value = puzzle.puzzle_fen || ''
    el.querySelector('#pc-moves').value = puzzle.puzzle_moves || ''
    el.querySelector('#pc-instruction').value = puzzle.puzzle_instruction || ''
    el.querySelector('#pc-description').value = puzzle.description || ''
    el.querySelector('#pc-video-url').value = puzzle.puzzle_video_url || ''
    el.querySelector('#pc-xp').value = puzzle.xp_reward || 20
  }

  // ==================== Move Sequence Rendering ====================

  function renderMoveSequence() {
    const container = overlay.querySelector('#pc-move-list')
    const hints = getCurrentHints()

    if (hints.length === 0) {
      container.innerHTML = '<div class="ct-note">Enter the solution moves, then press Read moves.</div>'
      return
    }

    container.innerHTML = hints.map((m, i) => {
      const isStudent = m.role === 'student'
      const field = (name, label, placeholder = '') => `<input type="text" class="ct-input" value="${escapeHtml(m[name])}" aria-label="${label}, move ${i + 1}" placeholder="${escapeHtml(placeholder)}" data-field="${name}" data-index="${i}">`
      return `
        <div class="ct-composer-move">
          <div class="ct-composer-move-head"><span>${i + 1}.</span>${badge(isStudent ? 'Student' : 'Computer', isStudent ? 'success' : 'neutral')}${field('move', 'Move', 'Nf6')}${button('', { icon: 'trash', size: 32, kind: 'danger-quiet', name: `Remove move ${i + 1}`, attrs: { 'data-remove-move': String(i) } })}</div>
          ${isStudent ? field('hint', 'Hint', 'Hint, for example: block the attack on f7') : ''}
          ${field('explanation', 'Explanation', isStudent ? 'Shown after the right move' : 'Why the computer plays this')}
        </div>`
    }).join('')

    // Wire move field changes (immutable)
    container.querySelectorAll('input[data-field]').forEach(input => {
      input.addEventListener('input', () => {
        const idx = parseInt(input.dataset.index)
        const field = input.dataset.field
        const updated = getCurrentHints().map((m, i) => i === idx ? { ...m, [field]: input.value } : m)
        puzzles = puzzles.map((p, i) => i === currentPuzzleIndex ? { ...p, puzzle_hints: updated } : p)
      })
    })

    // Wire remove buttons
    container.querySelectorAll('button[data-remove-move]').forEach(btn => {
      btn.addEventListener('click', () => {
        const idx = parseInt(btn.getAttribute('data-remove-move'))
        let updated = getCurrentHints().filter((_, i) => i !== idx)
        updated = updated.map((m, i) => ({ ...m, role: i % 2 === 0 ? 'student' : 'computer' }))
        puzzles = puzzles.map((p, i) => i === currentPuzzleIndex ? { ...p, puzzle_hints: updated } : p)
        renderMoveSequence()
      })
    })
  }

  // Initial render
  render()
}

// ==================== HTML Builder ====================

const field = (id, label, control) => `<div class="ct-field"><label for="${id}">${label}</label>${control}</div>`

function buildComposerHTML(lessonTitle, puzzle, puzzleIndex, puzzleCount, isEdit) {
  const saveLabel = puzzleCount > 1 ? 'Save all puzzles' : isEdit ? 'Save changes' : 'Save puzzle'
  return `
    <header class="ct-solve-head">
      <button type="button" class="ct-solve-back" id="pc-back">${icon('left', 20)}Back</button>
      <h1>Puzzle composer${lessonTitle ? `: ${escapeHtml(lessonTitle)}` : ''}</h1>
      <div class="ct-solve-count">${isEdit ? 'Editing' : 'New puzzle'}</div>
    </header>
    <div class="ct-composer-body">
      <div class="ct-composer-board"><div class="ct-board-live"><div id="pc-board"></div></div><div class="ct-h2" id="pc-turn-badge">White to move</div></div>
      <div class="ct-composer-form">
        ${field('pc-title', 'Title', '<input type="text" id="pc-title" class="ct-input" placeholder="Optional">')}
        ${field('pc-fen', 'Position (FEN)', '<input type="text" id="pc-fen" class="ct-input ct-input--code" placeholder="rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1"><div id="pc-fen-error" class="form-error" role="alert"></div>')}
        ${field('pc-instruction', 'Instruction for students', '<textarea id="pc-instruction" class="ct-input" rows="2" placeholder="White threatens f7. How should Black defend?"></textarea>')}
        ${field('pc-description', 'Notes for students', '<textarea id="pc-description" class="ct-input" rows="3" placeholder="Explain the idea in more detail"></textarea>')}
        <div class="ct-composer-row">
          ${field('pc-moves', 'Solution moves', '<input type="text" id="pc-moves" class="ct-input ct-input--code" placeholder="Nf6 d4 Bb4 Nxe5 d5">')}
          ${button('Read moves', { attrs: { id: 'pc-parse-moves' } })}
          ${field('pc-xp', 'XP', '<input type="number" id="pc-xp" class="ct-input" value="20" min="5" max="100">')}
        </div>
        <div class="ct-composer-list"><div class="ct-composer-list-head"><h2 class="ct-h2">Moves</h2>${button('Add move', { icon: 'plus', size: 32, attrs: { id: 'pc-add-move' } })}</div><div id="pc-move-list"></div></div>
        ${field('pc-video-url', 'Video link (optional)', '<input type="text" id="pc-video-url" class="ct-input" placeholder="https://youtube.com/watch?v=…">')}
        <div id="pc-save-error" class="form-error" role="alert"></div>
      </div>
    </div>
    <footer class="ct-composer-foot">
      <div>
        ${button('', { icon: 'left', name: 'Previous puzzle', attrs: { id: 'pc-prev-puzzle', disabled: puzzleIndex <= 0 } })}
        <strong>Puzzle ${puzzleIndex + 1} of ${puzzleCount}</strong>
        ${button('', { icon: 'right', name: 'Next puzzle', attrs: { id: 'pc-next-puzzle', disabled: puzzleIndex >= puzzleCount - 1 } })}
        ${button('Add puzzle', { icon: 'plus', attrs: { id: 'pc-add-puzzle' } })}
        ${puzzleCount > 1 ? button('Delete puzzle', { icon: 'trash', kind: 'danger-quiet', attrs: { id: 'pc-delete-puzzle' } }) : ''}
      </div>
      <div>${button('Cancel', { attrs: { id: 'pc-cancel' } })}${button(saveLabel, { kind: 'primary', attrs: { id: 'pc-save' } })}</div>
    </footer>`
}
