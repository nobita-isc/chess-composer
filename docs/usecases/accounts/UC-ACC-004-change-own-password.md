# UC-ACC-004: Change Own Password

**Module:** accounts | **Actor:** Admin, Student | **Priority:** P1
**Last Updated:** 2026-12-29

## Description
A user replaces their password with a new one.

## Preconditions
- User is signed in and knows the current password

## Main Flow
1. User opens "My profile"
2. User enters the current password and the new one twice
3. System PUTs `/api/auth/password`
4. System returns new tokens; this session goes on

## Alternate Flows
- 2a. The two new passwords differ → message, nothing is sent
- 3a. Current password wrong → 400; it counts as a failed sign-in
- 3b. New password too weak → 400 with the missing rules
- 3c. Too many failures → 429

## Postconditions
- Only the new password works
- Other sessions end within 15 minutes

## Business Rules
[SRS, section 6](../../requirements/srs.md#6-business-rules--validations): BR-001, BR-002, BR-003

## Related
- API: `PUT /api/auth/password`
- UI: `profile-page.js`
