# UC-CRS-003: Admin Previews Course

**Module:** courses | **Actor:** Admin | **Priority:** P2
**Last Updated:** 2026-12-29

## Description
Admin sees a course as a student does.

## Preconditions
- Admin is signed in
- The course has at least one item

## Main Flow
1. Admin clicks "Preview"
2. System GETs `/api/courses/:id/preview`
3. The lesson player opens with "Preview: progress is not saved"
4. Admin goes through the items; a quiz does not block "Next"

## Alternate Flows
- 2a. The course has no items → "This course has no lessons yet"

## Postconditions
- No progress, XP or streak is written

## Related
- API: `GET /api/courses/:id/preview`
- UI: `lesson-player.js`
