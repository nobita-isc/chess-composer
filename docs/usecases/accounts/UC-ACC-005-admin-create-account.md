# UC-ACC-005: Admin Creates Account

**Module:** accounts | **Actor:** Admin | **Priority:** P0
**Last Updated:** 2026-12-29

## Description
Admin gives a teacher or a student access.

## Preconditions
- Admin is signed in

## Main Flow
1. Admin opens "Users" and clicks "Create user"
2. Admin enters username, password and role
3. For a student, admin picks the student record, or adds one with "New student"
4. System POSTs `/api/users`
5. The account appears in the list

## Alternate Flows
- 4a. Username has a wrong form or is taken → 400
- 4b. Password too weak → 400
- 4c. Student account without a student record → 400 "Student accounts must be linked to a student record"
- 4d. The student has an account already → 400 with its username
- 4e. Not an admin → 403

## Postconditions
- The person can sign in

## Business Rules
[SRS, section 6](../../requirements/srs.md#6-business-rules--validations): BR-002, BR-004, BR-005

## Related
- API: `POST /api/users`, `POST /api/students`
- UI: `UserManagementPanel.js`
