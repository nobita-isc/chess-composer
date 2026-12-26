# Code Review — Game Analysis Feature

Date: 2026-06-28 · Reviewer: code-reviewer · Branch: feature/chess-lessons-platform
Scope: new/changed files only. 654 unit tests pass; client builds. All analysis files < 200 LOC.

## Verdict
One **Critical correctness bug** makes the analysis output meaningless in production despite green tests (no integration test exercises the real engine output shape). Ownership scoping and XSS escaping of text fields are solid. Several resource/lifecycle and DoS gaps remain.

---

## CRITICAL

### C1 — Engine/analyzer eval-field mismatch → every non-mate position scores 50% win
`stockfish-engine.js` `analyze()` resolves a result whose centipawn field is **`evalCp`** (engine.js:144-151), but `game-analyzer.js` feeds that whole object to `lineToCp()`, which reads **`.cp`** (`eval-math.js:30`).

- `game-analyzer.js:48` `cpToWinPercent(lineToCp(evals[0]))`
- `game-analyzer.js:94` `winBefore = cpToWinPercent(lineToCp(beforeEval))`
- `game-analyzer.js:95,113-114` same for `afterEval` / `winWhiteAfter`

`beforeEval.cp` is `undefined` → `lineToCp` returns `line.cp || 0 = 0` for any non-mate eval → `winBefore = winAfter = cpToWinPercent(0) = 50`. Result: `loss = 0` for every move → everything classified `best/excellent/book`, both accuracies ≈100%, **zero blunders/mistakes ever**, flat eval graph. Only mate scores differ (the `mate` field IS present, so the mate branch works).

Tell-tale inconsistency confirming the bug: `secondBestWin` already (correctly) reads from `beforeEval.lines[1]` (`game-analyzer.js:98-99`), which DOES carry `.cp`. The dev mixed two conventions.

Not caught because there is **no `game-analyzer` test** — only `eval-math`/`classifier`/`sacrifice` are tested, and those pass `{cp,mate}` directly.

**Fix (pick one, prefer consistency with secondBestWin):**
- Analyzer: pass the line object — `lineToCp(beforeEval.lines && beforeEval.lines[0])` (and `evals[0].lines[0]`, `afterEval.lines[0]`), OR
- Engine: also expose `cp: top.cp` alongside `evalCp`.
- Then add a minimal `analyzeGame` test with a stub engine returning the **real** shape (`{evalCp, mate, lines:[{cp,mate,bestMove,pv}]}`) to lock the contract.

---

## HIGH

### H1 — "One analysis at a time" is not actually enforced (shared-engine race)
`StockfishEngine` keeps a single `_onLine` handler and a single `_timer` instance field (`stockfish-engine.js:111-165`). Concurrent `analyze()` calls clobber each other's handler/timer → interleaved UCI parsing, wrong results, leaked/duplicate timers, spurious rejections.

`analysis-page.js` serializes the **"Analyze pending"** loop (`:93-97`), but the UI permits overlapping triggers:
- Click a row's **Analyze** (`runAnalysis`) while the batch loop is mid-run.
- **Open a game** (`analyzeWithOverlay`, `:158-171`) while a batch/row analysis runs.

There is no busy flag/mutex on the shared engine. Recommend a queue or `busy` guard in `StockfishEngine.analyze` (reject/await if in-flight), and/or disable Analyze/Open controls while a run is active.

### H2 — Engine init failure is permanently cached for the session
`getEngine()` (`analysis-page.js:21-32`) caches `enginePromise` but never resets it on failure. If `e.init()` rejects (both local + CDN fail), `enginePromise` stays a rejected promise; every later `getEngine()` returns the same rejection — engine never retries until full page reload. Fix: in the async IIFE `catch`, set `enginePromise = null` (and `sharedEngine = null`) before rethrowing.

---

## MEDIUM

### M1 — Stored XSS via untrusted `analysis_json` numeric fields (admin-targeted)
`analysis_json` is computed client-side, trusted on `PUT /:id/analysis`, stored verbatim, then re-rendered. Text fields are escaped (good), but **identifier/numeric fields are injected raw into HTML attributes**:
- `analysis-movelist.js:12` `data-ply="${m.ply}"`
- `analysis-summary.js:47` `data-ply="${k.ply}"`

A user can `PUT` crafted JSON with e.g. `ply: '"><img src=x onerror=...>'`; it executes when they — or an **admin** viewing that user's game (admin bypass on `loadOwned`) — open the review. Self/admin stored XSS = privilege-escalation vector. Fix: coerce `Number(m.ply)|0` (and `k.ply`) on render. Also consider light server-side schema/shape validation of `analysis` on PUT rather than storing arbitrary JSON.

### M2 — No size cap on `PUT /:id/analysis` body
POST PGN is capped at 2MB (`game-analyses.js:34`), but the analysis PUT (`:99-118`) stores `analysis_json` of any size. Storage-abuse / DoS. Add a byte cap on the serialized `analysisJson`.

### M3 — PGN parse DoS: all games parsed before the cap is applied
`createFromText` → `parsePgnText(text).slice(0, MAX_GAMES)` (`game-analyses.js:37`). `MAX_GAMES=100` is applied **after** `chess.js` validates every game in the blob. A 2MB blob of thousands of tiny games forces full parse/validation of all of them, then discards. Cap the split list first (e.g. `splitGames(text).slice(0, MAX_GAMES).map(parseGame)`), so chess.js runs at most `MAX_GAMES` times.

### M4 — Review keydown listener can leak on dashboard tab switch
`renderReview` registers a `document` `keydown` listener cleaned up only via the returned `cleanup`/`dropCleanup` (`analysis-review.js:101-106`). In `StudentDashboard`, `renderAnalysisPage(contentEl, apiClient)` is called but its returned cleanup is **not captured** (`StudentDashboard.js` analysis branch). Switching tabs replaces `contentEl.innerHTML` without invoking cleanup → orphaned keydown handler from an open review. Capture and call the cleanup on tab change.

---

## LOW

- **L1** `loadOwned` uses `c.set('_err', c.json(...))` then `return c.get('_err')` (`game-analyses.js:22-27,95,102,123`). Returning a stored Hono `Response` is valid and works, but unusual; throwing `HTTPException` or returning the `c.json(...)` directly from each handler is clearer.
- **L2** `analyze()` sends `ucinewgame`+`setoption MultiPV`+`position`+`go` without awaiting `readyok` (`stockfish-engine.js:155-158`). Tolerated by stockfish.js but technically racy on slow inits.
- **L3** Runtime CDN fallback to `cdnjs … stockfish.js/10.0.2` loaded via `importScripts` in a blob worker, no SRI (`stockfish-engine.js:20`, `fetch-stockfish.mjs:23`). Supply-chain exposure if CDN compromised. Vendored-first mitigates; consider pinning + documenting.
- **L4** `splitGames` may mis-split if a line inside a `{ }` comment starts with `[Event` (`pgn-header-parser.js:24`). Rare; chess.js would still validate each part. Minor.
- **L5** `eval-graph` degenerates (NaN points) when `winWhiteAfter` is NaN — only reachable via C1 or malformed `analysis_json`; resolves once C1 fixed but a guard (`Number.isFinite`) would harden it.

---

## Positives
- Owner scoping correct: `listByOwner` parameterized, `loadOwned` enforces `owner_user_id` with explicit admin bypass; all `/api/*` behind `authRequired()`. No IDOR found.
- `escapeHtml` applied consistently to all user-text (player names, SAN, result, key-moment reasons, file chips).
- `SUMMARY_COLS` omits heavy `pgn`/`analysis_json` from list views.
- Parameterized SQL throughout; migration uses `IF NOT EXISTS` + owner index.
- Sound N+1 single-search-per-position optimization in `analyzeGame`.
- Engine has handshake + analyze timeouts and `_teardown`; upload route handles `parseBody({all:true})` multi-file correctly with a path-traversal-safe static server elsewhere.
- All new files < 200 LOC; clean module boundaries; `eval-math`/`classifier` pure and unit-tested.

---

## Metrics
- New analysis client files: 14 (all < 200 LOC; largest 186).
- Test coverage: `eval-math`, `move-classifier`, `sacrifice-detector` (client); `pgn-header-parser`, `game-analysis-repository` (server). **Gap: no `game-analyzer`, no `game-analyses` route, no `stockfish-engine` tests** — exactly where C1/H1 hide.
- Linting/build: client builds; 654 tests pass (but green ≠ correct here — see C1).

## Recommended actions (priority order)
1. **C1** — fix eval-field mismatch + add a `game-analyzer` test using the real engine result shape.
2. **H1** — add a busy/queue guard so only one `analyze()` runs on the shared engine; disable controls during runs.
3. **H2** — reset `enginePromise` on init failure.
4. **M1** — coerce `ply` to Number on render; consider server-side validation of `analysis` payload.
5. **M2/M3** — cap analysis PUT body size; slice game count before chess.js parse.
6. **M4** — capture/invoke `renderAnalysisPage` cleanup on dashboard tab switch.

## Unresolved questions
1. Is concurrent analysis ever intended (e.g., future parallelism), or is strict serialization the contract? Affects whether H1 fix is a guard vs. a real queue.
2. Should `analysis_json` be validated/normalized server-side, or is "owner-only + admin" trust boundary considered acceptable (M1 severity depends on this)?
3. Intended default engine depth: `analysis-page.js` uses 12, `game-analyzer` default 14, `stockfish-engine.analyze` default 15 — confirm the canonical value.
4. Is the runtime CDN fallback acceptable for production, or must the vendored build be mandatory (offline/privacy/supply-chain)?
