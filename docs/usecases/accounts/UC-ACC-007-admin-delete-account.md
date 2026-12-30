# UC-ACC-007: Admin Deletes Account

**Module:** accounts | **Actor:** Admin | **Priority:** P1
**Last Updated:** 2026-12-29

## Description
Admin takes away the access of a person.

## Preconditions
- Admin is signed in
- The account exists

## Main Flow
1. Admin clicks "Delete" in the list
2. App asks for confirmation
3. System DELETEs `/api/users/:id`
4. The account is gone from the list

## Alternate Flows
- 1a. The account `admin` has no "Delete"; the API answers 400 "Cannot delete the default admin account"
- 2a. Cancel → nothing changes
- 3a. Not an admin → 403

## Postconditions
- The person can no longer sign in
- The student record with exercises and progress stays

## Business Rules
[SRS, section 6](../../requirements/srs.md#6-business-rules--validations): BR-001, BR-006

## Related
- API: `DELETE /api/users/:id`
- UI: `UserManagementPanel.js`
