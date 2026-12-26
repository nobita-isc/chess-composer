# Phase 04 — Client API + Routing/Nav Scaffolding

**Priority:** High · **Status:** Pending · **Depends:** Phase 03

Wire the `/analysis` route into **both** admin and student navigation, and add API client methods.
Pure plumbing — no analysis logic yet.

## Key insights
- Routing pattern (from explore): `core/routeConfig.js` (`SIDEBAR_MAP`, `createAdminRoutes`,
  `createStudentRoutes`) + `src/index.js` (render fns, dynamic sidebar button into
  `#sidebar-dynamic-nav`, `navMap`). The Videos feature is the closest end-to-end example.
- `api/ApiClient.js` — singleton with `get/post/put/delete`, auth header injection, 401 auto-refresh,
  and an XHR upload-with-progress method (`uploadVideo`) to copy for PGN files.

## Steps
1. `core/routeConfig.js`:
   - Add `gameAnalysis: 'nav-game-analysis'` to `SIDEBAR_MAP`.
   - Add route `{ path:'/analysis', name:'gameAnalysis', render: renderAnalysis, guards:[authGuard] }`
     to **both** `createAdminRoutes` and `createStudentRoutes` (authGuard only — both roles allowed).
2. `src/index.js`:
   - Import + pass `renderAnalysis` to both route factories.
   - Create the sidebar button (`nav-game-analysis`, icon + label "Analysis") for both roles and append
     to `#sidebar-dynamic-nav`; add `navMap['nav-game-analysis'] = '/analysis'`.
3. `api/ApiClient.js` — add methods:
   - `createGameAnalyses(pgnText)` → POST `/game-analyses`.
   - `uploadPgnFiles(files, onProgress)` → POST `/game-analyses/upload` (XHR, copy `uploadVideo`).
   - `listGameAnalyses({limit,offset})` → GET `/game-analyses`.
   - `getGameAnalysis(id)` → GET `/game-analyses/:id`.
   - `saveGameAnalysis(id, payload)` → PUT `/game-analyses/:id/analysis`.
   - `deleteGameAnalysis(id)` → DELETE `/game-analyses/:id`.
4. Stub `analysis/analysis-page.js` exporting `renderAnalysis(container, apiClient)` rendering an
   empty shell ("Game Analysis") so routing is verifiable before UI build.

## Files
- **Modify:** `core/routeConfig.js`, `src/index.js`, `api/ApiClient.js`, `index.html` (icon asset only
  if needed)
- **Create:** `analysis/analysis-page.js` (stub)
- **Reference:** `lessons/video-manager-page.js`, video nav wiring in `src/index.js`

## Success criteria
- "Analysis" appears in sidebar for both admin and student; `/analysis` renders the stub for both;
  guarded by auth. ApiClient methods callable from console (list returns `[]`).
