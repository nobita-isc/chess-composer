# Phase 02 — Admin Progress Dashboard UI

**Context:** [plan.md](./plan.md) | Depends on: Phase 01 | Blocks: none

## Overview

- **Priority:** High
- **Status:** ⬜ Not started
- Admin-facing dashboard visualizing course completion + per-student progress from Phase 01 endpoints.

## Key Insights

- Admin currently has NO progress view: `CourseManagementPage` (3-pane) only assigns; `ExercisePanel` performance is weekly-exercise-only (out of scope). This is a **new page**, not a modification of those.
- Reuse existing UI idioms: `ep-table` styling, `btn-outline`/`btn-sm`, progress-bar CSS from `student-courses-page.js`, hash routing via `HashRouter`/`routeConfig.js`, `requireAdmin` guard.

## Requirements

**Functional**
- FR1: Overview landing — course cards/table from `GET /api/progress/overview`: title, enrolled, avg progress % (bar), completed count.
- FR2: Drill-down — select a course → `GET /api/courses/:id/progress` → per-student table: name, skill level, progress bar (completed/total), XP-in-course, last activity, ✓ complete badge.
- FR3: Sort (by progress %, name, last activity) + filter (skill level, "incomplete only") — client-side over fetched rows (no server change).
- FR4: CSV export of the current course table — client-side blob (columns: student, skill, completed, total, progress_pct, xp, last_activity). No backend.

**Non-functional**
- Files <200 LOC each → split page/table/export. Empty & loading states. No new deps.

## Architecture

```
routeConfig.js (#/progress, requireAdmin) ──► progress-dashboard-page.js
  ├─ progress-overview-cards.js   (FR1)
  ├─ progress-course-table.js     (FR2, FR3 sort/filter)
  └─ progress-csv-export.js       (FR4 helper)
        ▲ data via ApiClient.progress.*
```

- **New:** `packages/client/src/lessons/progress-dashboard-page.js` (coordinator).
- **New:** `packages/client/src/lessons/progress-overview-cards.js`.
- **New:** `packages/client/src/lessons/progress-course-table.js`.
- **New:** `packages/client/src/lessons/shared/progress-csv-export.js`.
- **Modify:** `routeConfig.js` (+ route), `index.js` (dispatch), admin nav/sidebar entry ("Progress"/"進捗").

## Related Code Files

**Create:** the 4 files above (<200 LOC each).
**Modify:** `packages/client/src/core/routeConfig.js`, `packages/client/src/index.js`, admin sidebar/nav source (same place video-library nav was added — locate via existing admin nav items).
**Reference (patterns, do not edit):** `student-courses-page.js` (progress-bar markup), `video-library-page.js` (admin page shell + nav registration), `ExercisePanel.js` (table styling).

## Implementation Steps

1. Add `#/progress` route with `requireAdmin` in `routeConfig.js`; dispatch to `progress-dashboard-page.js` in `index.js`.
2. Add "Progress" (進捗) admin nav/sidebar link next to existing admin entries.
3. Build `progress-dashboard-page.js`: fetch overview, render `progress-overview-cards.js`; on card click, fetch course detail → render `progress-course-table.js`; breadcrumb/back.
4. `progress-course-table.js`: sortable headers + skill/incomplete filters (in-memory), progress bars, empty/loading states.
5. `progress-csv-export.js`: build CSV string from current rows → `Blob` download.
6. Manual verify in browser against seeded data; confirm numbers match Phase 01 API.

## Todo List

- [ ] Route + dispatch + admin nav link
- [ ] `progress-dashboard-page.js` coordinator
- [ ] `progress-overview-cards.js` (FR1)
- [ ] `progress-course-table.js` (FR2/FR3)
- [ ] `progress-csv-export.js` (FR4)
- [ ] Browser smoke test (loading/empty/populated)

## Success Criteria

- Admin navigates to Progress, sees per-course completion + drills into per-student rows matching API.
- Sort/filter/CSV work client-side. All files <200 LOC. No console errors.

## Risk Assessment

- **Large cohorts** → many rows: keep client-side sort/filter simple; paginate only if needed (defer, YAGNI).
- **Nav placement**: mirror how video-library nav was registered to avoid guard/routing mismatch.

## Security Considerations

- Route `requireAdmin`; page unreachable/blank for students. Data only from admin endpoints.

## Next Steps

- Independent of Phase 03; can build in parallel once Phase 01 shapes are frozen.
