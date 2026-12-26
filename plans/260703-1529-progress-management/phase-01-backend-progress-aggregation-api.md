# Phase 01 — Backend Progress Aggregation API

**Context:** [plan.md](./plan.md) | Depends on: none | Blocks: 02, 03

## Overview

- **Priority:** High (foundation for all UI)
- **Status:** ⬜ Not started
- Add **read-only** aggregation endpoints over existing tables (`lesson_progress`, `course_assignments`, `student_gamification`, `students`, `lessons`, `lesson_content`). No migration.

## Key Insights

- `CourseRepository.getStudentCourseProgress(studentId, courseId)` (CourseRepository.js:228-238) already returns per-content rows with a `completed` flag. Generalize it: drop the single-student filter and `GROUP BY lp.student_id` to get per-student aggregates in ONE query.
- Course total items = `COUNT(lesson_content)` joined via `lessons` where `course_id = ?`.
- Enrolled students = `course_assignments` joined to `students`.
- CourseRepository.js is already ~316 LOC → put new aggregation in a **separate** repository module (KISS + <200 LOC rule), reusing the shared `database` wrapper.

## Requirements

**Functional**
- FR1 (admin): `GET /api/courses/:id/progress` → course meta + total_items + enrolled count + per-student rows: `{ student_id, name, skill_level, completed_items, total_items, progress_pct, xp_in_course, last_activity, is_complete }`.
- FR2 (admin): `GET /api/progress/overview` → all courses: `{ course_id, title, enrolled, avg_progress_pct, completed_count }` for the dashboard landing.
- FR3 (admin): `GET /api/students/:id/progress` → one student across all assigned courses + gamification block `{ total_xp, current_streak, longest_streak, badges[] }`.
- FR4 (student): `GET /api/lessons/my/progress` → unified overview for the logged-in student: per-course summary (reuse existing my/courses aggregation) + gamification + `next_content` (first incomplete item, in course/lesson order).

**Non-functional**
- Parameterized queries only (existing convention). Zod-validate params. Admin routes behind `requireAdmin`; student route behind auth + `student_id` resolution (mirror existing `my/*` routes).
- Each aggregate endpoint = single or few queries; target <100ms (SQLite indices already exist on FKs).

## Architecture

```
Client ApiClient.progress.*  ──►  routes/progress.js (admin)   ──►  progress-analytics-repository.js
                             └─►  routes/lesson-content.js (my/progress, student)  ──► same repo + courseRepository
```

- **New:** `packages/server/src/lessons/progress-analytics-repository.js` — read-only aggregation methods.
- **New:** `packages/server/src/routes/progress.js` — admin endpoints (FR1–FR3), registered in `src/index.js`.
- **Extend:** `packages/server/src/routes/lesson-content.js` — add FR4 `my/progress` (lives with existing `my/*` student routes).
- **Extend:** `packages/client/src/api/ApiClient.js` — new `progress` section.

## Related Code Files

**Create**
- `packages/server/src/lessons/progress-analytics-repository.js` (<200 LOC)
- `packages/server/src/routes/progress.js` (<150 LOC)

**Modify**
- `packages/server/src/index.js` — register `progress` route module.
- `packages/server/src/routes/lesson-content.js` — add `GET my/progress`.
- `packages/client/src/api/ApiClient.js` — add `progress.getCourseProgress(id)`, `progress.getOverview()`, `progress.getStudentProgress(id)`, `progress.getMyProgress()`.

## Implementation Steps

1. Create `progress-analytics-repository.js` with methods:
   - `getCourseTotalItems(courseId)` → int.
   - `getCourseProgressByStudent(courseId)` → per-student aggregate rows (LEFT JOIN `course_assignments`→`students`, correlated/`GROUP BY` count of completed `lesson_progress` over the course's content ids, `SUM(xp_earned)`, `MAX(completed_at)`). Compute `progress_pct`, `is_complete` in JS.
   - `getCoursesOverview()` → per-course enrolled + avg progress + completed_count (aggregate over all courses; acceptable N small).
   - `getStudentAllCoursesProgress(studentId)` → assigned courses with completed/total/pct (reuse per-content query per assigned course, or one grouped query by course_id).
   - `getNextIncompleteContent(studentId, courseId?)` → first `completed=0` item in course/lesson/order sequence.
2. Create `routes/progress.js`: wire FR1–FR3 with Zod param validation + `requireAdmin`; standard `{ success, data }` envelope; try/catch → `{ success:false, error }`.
3. Register in `src/index.js` alongside other route modules.
4. Add FR4 to `lesson-content.js` `my/*` group: resolve `student_id` from JWT (mirror existing `my/courses`), assemble `{ courses[], gamification, next_content }` using repo + `courseRepository.getOrCreateGamification`.
5. Add `progress` section to `ApiClient.js` (4 methods, follow existing section style + auto-refresh).
6. Run server (`npm run dev:server`) + smoke-test each endpoint with a seeded token (curl) — confirm shapes.

## Todo List

- [ ] `progress-analytics-repository.js` with 5 read-only methods
- [ ] `routes/progress.js` (FR1–FR3, requireAdmin, Zod)
- [ ] Register route in `src/index.js`
- [ ] `my/progress` (FR4) in `lesson-content.js`
- [ ] `progress` section in `ApiClient.js`
- [ ] Manual curl smoke test of 4 endpoints

## Success Criteria

- All 4 endpoints return correct aggregates against seeded test DB; numbers match manual counts.
- No writes issued; existing progress/gamification behavior unchanged.
- New files <200 LOC; queries parameterized.

## Risk Assessment

- **Aggregate correctness** (students with zero progress rows): use LEFT JOINs + `COALESCE(...,0)`; verify a never-started student shows 0%, not missing.
- **Student id resolution**: reuse exact pattern from existing `my/*` routes to avoid auth drift.

## Security Considerations

- Admin endpoints gated by `requireAdmin`. Student `my/progress` returns only the caller's own data (id from JWT, never from query param).
- Parameterized SQL; Zod on all path params.

## Next Steps

- Feeds Phase 02 (admin) and Phase 03 (student). Freeze response shapes before UI work.
