# UC-ACC-003: Edit Own Photo and Name

**Module:** accounts | **Actor:** Admin, Student | **Priority:** P2
**Last Updated:** 2026-12-29

## Description
A user sets the photo and name shown for their account.

## Preconditions
- User is signed in

## Main Flow
1. User opens "My profile"
2. User chooses a JPEG, PNG or WebP file
3. App crops the middle to 256×256 pixels and PUTs `/api/profile/avatar`
4. User changes the display name and saves; App PUTs `/api/profile`
5. Photo and name appear in the menu

## Alternate Flows
- 2a. Another file type or a file that is not a photo → message, nothing is sent
- 4a. Name longer than 50 characters, or without visible characters → 400
- User removes the photo → `DELETE /api/profile/avatar`; the initials are shown
- User empties the name → the account goes by its username again

## Postconditions
- `users.avatar` and `users.display_name` updated
- The name on the student record stays as it is

## Business Rules
[SRS, section 6](../../requirements/srs.md#6-business-rules--validations): BR-026

## Related
- API: `GET` and `PUT /api/profile`, `PUT` and `DELETE /api/profile/avatar`
- UI: `profile-page.js`, `avatar-image.js`
