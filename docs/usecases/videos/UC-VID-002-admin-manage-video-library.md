# UC-VID-002: Admin Manages Video Library

**Module:** videos | **Actor:** Admin | **Priority:** P1
**Last Updated:** 2026-12-29

## Description
Admin finds, renames, deletes and uses videos.

## Preconditions
- Admin is signed in

## Main Flow
1. Admin searches by title or filters by folder
2. System GETs `/api/videos`
3. Admin renames a video (`PUT /api/videos/:id`), copies its link, or picks it for a lesson item

## Alternate Flows
- 1a. Nothing found → empty state
- 3a. Admin deletes a video → the app asks, then `DELETE /api/videos/:id`; lessons that use it no longer play it

## Postconditions
- List is up to date
- A deleted file stays in the backup for 30 days

## Business Rules
[SRS, section 6](../../requirements/srs.md#6-business-rules--validations): BR-022

## Related
- API: `/api/videos`, `/api/videos/folders`, `/api/videos/:id`
- UI: `video-manager-page.js`, `video-picker-dialog.js`
