/**
 * stockfish-engine.js
 * Event-driven UCI wrapper around Stockfish, running in a Web Worker.
 *
 * Loading strategy (KISS, offline-friendly):
 *   1. Try a same-origin vendored build at LOCAL_ENGINE_URL (run scripts/fetch-stockfish.mjs
 *      to populate packages/client/public/stockfish/).
 *   2. Fall back to a proven CDN single-file build (stockfish.js asm.js) via importScripts.
 *
 * Cross-origin Worker scripts are blocked by the same-origin policy, so the CDN build is
 * loaded inside a Blob worker that calls importScripts() — same trick the legacy ChessEngine used.
 *
 * Public API:
 *   await engine.init()
 *   await engine.analyze(fen, { depth, multipv })  -> { bestMove, evalCp, mate, pv, lines[], depth }
 *   engine.stop() / engine.quit() / engine.isReady
 */

// Local engine builds, strongest first. If a modern build is vendored into
// packages/client/public/stockfish/ (via scripts/fetch-stockfish.mjs), it is used automatically;
// otherwise we fall back to the bundled stockfish.js. A modern WASM build keeps its own .wasm
// beside it (same origin), which it fetches itself when run as a Worker.
const LOCAL_ENGINE_CANDIDATES = [
  '/stockfish/stockfish-17.1-lite-single.js',
  '/stockfish/stockfish-17-lite-single.js',
  '/stockfish/stockfish-16.1-lite-single.js',
  '/stockfish/stockfish.js'
]
const CDN_ENGINE_URL = 'https://cdnjs.cloudflare.com/ajax/libs/stockfish.js/10.0.2/stockfish.js'

const HANDSHAKE_TIMEOUT_MS = 20000 // asm.js compile of the ~1.5MB engine can be slow on first load
const ANALYZE_TIMEOUT_MS = 60000
const STOP_TIMEOUT_MS = 5000

/**
 * The stockfish.js build is "worker-style": the file self-registers a message handler and is run
 * directly as a Worker (it does NOT export a STOCKFISH() factory). We communicate with raw UCI
 * line strings. Same-origin URLs load directly; cross-origin (CDN) ones are fetched to a Blob first
 * because `new Worker(crossOriginUrl)` is blocked by the same-origin policy.
 */
async function makeWorker(engineUrl) {
  try {
    return new Worker(engineUrl)
  } catch {
    const res = await fetch(engineUrl)
    if (!res.ok) throw new Error(`fetch engine ${res.status}`)
    const text = await res.text()
    return new Worker(URL.createObjectURL(new Blob([text], { type: 'application/javascript' })))
  }
}

export class StockfishEngine {
  constructor() {
    this.worker = null
    this.isReady = false
    this._onLine = null // active analyze line handler
    this._timer = null
    this._turn = Promise.resolve() // ends when the engine is free for the next search
  }

  /** Initialize engine: pick the best vendored local build (HEAD-probed), else CDN fallback. */
  async init() {
    const local = await this._firstExistingLocal()
    const candidates = []
    if (local) candidates.push(local)
    // Offline-safe fallback to the lightweight bundled build if the modern WASM can't load.
    if (local !== '/stockfish/stockfish.js') candidates.push('/stockfish/stockfish.js')
    candidates.push(CDN_ENGINE_URL)

    let lastErr = null
    for (const url of candidates) {
      try {
        await this._start(url)
        this.isReady = true
        return
      } catch (err) {
        lastErr = err
        this._teardown()
      }
    }
    throw new Error(`Stockfish failed to load: ${lastErr ? lastErr.message : 'unknown'}`)
  }

  /** Return the first local engine file that actually exists (avoids slow Worker 404 timeouts). */
  async _firstExistingLocal() {
    // Prefer the build named by the vendor manifest (written by scripts/fetch-stockfish.mjs) —
    // version-proof so a newer Stockfish is picked up without code changes.
    try {
      const m = await fetch('/stockfish/engine.json')
      if (m.ok) {
        const { main } = await m.json()
        if (main) return `/stockfish/${main}`
      }
    } catch { /* no manifest — fall back to known names */ }

    for (const url of LOCAL_ENGINE_CANDIDATES) {
      try {
        const r = await fetch(url, { method: 'HEAD' })
        if (r.ok) return url
      } catch { /* not present — try next */ }
    }
    return null
  }

  /** Start a worker for one engine URL and complete the UCI handshake (uci → uciok → isready → readyok). */
  _start(engineUrl) {
    return new Promise((resolve, reject) => {
      let settled = false
      let to = null
      const done = (fn, arg) => {
        if (settled) return
        settled = true
        if (to) clearTimeout(to)
        fn(arg)
      }
      const succeed = () => done(resolve)
      const fail = (e) => done(reject, e instanceof Error ? e : new Error(String(e)))

      makeWorker(engineUrl)
        .then((worker) => {
          if (settled) { try { worker.terminate() } catch { /* ignore */ } return }
          this.worker = worker
          worker.onerror = (e) => (settled ? this._crash(e.message) : fail(e.message || 'worker error'))
          worker.onmessage = (e) => {
            const line = typeof e.data === 'string' ? e.data : e.data && e.data.data
            if (typeof line !== 'string') return
            if (line === 'uciok') this._send('isready')
            else if (line === 'readyok') succeed()
            else if (this._onLine) this._onLine(line)
          }
          to = setTimeout(() => fail(new Error('handshake timeout')), HANDSHAKE_TIMEOUT_MS)
          this._send('uci')
        })
        .catch(fail)
    })
  }

  _send(cmd) {
    if (this.worker) this.worker.postMessage(cmd)
  }

  /**
   * Analyze a FEN to fixed depth. Resolves once `bestmove` is emitted.
   * Searches run one after another, in the order they were asked for.
   * @returns {Promise<{bestMove:string, evalCp:number|null, mate:number|null, pv:string[], lines:Array, depth:number}>}
   */
  analyze(fen, options) {
    let free
    const result = this._turn.then(() => this._search(fen, options, (idle) => { free = idle }))
    this._turn = result.catch(() => free)
    return result
  }

  /** @param {(idle: Promise<void>) => void} onStuck - told when a stopped search has really ended */
  _search(fen, { depth = 15, multipv = 1 } = {}, onStuck) {
    if (!this.worker) return Promise.reject(new Error('engine not initialized'))
    return new Promise((resolve, reject) => {
      const byRank = {} // multipv index -> { cp, mate, pv }
      let lastDepth = 0

      const finish = (fn, arg) => {
        clearTimeout(this._timer)
        this._timer = null
        this._onLine = null
        this._abort = null
        fn(arg)
      }

      this._abort = (error) => finish(reject, error)
      this._onLine = (line) => {
        if (line.startsWith('info')) {
          const d = line.match(/ depth (\d+)/)
          if (d) lastDepth = parseInt(d[1], 10)
          const cp = line.match(/score cp (-?\d+)/)
          const mate = line.match(/score mate (-?\d+)/)
          if (!cp && !mate) return
          const rank = (line.match(/multipv (\d+)/) || [, '1'])[1]
          const pvm = line.match(/ pv (.+)$/)
          byRank[rank] = {
            cp: cp ? parseInt(cp[1], 10) : null,
            mate: mate ? parseInt(mate[1], 10) : null,
            pv: pvm ? pvm[1].trim().split(/\s+/) : []
          }
        } else if (line.startsWith('bestmove')) {
          const bm = (line.match(/bestmove (\S+)/) || [, null])[1]
          const lines = Object.keys(byRank)
            .sort((a, b) => Number(a) - Number(b))
            .map((k) => ({ rank: Number(k), ...byRank[k], bestMove: byRank[k].pv[0] || bm }))
          const top = lines[0] || { cp: null, mate: null, pv: bm ? [bm] : [], bestMove: bm }
          finish(resolve, {
            bestMove: bm,
            evalCp: top.cp,
            mate: top.mate,
            pv: top.pv,
            lines,
            depth: lastDepth
          })
        }
      }

      this._send('ucinewgame')
      this._send(`setoption name MultiPV value ${multipv}`)
      this._send(`position fen ${fen}`)
      this._send(`go depth ${depth}`)

      this._timer = setTimeout(() => {
        finish(reject, new Error('analyze timeout'))
        onStuck(this._stopSearch())
      }, ANALYZE_TIMEOUT_MS)
    })
  }

  stop() { this._send('stop') }

  /** The worker died: tell the running search now instead of after its time limit. */
  _crash(message) {
    const abort = this._abort
    this._teardown()
    abort?.(new Error(message || 'the engine stopped'))
  }

  /** The stopped search still sends its best move: the next search must not take it for its own answer. */
  _stopSearch() {
    return new Promise((resolve) => {
      const giveUp = setTimeout(() => { this._teardown(); resolve() }, STOP_TIMEOUT_MS)
      this._onLine = (line) => {
        if (!line.startsWith('bestmove')) return
        clearTimeout(giveUp)
        this._onLine = null
        resolve()
      }
      this.stop()
    })
  }

  quit() {
    this._send('quit')
    this._teardown()
  }

  _teardown() {
    clearTimeout(this._timer)
    this._timer = null
    this._onLine = null
    if (this.worker) {
      try { this.worker.terminate() } catch { /* ignore */ }
      this.worker = null
    }
    this.isReady = false
  }
}

export default StockfishEngine
