# Phase 03 — Server: migration, repository, routes

**Priority:** High · **Status:** Pending · **Depends:** none (parallel with 1–2)

Persist uploaded games + cached analysis. Server stays "dumb storage" + PGN header parsing — **no
engine on the server**. Mirror the Videos feature template exactly.

## Key insights
- Template trio: `routes/videos.js`, `lessons/VideoLibraryRepository.js`,
  `database/migrations/012_add_videos_table.js`. Routes registered in `server/src/index.js`
  (`app.route('/api/...')`); `authRequired()` is already global on `/api/*`.
- Current user available via auth middleware context (e.g. `c.get('user')`) — confirm key from
  `middleware/` and scope rows by `owner_user_id`. Allow admin + student (no `requireRole`).
- chess.js is a **server** dependency too → parse PGN headers server-side.

## Steps
1. Migration `database/migrations/013_add_game_analyses_table.js` (`migrate`/`rollback`):
   table `game_analyses`:
   `id TEXT PK, owner_user_id TEXT, title TEXT, white TEXT, black TEXT, result TEXT, eco TEXT,
    pgn TEXT NOT NULL, status TEXT DEFAULT 'pending', engine TEXT, depth INTEGER,
    accuracy_white REAL, accuracy_black REAL, analysis_json TEXT, created_at TEXT, updated_at TEXT`.
   Indexes on `owner_user_id`, `created_at`.
2. `server/src/analysis/game-analysis-repository.js` (class, follows VideoLibraryRepository):
   `create(data)`, `listByOwner({ownerId, isAdmin, limit, offset})`, `findById(id)`,
   `saveAnalysis(id, {analysisJson, accuracyWhite, accuracyBlack, status, engine, depth})`,
   `delete(id)`. Enforce ownership in queries.
3. `server/src/analysis/pgn-header-parser.js` (<120 lines): split a multi-game PGN into individual
   games (boundary = new `[Event ...]` block) and extract `{ white, black, result, eco, title }`
   via chess.js `loadPgn` + `header()`. Reused by routes.
4. Routes `server/src/routes/game-analyses.js` (Hono, no extra role gate):
   - `POST /` — body `{ pgn }` (single or multi-game text) → split → create N records → return list.
   - `POST /upload` — multipart `.pgn` file(s) (parseBody pattern from videos.js; validate ext/size,
     read text) → same split/create path.
   - `GET /` — list current user's games (admin → all). Returns summaries (no heavy `analysis_json`).
   - `GET /:id` — full record incl. `analysis_json` (ownership-checked).
   - `PUT /:id/analysis` — client posts computed results → `saveAnalysis`, set `status='done'`.
   - `DELETE /:id`.
5. Register in `server/src/index.js`: `app.route('/api/game-analyses', gameAnalysesRoute)`.

## Files
- **Create:** migration 013, `server/src/analysis/game-analysis-repository.js`,
  `server/src/analysis/pgn-header-parser.js`, `server/src/routes/game-analyses.js`
- **Modify:** `server/src/index.js`
- **Reference:** `routes/videos.js`, `lessons/VideoLibraryRepository.js`, `shared/MoveConverter.js`

## Success criteria
- Migration applies cleanly (runner auto-discovers). POST a 2-game PGN → 2 rows, headers parsed.
- GET `/` returns only caller's games; non-owner GET `/:id` → 403/404. PUT analysis persists JSON.

## Security
- Validate PGN size (cap, e.g. 1–2 MB/text, 5 MB file) and game count per upload. Sanitize filename.
- Strict ownership scoping; never leak other users' games. `analysis_json` stored as text (no eval).
