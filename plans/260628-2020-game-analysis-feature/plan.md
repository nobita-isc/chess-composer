# Game Analysis Feature — Implementation Plan

**Created:** 2026-06-28 | **Branch:** feature/chess-lessons-platform | **Mode:** auto (hard)

## Context

Chess Composer is a teaching platform (vanilla-JS client + Hono/SQLite server). Teachers/students
need a **game analysis** feature: upload one or many PGN games, run an engine, and review them
chess.com-style — move-by-move classifications (Brilliant/Great/Best/Excellent/Good/Book/Inaccuracy/
Mistake/Miss/Blunder), an eval graph, best-move arrows, accuracy %, and jump-to **key moments**.

The repo already contains two **dead, unused** engine wrappers: `core/ChessEngine.js` (CDN blob
Worker, full UCI protocol — *works*) and `core/ChessEngineV2.js` (broken `import('stockfish')` — no
dep installed). We revive the proven blob-Worker pattern but bundle Stockfish WASM **locally**.

## Decisions (confirmed with user)

- **Engine runs client-side** via bundled Stockfish WASM (lite, single-threaded → no COOP/COEP
  headers). Mirrors how Lichess itself analyzes. Server is dumb storage; no job queue (KISS/YAGNI).
- **Access:** admin **and** students (route added to both role sets, owner-scoped data).
- **Classification:** full chess.com set incl. Brilliant / Great / Miss (heuristic-based).

## Architecture (data flow)

```
Upload/paste PGN ─► server stores record (parses headers) ─► client loads game
   ─► Stockfish WASM Worker analyzes each position (progress bar, cancelable)
   ─► classifier computes win% loss → category + accuracy% + key moments
   ─► client POSTs analysis JSON back ─► server caches it (no re-analysis on reopen)
   ─► review UI: board + arrows, move list, eval graph, summary, key-moment jumps
```

Classification math (Lichess, documented): `Win% = 50 + 50·(2/(1+exp(-0.00368208·cp)) − 1)`;
`Accuracy% = 103.1668·exp(-0.04354·ΔWin%) − 3.1669`. Categories from per-move Win% loss bands.

## Phases

| # | Phase | Status | Depends |
|---|-------|--------|---------|
| 1 | [Engine integration (Stockfish WASM Worker)](phase-01-engine-integration.md) | ✅ Complete | — |
| 2 | [Analysis pipeline + classifier (pure logic)](phase-02-analysis-pipeline.md) | ✅ Complete | 1 |
| 3 | [Server: migration, repository, routes](phase-03-server-persistence.md) | ✅ Complete | — |
| 4 | [Client API + routing/nav scaffolding](phase-04-client-api-routing.md) | ✅ Complete | 3 |
| 5 | [Review UI (board, move list, eval graph, summary)](phase-05-review-ui.md) | ✅ Complete | 2,4 |
| 6 | [Upload + multi-game batch](phase-06-upload-batch.md) | ✅ Complete | 4,5 |
| 7 | [Tests + docs](phase-07-tests-docs.md) | ✅ Complete | 5,6 |

**Status: Implemented 2026-06-28.** All 7 phases complete. 658 unit tests pass (incl. new
analysis suites), client builds clean. Code review applied (1 critical eval-field bug fixed +
6 hardening fixes). Docs synced. Engine vendored at `packages/client/public/stockfish/stockfish.js`.

## Key dependencies / risks

- **WASM bundling with Vite + PWA**: serve engine from `client/public/engine/` (static URL, like the
  old CDN pattern) to avoid Vite worker/wasm bundling friction. Single-threaded build → no
  SharedArrayBuffer / cross-origin-isolation needed.
- **Batch performance**: deep analysis is CPU-heavy. Mitigate: configurable depth (default ~14–16),
  sequential queue, cancel button, analyze-on-open (not at upload), persist results.
- **Brilliant/Great/Miss heuristics** are inherently fuzzy — implement conservatively (favor false
  negatives), unit-test the classifier in isolation.

## Conventions

Files < 200 lines, kebab-case, new dirs `client/src/analysis/` and `server/src/analysis/`. Reuse
chess.js, `shared/chess-puzzle-utils.js`, Chessground config from `lessons/lesson-puzzle-player.js`,
ApiClient XHR-upload pattern, CSS tokens in `public/css/styles.css`.
