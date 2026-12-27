/**
 * analysis-page.js
 * Game Analysis controller. Two states: library list ⇄ single-game review.
 * Owns a shared Stockfish engine (one instance, one analysis at a time) and the batch runner.
 * Used by both the admin route and the student dashboard tab.
 */

import { showUploader } from './analysis-uploader.js'
import { renderGameList } from './analysis-list.js'
import { gameTitle, renderReview } from './analysis-review.js'
import { StockfishEngine } from './stockfish-engine.js'
import { analyzeGame } from './game-analyzer.js'
import { createPositionEvaluator } from './position-evaluator.js'
import { updateSavedAnalysis } from './saved-analysis.js'
import { showAppConfirm } from '../shared/app-dialogs.js'
import { showToast } from '../shared/toast.js'
import { button, errorState, loadingState, pageHead, progressBar } from '../shared/ui-parts.js'

const DEPTH = 14 // modern WASM engine handles this fast (~0.2s/move); deeper = more accurate

let sharedEngine = null
let enginePromise = null

/** Lazily create + init a single shared engine (browser-only). */
async function getEngine() {
  if (sharedEngine?.isReady) return sharedEngine
  if (sharedEngine) sharedEngine = enginePromise = null // it stopped answering: start a new one
  if (!enginePromise) {
    enginePromise = (async () => {
      const e = new StockfishEngine()
      await e.init()
      sharedEngine = e
      return e
    })().catch((err) => {
      enginePromise = null // allow retry on next call instead of caching the failure
      throw err
    })
  }
  return enginePromise
}

/**
 * @param {HTMLElement} container
 * @param {object} apiClient
 * @returns {() => void} cleanup
 */
export function renderAnalysisPage(container, apiClient) {
  const root = document.createElement('div')
  root.className = 'ct-analysis'
  container.replaceChildren(root)
  let cleanup = null
  let left = false // the user went to another page: an analysis still running must not draw here

  const dropCleanup = () => { cleanup?.(); cleanup = null }

  async function showList() {
    root.dataset.view = 'list'
    dropCleanup()
    root.innerHTML = `
      ${pageHead('Game analysis', 'Review your games move by move',
        button('Analyze all', { icon: 'chart', attrs: { 'data-action': 'analyze-all', disabled: true } }) + button('Add games', { kind: 'primary', icon: 'plus', attrs: { 'data-action': 'add' } }))}
      <div data-list>${loadingState('Loading games…')}</div>`
    const slot = root.querySelector('[data-list]')
    root.querySelector('[data-action="add"]').addEventListener('click', () => showUploader({ apiClient, onCreated: showList }))

    let games
    try {
      games = (await apiClient.listGameAnalyses({ limit: 200 })) || []
    } catch (error) {
      slot.innerHTML = errorState(error.message)
      return
    }

    const list = renderGameList(games, {
      onOpen: (game) => openGame(game.id),
      onAnalyze: (game) => runAnalysis(game.id, list),
      onDelete: async (game) => {
        const ok = await showAppConfirm({ title: 'Delete game?', message: `"${gameTitle(game)}" and its analysis will be permanently deleted.`, confirmLabel: 'Delete game' })
        if (!ok) return
        try {
          await apiClient.deleteGameAnalysis(game.id)
          showToast('Game deleted')
          showList()
        } catch (error) {
          showToast(error.message, 'error')
        }
      }
    })
    slot.replaceChildren(list.el)

    const waiting = games.filter((g) => g.status !== 'done')
    const allBtn = root.querySelector('[data-action="analyze-all"]')
    allBtn.disabled = !waiting.length
    allBtn.addEventListener('click', async () => {
      allBtn.disabled = true
      for (const g of waiting) await runAnalysis(g.id, list)
    })
  }

  /** Analyze one game and persist results, updating its row live. */
  async function runAnalysis(id, list) {
    try {
      list.showStatus(id, 'Starting…')
      const engine = await getEngine()
      const game = await apiClient.getGameAnalysis(id)
      const result = await analyzeGame(game.pgn, engine, {
        depth: DEPTH,
        onProgress: (d, t) => list.showStatus(id, `Analyzing, ${Math.round((d / t) * 100)}%`)
      })
      await apiClient.saveGameAnalysis(id, {
        analysis: result,
        accuracyWhite: result.accuracyWhite,
        accuracyBlack: result.accuracyBlack,
        engine: result.engine,
        depth: result.depth
      })
      list.update({ ...game, status: 'done', accuracy_white: result.accuracyWhite, accuracy_black: result.accuracyBlack })
    } catch (error) {
      list.showStatus(id, 'Failed', 'danger')
      showToast(`Analysis failed: ${error.message}`, 'error')
    }
  }

  function persist(game, analysis) {
    apiClient
      .saveGameAnalysis(game.id, {
        analysis,
        accuracyWhite: analysis.accuracyWhite,
        accuracyBlack: analysis.accuracyBlack,
        engine: analysis.engine,
        depth: analysis.depth
      })
      .catch((error) => showToast(`Analysis was not saved: ${error.message}`, 'error'))
  }

  function showReview(game, analysis) {
    if (left) return
    dropCleanup()
    root.dataset.view = 'game'
    cleanup = renderReview(root, { analysis, game, evaluator: createPositionEvaluator({ getEngine, depth: DEPTH }), onBack: showList, onReanalyze: () => reanalyze(game) })
  }

  /** Force a fresh engine analysis (e.g. to refresh a result cached by an older classifier). */
  async function reanalyze(game) {
    const analysis = await analyzeWithOverlay(game)
    if (!analysis) return
    persist(game, analysis)
    showReview(game, analysis)
  }

  /** Open a game in the review screen, analyzing first if not yet done. */
  async function openGame(id) {
    let game
    try {
      game = await apiClient.getGameAnalysis(id)
    } catch (error) {
      showToast(error.message, 'error')
      return
    }

    let analysis = null
    if (game.status === 'done' && game.analysis_json) {
      try {
        const saved = updateSavedAnalysis(JSON.parse(game.analysis_json))
        analysis = saved.analysis
        if (saved.repaired) persist(game, analysis)
      } catch { /* fall through to re-analyze */ }
    }
    if (!analysis) {
      analysis = await analyzeWithOverlay(game)
      if (!analysis) return
      persist(game, analysis)
    }

    showReview(game, analysis)
  }

  /** @returns {Promise<object|null>} null when it failed; the page then shows why */
  async function analyzeWithOverlay(game) {
    dropCleanup()
    const title = pageHead(gameTitle(game), 'Game analysis', button('All games', { icon: 'left', attrs: { 'data-action': 'back' } }))
    const signal = { aborted: false }
    const show = (html) => {
      root.innerHTML = title + html
      root.querySelector('[data-action="back"]').addEventListener('click', () => { signal.aborted = true; showList() })
    }
    cleanup = () => { signal.aborted = true }
    show(`<div class="ct-card ct-analyzing"><div class="ct-h2" aria-live="polite">Analyzing the game…</div><div data-progress>${progressBar(0, 'Analysis')}</div></div>`)
    const progress = root.querySelector('[data-progress]')
    try {
      const engine = await getEngine()
      const analysis = await analyzeGame(game.pgn, engine, {
        depth: DEPTH,
        signal,
        onProgress: (d, t) => { progress.innerHTML = progressBar(Math.round((d / t) * 100), 'Analysis') }
      })
      return signal.aborted ? null : analysis
    } catch (error) {
      if (!signal.aborted) show(errorState(`The analysis failed: ${error.message}`))
      return null
    }
  }

  showList()
  return () => { left = true; dropCleanup() }
}
