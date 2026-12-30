# UC-STU-003: Student Views Own Performance

**Module:** students | **Actor:** Student | **Priority:** P1
**Last Updated:** 2026-12-29

## Description
A student sees their results over time.

## Preconditions
- Student is signed in

## Main Flow
1. Student opens "Performance"
2. System GETs `/api/students/:id/exercises` and `/api/students/:id/theme-analytics`
3. App shows completed exercises, average score with the change since last month, strongest and weakest theme, and score by week
4. Student opens a graded exercise to review it

## Alternate Flows
- 2a. Nothing graded yet → "No graded exercises yet"
- 2b. The id of another student → 403
- 2c. Themes cannot be loaded → the rest is shown

## Postconditions
- Nothing is changed; only graded exercises count

## Business Rules
[SRS, section 6](../../requirements/srs.md#6-business-rules--validations): BR-009

## Related
- API: `GET /api/students/:id/exercises`, `GET /api/students/:id/theme-analytics`
- UI: `performance-page.js`, `performance-stats.js`
