/**
 * GenerateView.js
 * Chess puzzle generation, puzzle cards, export and reports.
 */

import { Chess } from 'chess.js'
import { apiClient, ApiError } from '../api/ApiClient.js'
import { openExercisePuzzleViewer } from '../exercises/ExercisePuzzleViewer.js'
import { showReportDialog } from '../reports/ReportDialog.js'
import {
  formatThemeName as formatThemeNameUtil,
  processPuzzles as processPuzzlesUtil,
  getThemeDataForMultiSelect,
  buildGenerateParams
} from '../puzzles/puzzleGeneration.js'
import { getDifficultyInfo } from '../shared/puzzle-difficulty.js'
import { positionBoard } from '../shared/position-board.js'
import { themeLabel } from '../shared/theme-label.js'
import { createThemeMultiSelect } from '../shared/theme-multi-select.js'
import { showToast } from '../shared/toast.js'
import { badge, button, emptyState, escapeHtml } from '../shared/ui-parts.js'

/** Board after the opponent's first move, which is what the solver sees. */
export function startingPosition(puzzle) {
  const chess = new Chess(puzzle.fen)
  let lastMove = []
  if (puzzle.opponentMove) {
    try {
      const move = chess.move(puzzle.opponentMove)
      lastMove = [move.from, move.to]
    } catch { /* keep the position as stored */ }
  }
  return { fen: chess.fen(), lastMove, solver: chess.turn() === 'w' ? 'White' : 'Black' }
}

/** A generated puzzle in the stored form of exercise puzzles: the moves as "e2e4 e7e5". */
export function asExercisePuzzle(puzzle) {
  const chess = new Chess(puzzle.fen)
  const moves = []
  try {
    for (const san of puzzle.solutionLine) moves.push(chess.move(san).lan)
  } catch { /* a damaged line stops where it breaks */ }
  return { id: puzzle.id, fen: puzzle.fen, rating: puzzle.rating, themes: puzzle.themes, moves: moves.join(' ') }
}

const solverMoves = (puzzle) => {
  const plies = puzzle.solutionLine.length
  return Math.max(1, puzzle.opponentMove ? Math.floor(plies / 2) : Math.ceil(plies / 2))
}

export class ChessQuizComposer {
  constructor() {
    this.puzzles = []
    this.solvedPuzzles = new Set()
    this.apiClient = apiClient
    this.themeMultiSelect = null
    this.initializeUI()
  }

  async initialize() {
    try {
      this.showLoading('Connecting to the server…')
      const stats = await this.apiClient.getStats()
      await this.populateThemeSelector()
      this.hideLoading()
      document.getElementById('results').innerHTML = emptyState('No puzzles yet', `Choose a theme and rating, then press Generate. ${stats.totalPuzzles.toLocaleString()} puzzles are available.`)
    } catch (error) {
      this.hideLoading()
      if (error instanceof ApiError && error.status === 0) {
        this.showToast('Cannot connect to server. Please ensure the server is running.', 'error')
      } else {
        this.showToast('Failed to initialize. Please refresh the page.', 'error')
      }
    }
  }

  initializeUI() {
    document.getElementById('generate-actions').innerHTML = button('Export FEN list', { icon: 'download', attrs: { id: 'export-btn', disabled: true } })
    document.getElementById('generate-submit').innerHTML = button('Generate', { kind: 'primary', icon: 'bolt', attrs: { id: 'generate-btn' } })
    document.getElementById('generate-btn').addEventListener('click', () => this.handleGenerate())
    document.getElementById('export-btn').addEventListener('click', () => this.handleExport())
  }

  async populateThemeSelector() {
    const container = document.getElementById('theme-select-container')
    if (!container) return
    try {
      const themes = await getThemeDataForMultiSelect(this.apiClient)
      this.themeMultiSelect = createThemeMultiSelect(container, themes, { tagsEl: document.getElementById('theme-tags') })
    } catch {
      container.innerHTML = '<div class="ct-field-error" role="alert">Themes could not be loaded</div>'
    }
  }

  formatThemeName(themeId) { return formatThemeNameUtil(themeId) }

  async handleGenerate() {
    const countInput = document.getElementById('puzzle-count')
    const ratingRangeSelect = document.getElementById('rating-range')
    const selectedThemes = this.themeMultiSelect ? this.themeMultiSelect.getSelected() : []
    const count = parseInt(countInput.value)
    const ratingRange = ratingRangeSelect.value

    if (!(count >= 1 && count <= 20)) {
      this.showToast('Enter a number from 1 to 20', 'error')
      return
    }

    try {
      const themeName = selectedThemes.length > 0 ? selectedThemes.map(t => themeLabel(this.formatThemeName(t))).join(', ') : 'any theme'
      const ratingText = ratingRange ? ` (${ratingRange})` : ''
      this.showLoading(`Generating ${count} puzzles for ${themeName}${ratingText}…`)

      const params = buildGenerateParams(selectedThemes, ratingRange, count)
      const puzzleData = await this.apiClient.generatePuzzles(params)
      this.puzzles = processPuzzlesUtil(puzzleData, selectedThemes)
      this.solvedPuzzles = new Set()
      this.hideLoading()
      this.renderPuzzles()
      document.getElementById('export-btn').disabled = false
    } catch (error) {
      this.hideLoading()
      this.showToast(error instanceof ApiError ? error.message : 'Failed to generate puzzles.', 'error')
    }
  }

  // ==================== Puzzle Cards ====================

  renderPuzzles() {
    const results = document.getElementById('results')
    results.innerHTML = this.puzzles.length
      ? this.puzzles.map((puzzle, index) => this.puzzleCardHtml(puzzle, index)).join('')
      : emptyState('No puzzles match', 'Try another theme or a wider rating range.')
    results.querySelectorAll('[data-action="view"]').forEach((btn) => {
      btn.addEventListener('click', () => this.openPuzzleViewer(Number(btn.closest('[data-puzzle-index]').dataset.puzzleIndex)))
    })
  }

  puzzleCardHtml(puzzle, index) {
    const { fen, lastMove, solver } = startingPosition(puzzle)
    const solved = this.solvedPuzzles.has(puzzle.id)
    const label = `Puzzle ${index + 1}, ${solver} to move`
    return `
      <div class="ct-card ct-puzzle-card" data-puzzle-index="${index}">
        ${positionBoard(fen, { flipped: solver === 'Black', lastMove, label })}
        <div class="ct-puzzle-info">
          <div class="ct-puzzle-line"><h2 class="ct-h2">${index + 1}. ${escapeHtml(themeLabel(puzzle.themeName))}</h2>${solved ? badge('Solved', 'success', 'check') : badge(getDifficultyInfo(puzzle.rating || 1200).label)}</div>
          <div class="ct-puzzle-line"><div class="ct-puzzle-meta">${solver} to move in ${solverMoves(puzzle)}${puzzle.rating ? `, rated ${Number(puzzle.rating)}` : ''}</div>${button(solved ? 'Review' : 'View', { size: 32, attrs: { 'data-action': 'view', 'aria-label': `${solved ? 'Review' : 'View'} puzzle ${index + 1}` } })}</div>
        </div>
      </div>`
  }

  _markCardSolved(puzzleIndex) {
    const puzzle = this.puzzles[puzzleIndex]
    if (!puzzle || this.solvedPuzzles.has(puzzle.id)) return
    this.solvedPuzzles.add(puzzle.id)
    this.renderPuzzles()
  }

  openPuzzleViewer(puzzleIndex) {
    openExercisePuzzleViewer({ name: 'Generated puzzles', puzzles: this.puzzles.map(asExercisePuzzle) }, {
      backLabel: 'Generate',
      startIndex: puzzleIndex,
      results: this.puzzles.map((p) => (this.solvedPuzzles.has(p.id) ? true : null)),
      onSolved: (index) => this._markCardSolved(index),
      extraActions: [
        { label: 'Analyze on Lichess', icon: 'external', run: (index) => window.open(`https://lichess.org/analysis/fromPosition/${encodeURIComponent(this.puzzles[index].fen)}`, '_blank', 'noopener') },
        { label: 'Report a problem', icon: 'flag', run: (index) => this.handleReport(this.puzzles[index].id, this.puzzles[index].themeName) }
      ]
    })
  }

  // ==================== Utilities ====================

  handleExport() {
    if (this.puzzles.length === 0) {
      this.showToast('No puzzles to export', 'error')
      return
    }
    const fenList = this.puzzles.map((p, i) => `${i + 1}. ${p.themeName}: ${p.fen}`).join('\n')
    const blob = new Blob([fenList], { type: 'text/plain' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `chess-puzzles-${Date.now()}.txt`
    document.body.appendChild(a)
    a.click()
    document.body.removeChild(a)
    URL.revokeObjectURL(url)
    this.showToast('FEN list exported', 'success')
  }

  handleReport(puzzleId, puzzleTheme) {
    showReportDialog(puzzleId, puzzleTheme, async (id, reason, notes) => {
      try {
        const result = await this.apiClient.reportPuzzle(id, reason, notes)
        if (result.success) {
          this.showToast('Report sent', 'success')
        } else {
          throw new Error(result.error || 'Failed to submit report')
        }
      } catch (error) {
        this.showToast(error.message, 'error')
        throw error
      }
    })
  }

  showLoading(message = 'Loading...') {
    const loading = document.getElementById('loading')
    if (loading) { loading.querySelector('p').textContent = message; loading.style.display = 'block' }
  }

  hideLoading() {
    const loading = document.getElementById('loading')
    if (loading) loading.style.display = 'none'
  }

  showToast(message, type = 'info') { showToast(message, type) }
}
