# UC-CRS-002: Admin Assigns and Unassigns Course

**Module:** courses | **Actor:** Admin | **Priority:** P0
**Last Updated:** 2026-12-29

## Description
Admin decides which students have a course.

## Preconditions
- Admin is signed in
- The course and at least one student exist

## Main Flow
1. Admin opens "Assign course"; students who have it are checked
2. Admin checks or unchecks students and saves
3. For new ones System POSTs `/api/courses/:id/assign`
4. For removed ones the app asks, then DELETEs `/api/courses/:id/assignments/:studentId`
5. App says "Assignments saved"

## Alternate Flows
- 1a. No students yet → empty state
- 2a. Nothing changed → "Save" is off
- 4a. Cancel → nothing is saved, neither new nor removed
- 3a. A part fails → message; the list shows what was saved

## Postconditions
- Checked students see the course under "My courses"
- Unchecked students cannot open it; their progress is kept and comes back with a new assignment

## Business Rules
[SRS, section 6](../../requirements/srs.md#6-business-rules--validations): BR-021

## Related
- API: `POST /api/courses/:id/assign`, `GET /api/courses/:id/assignments`, `DELETE /api/courses/:id/assignments/:studentId`
- UI: `course-mgmt-dialogs.js`
