# 進捗管理機能 (Progress Management Feature) — Plan

**Created:** 2026-07-03 | **Branch:** feature/chess-lessons-platform | **Status:** 📋 Planned

## Goal

Add progress management for the chess lessons platform. **Admin/teacher** gets a dashboard to view aggregate student progress across courses (completion rates, per-student rows, who's lagging). **Students** get a unified "My Progress" overview (cross-course summary, next lesson CTA, badges gallery).

## Scope (confirmed)

- **Users:** Both admin dashboard + student overview.
- **Data:** Lesson/course progress (`lesson_progress`, `course_assignments`) + gamification (`student_gamification`). **Excludes** weekly exercises & game analysis.
- **Data design:** Read-only aggregation/visualization of **existing** data. **No new tables/migrations.** All new endpoints are read-only SQL over existing schema.

## Key Insight

Raw data already exists. Student side already computes per-course `progress_pct` (`CourseRepository.getStudentCourseProgress`). The gap is **admin-side aggregation** (no endpoint aggregates across students) and a **student cross-course overview**. Both are pure read-side additions — generalize the existing per-content query with a `GROUP BY student`.

## Phases

| Phase | Title | Status | Key Deliverable |
|-------|-------|--------|-----------------|
| 01 | [Backend progress aggregation API](./phase-01-backend-progress-aggregation-api.md) | ⬜ | Read-only repo methods + routes + ApiClient section |
| 02 | [Admin progress dashboard UI](./phase-02-admin-progress-dashboard-ui.md) | ⬜ | Admin course-progress page (table, bars, sort/filter, CSV) |
| 03 | [Student progress overview UI](./phase-03-student-progress-overview-ui.md) | ⬜ | "My Progress" tab (summary, next lesson, badges) |
| 04 | [Tests & docs](./phase-04-tests-and-docs.md) | ⬜ | Repo/route tests + docs sync |

## Dependencies

- Phase 01 blocks 02 and 03 (both consume new API).
- Phase 04 depends on 01–03.
- No new npm deps. No DB migration. Follows existing repository + route + ApiClient-section + hash-route patterns.

## Non-Goals (YAGNI)

- Time-spent tracking (not stored). Predictive/at-risk analytics. WebSocket real-time. Custom badge management UI. Weekly-exercise & game-analysis progress (separate systems).
