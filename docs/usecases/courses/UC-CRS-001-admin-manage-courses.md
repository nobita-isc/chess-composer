# UC-CRS-001: Admin Manages Courses

**Module:** courses | **Actor:** Admin | **Priority:** P0
**Last Updated:** 2026-12-29

## Description
Admin creates, edits and deletes courses. Their lessons: UC-LSN-001 to UC-LSN-010.

## Preconditions
- Admin is signed in

## Main Flow
1. Admin opens "Courses" and adds a course
2. Admin enters title, description and skill level
3. System POSTs `/api/courses`
4. Admin edits (`PUT`) or deletes (`DELETE`) `/api/courses/:id`; before deleting the app asks

## Alternate Flows
- 2a. Title empty → "Enter a title"; the API answers 400 "Title is required"
- 3a. Not an admin → 403

## Postconditions
- Course saved
- Deleting a course also deletes its lessons, items, assignments and their progress

## Related
- API: `/api/courses`, `/api/courses/:id`
- UI: `CourseManagementPage.js`, `course-mgmt-dialogs.js`
