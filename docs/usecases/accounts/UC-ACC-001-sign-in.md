# UC-ACC-001: Sign In

**Module:** accounts | **Actor:** Admin, Student | **Priority:** P0
**Last Updated:** 2026-12-29

## Description
A user signs in and reaches the start page of their role.

## Preconditions
- An account exists

## Main Flow
1. User opens the app and gets the sign-in page
2. User enters username and password
3. System POSTs `/api/auth/login`
4. System keeps the access and refresh token in the browser
5. Admin sees "Generate", student "My exercises"

## Alternate Flows
- 3a. Username or password missing → 400 "Username and password are required"
- 3b. Wrong username or password → 401 "Invalid username or password"; the message does not say which one
- 3c. Too many failures → 429 with `Retry-After`; the page says to wait

## Postconditions
- User is signed in in this browser

## Business Rules
[SRS, section 6](../../requirements/srs.md#6-business-rules--validations): BR-001, BR-003

## Related
- API: `POST /api/auth/login`
- UI: `LoginView.js`
