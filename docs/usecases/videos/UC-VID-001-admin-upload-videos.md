# UC-VID-001: Admin Uploads Videos

**Module:** videos | **Actor:** Admin | **Priority:** P1
**Last Updated:** 2026-12-29

## Description
Admin puts videos into the library for use in lessons.

## Preconditions
- Admin is signed in

## Main Flow
1. Admin opens "Video library" and clicks "Upload videos"
2. Admin picks one or more files and may name a folder
3. For each file System POSTs `/api/file-uploads` and gets an address valid for 1 hour
4. The browser sends the file there; the percentage is shown
5. System POSTs `/api/videos`; the video is in the list

## Alternate Flows
- 3a. Wrong type or more than 500 MB → the row says "Failed" with the reason; the other files go on
- 4a. The connection breaks → "Failed"; the unfinished upload is removed after 24 hours

## Postconditions
- The video is in `videos`; a backup copy is made daily

## Business Rules
[SRS, section 6](../../requirements/srs.md#6-business-rules--validations): BR-022

## Related
- API: `POST /api/file-uploads`, `POST /api/videos`
- UI: `video-upload-dialog.js`
