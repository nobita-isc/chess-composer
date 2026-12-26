/**
 * analysis-page.js
 * Game Analysis controller. Two states: library list ⇄ single-game review.
 * Owns a shared Stockfish engine (one instance, one analysis at a time) and the batch runner.
 * Used by both the admin route and the student dashboard tab.
 */

import { renderUploader } from './analysis-uploader.js'
import { renderGameList } from './analysis-list.js'
import { renderReview } from './analysis-review.js'
import { StockfishEngine } from './stockfish-engine.js'
import { analyzeGame } from './game-analyzer.js'
import { ANALYSIS_STYLES } from './analysis-styles.js'

const DEPTH = 14 // modern WASM engine handles this fast (~0.2s/move); deeper = more accurate

let sharedEngine = null
let enginePromise = null

/** Lazily create + init a single shared engine (browser-only). */
async function getEngine() {
  if (sharedEngine) return sharedEngine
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

function injectStyles() {
  if (document.getElementById('ga-styles')) return
  const s = document.createElement('style')
  s.id = 'ga-styles'
  s.textContent = ANALYSIS_STYLES
  document.head.appendChild(s)
}

/**
 * @param {HTMLElement} container
 * @param {object} apiClient
 * @returns {() => void} cleanup
 */
export function renderAnalysisPage(container, apiClient) {
  injectStyles()
  const root = document.createElement('div')
  root.className = 'ga-page'
  container.innerHTML = ''
  container.appendChild(root)
  let cleanup = null

  const dropCleanup = () => { if (cleanup) { try { cleanup() } catch { /* ignore */ } cleanup = null } }

  async function showList() {
    dropCleanup()
    root.innerHTML = `
      <div class="ga-toolbar">
        <h2 class="ga-h2">Game Analysis</h2>
        <div class="ga-toolbar-actions">
          <button class="ga-btn" id="ga-analyze-all">Analyze pending</button>
          <button class="ga-btn ga-primary" id="ga-add">+ Add games</button>
        </div>
      </div>
      <div class="ga-list-slot"><div class="ga-empty">Loading…</div></div>`

    let games = []
    try {
      games = (await apiClient.listGameAnalyses({ limit: 200 })) || []
    } catch (e) {
      root.querySelector('.ga-list-slot').innerHTML = `<div class="ga-empty">Failed to load: ${e.message}</div>`
      return
    }

    const list = renderGameList(games, {
      onOpen: openGame,
      onAnalyze: (id) => runAnalysis(id, list),
      onDelete: async (id) => {
        if (!window.confirm('Delete this game and its analysis?')) return
        await apiClient.deleteGameAnalysis(id)
        showList()
      }
    })
    const slot = root.querySelector('.ga-list-slot')
    slot.innerHTML = ''
    slot.appendChild(list.el)

    root.querySelector('#ga-add').onclick = () => {
      document.body.appendChild(renderUploader({ apiClient, onCreated: () => showList(), onClose: () => {} }))
    }
    root.querySelector('#ga-analyze-all').onclick = async () => {
      for (const g of games.filter((x) => x.status !== 'done')) {
        await runAnalysis(g.id, list)
      }
    }
  }

  /** Analyze one game and persist results, updating its row live. */
  async function runAnalysis(id, list) {
    try {
      list.updateRow(id, { statusText: 'Loading…' })
      const engine = await getEngine()
      const game = await apiClient.getGameAnalysis(id)
      const result = await analyzeGame(game.pgn, engine, {
        depth: DEPTH,
        onProgress: (d, t) => list.updateRow(id, { statusText: `Analyzing ${d}/${t}` })
      })
      await apiClient.saveGameAnalysis(id, {
        analysis: result,
        accuracyWhite: result.accuracyWhite,
        accuracyBlack: result.accuracyBlack,
        engine: result.engine,
        depth: result.depth
      })
      list.updateRow(id, {
        done: true,
        game: { ...game, accuracy_white: result.accuracyWhite, accuracy_black: result.accuracyBlack }
      })
    } catch (e) {
      list.updateRow(id, { statusText: `Error: ${e.message}` })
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
      .catch(() => {})
  }

  function showReview(game, analysis) {
    dropCleanup()
    cleanup = renderReview(root, { analysis, game, onBack: showList, onReanalyze: () => reanalyze(game) })
  }

  /** Force a fresh engine analysis (e.g. to refresh a result cached by an older classifier). */
  async function reanalyze(game) {
    const analysis = await analyzeWithOverlay(game)
    if (!analysis) { showList(); return }
    persist(game, analysis)
    showReview(game, analysis)
  }

  /** Open a game in the review screen, analyzing first if not yet done. */
  async function openGame(id) {
    let game
    try {
      game = await apiClient.getGameAnalysis(id)
    } catch (e) {
      window.alert(`Failed to load game: ${e.message}`)
      return
    }

    let analysis = null
    if (game.status === 'done' && game.analysis_json) {
      try { analysis = JSON.parse(game.analysis_json) } catch { /* fall through to re-analyze */ }
    }
    if (!analysis) {
      analysis = await analyzeWithOverlay(game)
      if (!analysis) return
      persist(game, analysis)
    }

    showReview(game, analysis)
  }

  async function analyzeWithOverlay(game) {
    root.innerHTML = `<div class="ga-analyzing"><div class="ga-spinner"></div><div class="ga-an-text">Analyzing… 0/0</div></div>`
    const txt = root.querySelector('.ga-an-text')
    try {
      const engine = await getEngine()
      return await analyzeGame(game.pgn, engine, {
        depth: DEPTH,
        onProgress: (d, t) => { txt.textContent = `Analyzing… ${d}/${t}` }
      })
    } catch (e) {
      txt.textContent = `Failed: ${e.message}`
      return null
    }
  }

  showList()
  return dropCleanup
}
