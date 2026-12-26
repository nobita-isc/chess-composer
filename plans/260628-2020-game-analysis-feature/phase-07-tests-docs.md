# Phase 07 — Tests + Docs

**Priority:** Medium · **Status:** Pending · **Depends:** Phases 05, 06

## Tests (Vitest; jsdom workspace already configured)
1. **eval-math** (`eval-math.test.js`): `cpToWinPercent` (0→50%, large +→~100%, symmetry),
   `accuracyFromWinDelta` (0→100, monotonic decreasing, clamped ≥0).
2. **move-classifier** (`move-classifier.test.js`): one crafted case per category —
   best/excellent/good/inaccuracy/mistake/blunder via win deltas; brilliant (sacrifice flag),
   great (only-move swing), miss (untaken win), book (early near-best). Pure, no engine.
3. **sacrifice-detector** (`sacrifice-detector.test.js`): known sac position → true; quiet move → false.
4. **pgn-header-parser** (server, `pgn-header-parser.test.js`): multi-game split count + header
   extraction; malformed PGN handled gracefully.
5. **game-analysis-repository** (server): create/list-owner-scoping/saveAnalysis/delete with a temp
   SQLite DB (follow existing repo test setup).
6. **routes** (optional): ownership 403, batch create count.
- Engine wrapper: a light smoke test (mock Worker postMessage/onmessage) — avoid bundling WASM in CI.

## Manual / E2E verification
- `npm run dev`; login both as admin and student → "Analysis" in sidebar for both.
- Upload a 2–3 game `.pgn` (and a paste) → rows appear; "Analyze all" → progress → done + accuracy.
- Open a game → board + classified move list + eval graph + summary; step with ◀▶; best-move arrow;
  click a key moment → jumps; flip board; reload → cached analysis loads instantly (no re-run).
- Verify a known blunder is flagged and a known sacrifice shows brilliant (spot-check vs Lichess).

## Docs (`docs/`)
- `system-architecture.md`: add Game Analysis (client-side WASM engine, data flow, `game_analyses`
  schema, new `/api/game-analyses` endpoints).
- `project-changelog.md`: feature entry. `README.md` features table + API overview row.
- `codebase-summary.md`: new `client/src/analysis/` + `server/src/analysis/` dirs.
- `project-roadmap.md`: mark feature delivered.

## Success criteria
- `npm run test` green (new unit suites pass, no regressions). Manual checklist passes for both roles.
- Docs updated and cross-referenced.

## Commands
```
npm run test            # unit (vitest)
npm run dev             # manual verify (client 3000 / server 3001)
npm run build           # client build incl. engine assets; verify PWA precache OK
```
