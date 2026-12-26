# Phase 04 — Tests & Docs

**Context:** [plan.md](./plan.md) | Depends on: Phase 01–03

## Overview

- **Priority:** Medium
- **Status:** ⬜ Not started
- Verify aggregation correctness + sync docs. Test infra exists: Vitest (unit/integration), seed helpers (`seed-test-db.js`, `sign-test-token.js`, `seed-test-users.js`, `seed-lesson`), Playwright E2E.

## Requirements

**Functional (tests)**
- T1: Unit tests for `progress-analytics-repository.js` against seeded DB — verify per-student counts, `progress_pct`, `is_complete`, `next_content` ordering, zero-progress student = 0% (not missing).
- T2: Integration tests for `routes/progress.js` + `my/progress` — auth/role gates (admin-only 403 for student; `my/progress` returns only caller's data), response envelope `{ success, data }`, shapes.
- T3 (optional): Playwright smoke — admin opens Progress dashboard, drills into a course; student opens My Progress tab. Guard behind existing E2E seeding.

**Docs**
- D1: Update `docs/codebase-summary.md` — new repo/route/client modules, new API endpoints list.
- D2: Update `docs/system-architecture.md` — progress API section + data-flow (read-only aggregation).
- D3: Update `docs/project-changelog.md` + `docs/project-roadmap.md` — feature entry, status.
- D4: Update `README.md` API Overview table (+ `/api/progress/*`, `/api/lessons/my/progress`) and Features table row.

## Related Code Files

**Create**
- `packages/server/tests/progress-analytics-repository.test.js`
- `packages/server/tests/progress-routes.test.js`
- (optional) `e2e/progress-dashboard.spec.js`

**Modify (docs)**
- `docs/codebase-summary.md`, `docs/system-architecture.md`, `docs/project-changelog.md`, `docs/project-roadmap.md`, `README.md`

## Implementation Steps

1. Seed test DB with a course, lessons, content, 2–3 assigned students at varying completion (0%, partial, 100%).
2. Write T1 repo unit tests; assert exact aggregates.
3. Write T2 route/integration tests (admin token vs student token via `sign-test-token.js`).
4. Run `npm test` (server) — all green; fix real issues, no skipping.
5. (Optional) E2E smoke via Playwright.
6. Delegate `docs-manager` (or update directly) for D1–D4; verify links/dates.

## Todo List

- [ ] Seed fixtures (varying completion)
- [ ] T1 repo unit tests
- [ ] T2 route/auth integration tests
- [ ] (opt) T3 E2E smoke
- [ ] `npm test` all pass
- [ ] Docs D1–D4 + README synced

## Success Criteria

- All new tests pass; existing suite unaffected. Aggregates verified against hand counts.
- Docs reflect new endpoints/modules; README tables updated.

## Risk Assessment

- **Test DB isolation**: use existing WAL-safe clone (`seed-test-db.js`) to avoid touching dev DB.
- **Flaky date assertions** (`last_activity`/streak): assert presence/relative, not exact timestamps.

## Security Considerations

- Explicitly test that student token cannot reach admin `/api/progress/*` and that `my/progress` never leaks other students' data.

## Next Steps

- Feature complete → PR on `feature/chess-lessons-platform`; run lint + full test suite before push.
