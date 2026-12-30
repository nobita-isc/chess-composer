# UC-ACC-002: Session Renewal and Log Out

**Module:** accounts | **Actor:** Admin, Student | **Priority:** P0
**Last Updated:** 2026-12-29

## Description
A signed-in user keeps working without a new sign-in until they log out or the session ends.

## Preconditions
- User is signed in

## Main Flow
1. The access token has expired
2. App POSTs `/api/auth/refresh` with the refresh token
3. System returns a new pair; the request goes on unnoticed
4. User clicks "Log out"
5. App forgets both tokens and shows the sign-in page

## Alternate Flows
- 2a. Refresh token expired, password changed or account deleted → 401; the app shows the sign-in page

## Postconditions
- After logging out no page of the app is reachable in this browser

## Business Rules
[SRS, section 6](../../requirements/srs.md#6-business-rules--validations): BR-001

## Related
- API: `POST /api/auth/refresh`, `GET /api/auth/me`
- UI: `AuthManager.js`, `ApiClient.js`
