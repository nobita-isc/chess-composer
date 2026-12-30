# UC-STU-002: Admin Views Student Performance

**Module:** students | **Actor:** Admin | **Priority:** P1
**Last Updated:** 2026-12-29

## Description
Admin sees how a student develops.

## Preconditions
- Admin is signed in
- The student exists

## Main Flow
1. Admin opens "Exercises", tab "Performance", or the performance of one student
2. System GETs `/api/students/:id/performance` and `/api/students/:id/theme-analytics`
3. App shows number of exercises, average score, average rating, history, and accuracy per theme

## Alternate Flows
- 2a. No graded exercise yet → empty state
- 2b. Unknown student → 404

## Postconditions
- Nothing is changed

## Business Rules
[SRS, section 6](../../requirements/srs.md#6-business-rules--validations): BR-009

## Related
- API: `GET /api/students/:id/performance`, `GET /api/students/:id/theme-analytics`
- UI: `performance-tab.js`, `student-performance-dialog.js`
