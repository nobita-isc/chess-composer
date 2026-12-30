# UC-STU-001: Admin Manages Student Records

**Module:** students | **Actor:** Admin | **Priority:** P0
**Last Updated:** 2026-12-29

## Description
Admin keeps the list of students, who can then get exercises and courses.

## Preconditions
- Admin is signed in

## Main Flow
1. Admin opens "Exercises", tab "Students"
2. Admin adds a student with name, email, level and notes
3. System POSTs `/api/students`
4. Admin edits (`PUT`) or deletes (`DELETE`) `/api/students/:id`; before deleting the app asks

## Alternate Flows
- 2a. Name missing → 400 "Name is required"
- 2b. Email has a wrong form → 400 "Invalid email format"
- 2c. Unknown level → 400
- 3a. Not an admin → 403

## Postconditions
- Record saved
- Deleting a student also deletes their account, assignments and progress

## Business Rules
[SRS, section 6](../../requirements/srs.md#6-business-rules--validations): BR-007

## Related
- API: `/api/students`, `/api/students/:id`
- UI: `students-tab.js`, `StudentDialog.js`
