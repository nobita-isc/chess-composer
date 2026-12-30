# UC-CRS-004: Student Studies a Course

**Module:** courses | **Actor:** Student | **Priority:** P0
**Last Updated:** 2026-12-29

## Description
A student works through the items of an assigned course.

## Preconditions
- Student is signed in and the account has a student record
- The course is assigned

## Main Flow
1. Student opens "My courses"; every card shows progress
2. Student opens a course; the player starts at the first unfinished item
3. Student watches the video, reads the PDF or solves the puzzles (UC-PPL-001)
4. Student clicks "Complete and continue"
5. System PUTs `/api/my/content/:id/complete`; the next item opens

## Alternate Flows
- 1a. Account without student record → "Your account is not linked to a student"
- 2a. Course not assigned → 403 "This course is not assigned to you"
- 3a. The link to a file has ended → 403 "This link has ended. Open the lesson again."
- 5a. Saving fails → "Your progress was not saved"; the player stays on the item
- Student clicks "Reset progress" → the item is open again, XP stays

## Postconditions
- The item is finished in `lesson_progress`; XP and streak are updated (UC-CRS-006)

## Business Rules
[SRS, section 6](../../requirements/srs.md#6-business-rules--validations): BR-019, BR-021

## Related
- API: `/api/my/courses`, `/api/my/courses/:id`, `/api/my/content/:id/complete`, `/api/my/content/:id/reset`
- UI: `student-courses-page.js`, `lesson-player.js`
