# UC-ACC-006: Admin Edits Account

**Module:** accounts | **Actor:** Admin | **Priority:** P1
**Last Updated:** 2026-12-29

## Description
Admin changes username, role, linked student or password of an account.

## Preconditions
- Admin is signed in
- The account exists

## Main Flow
1. Admin clicks "Edit" in the list
2. Admin changes the fields; an empty password keeps the current one
3. System PUTs `/api/users/:id`
4. The list shows the new data

## Alternate Flows
- 2a. Own account → no password field, but a link to "My profile"; the API answers 400
- 3a. The chosen student has another account → 400 "This student already has an account"
- 3b. Not an admin → 403

## Postconditions
- Account updated
- With a new password the person has to sign in again on every device

## Business Rules
[SRS, section 6](../../requirements/srs.md#6-business-rules--validations): BR-001, BR-002, BR-004, BR-005, BR-006

## Related
- API: `PUT /api/users/:id`
- UI: `UserManagementPanel.js`
