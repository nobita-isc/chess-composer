# Phase 03 — Student Progress Overview UI

**Context:** [plan.md](./plan.md) | Depends on: Phase 01 | Blocks: none

## Overview

- **Priority:** Medium
- **Status:** ⬜ Not started
- New "My Progress" (学習進捗) tab in `StudentDashboard` giving a unified cross-course overview + gamification + next-lesson CTA, powered by `GET /api/lessons/my/progress`.

## Key Insights

- Student already has a Courses tab (`student-courses-page.js`) with per-course bars and a top XP/streak bar. This phase adds a **consolidated overview** (one screen: all courses at a glance + badges gallery + "continue where you left off"), NOT a rewrite of the Courses tab.
- `StudentDashboard.js` (lines ~23-368) already registers tabs (Exercises/Courses/Performance/Analysis) — add one tab following that pattern.

## Requirements

**Functional**
- FR1: Summary cards — courses in progress, courses completed, total XP, current streak (from `my/progress` gamification + course summaries).
- FR2: Per-course progress list — title + progress bar + %; click → deep-link into existing lesson player / Courses tab course view (reuse existing navigation).
- FR3: "Continue learning" CTA — `next_content` (first incomplete item) → opens that lesson/content in the existing `lesson-player.js`.
- FR4: Badges gallery — render earned badges (`streak-7`, `streak-30`, `first-course`, `course-*`, `perfect-*`) with friendly labels/icons.

**Non-functional**
- <200 LOC per file; reuse existing progress-bar CSS & badge concepts. Loading/empty ("まだ受講中のコースがありません") states. No new deps.

## Architecture

```
StudentDashboard.js (new "My Progress" tab) ──► student-progress-overview-page.js
  ├─ progress-summary-cards.js   (FR1)
  ├─ progress-course-list.js     (FR2)  ── reuses existing course navigation
  ├─ progress-continue-cta.js    (FR3)  ── opens lesson-player.js
  └─ progress-badges-gallery.js  (FR4)
        ▲ data via ApiClient.progress.getMyProgress()
```

- **New:** `packages/client/src/lessons/student-progress-overview-page.js` (coordinator).
- **New:** `progress-summary-cards.js`, `progress-badges-gallery.js` (small render helpers) — colocate in `src/lessons/`.
- **Modify:** `StudentDashboard.js` (register tab + mount), reuse existing course-open + lesson-player launch helpers.
- Badge label map: small constant module `src/lessons/shared/badge-labels.js` (id → {label, icon}).

## Related Code Files

**Create:** `student-progress-overview-page.js`, `progress-summary-cards.js`, `progress-badges-gallery.js`, `shared/badge-labels.js`.
**Modify:** `packages/client/src/auth/StudentDashboard.js` (tab registration/mount).
**Reference (patterns):** `student-courses-page.js` (bars, XP/streak bar, course-open nav), `lesson-player.js` (startLessonId/content launch), `CourseRepository.checkAndAwardBadges` (badge id vocabulary).

## Implementation Steps

1. Add "My Progress" (学習進捗) tab in `StudentDashboard.js` mounting `student-progress-overview-page.js`.
2. Coordinator fetches `getMyProgress()`; render summary cards (FR1) + badges gallery (FR4).
3. Render per-course list (FR2) reusing existing course-open navigation to Courses tab / lesson player.
4. "Continue learning" (FR3): if `next_content`, button opens it via existing `lesson-player.js` launch path (`startLessonId`/content id).
5. `badge-labels.js`: map known badge ids → JP/EN label + emoji; unknown ids fall back to raw id.
6. Browser verify: fresh student (empty state), mid-progress student, fully-completed student.

## Todo List

- [ ] "My Progress" tab in `StudentDashboard.js`
- [ ] `student-progress-overview-page.js` coordinator
- [ ] `progress-summary-cards.js` (FR1)
- [ ] `progress-course-list` render + reuse nav (FR2)
- [ ] `progress-continue-cta` → lesson-player (FR3)
- [ ] `progress-badges-gallery.js` + `badge-labels.js` (FR4)
- [ ] Browser smoke test (empty/mid/complete)

## Success Criteria

- Student sees one overview: summary, all-course bars, working "continue" CTA, badges — numbers match `my/progress`.
- Reuses existing lesson-player navigation (no duplicate player). Files <200 LOC. No console errors.

## Risk Assessment

- **Duplicate navigation logic**: reuse existing course-open/lesson-launch helpers rather than re-implement (DRY).
- **Empty gamification row**: `getOrCreateGamification` ensures defaults; confirm zero-state renders.

## Security Considerations

- Tab shows only the logged-in student's own data (`my/progress`, id from JWT). Behind existing student route guard.

## Next Steps

- Independent of Phase 02. After both UIs land → Phase 04 tests & docs.
