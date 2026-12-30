# UC-WEX-006: Admin Marks Attempt as Final

**Module:** weekly-exercises | **Actor:** Admin | **Priority:** P1

## Description
Admin closes an exercise for one student; student then sees it as read-only.

## Preconditions
- Admin authenticated
- `student_exercise` record exists; it need not be graded, and can be finalized afterwards

## Main Flow
1. Admin clicks "Close for the student" for a student assignment
2. System PUTs `/api/student-exercises/:id/mark-final`
3. Service sets `is_final = true` on the record
4. Returns 200 with updated data

## Alternate Flows
- 2a. Assignment not found → 400 from service
- 2b. Non-admin → 403 (`requireRole('admin')` enforced)

## Postconditions
- `student_exercises.is_final = true`
- Student sees "Closed" and can open the exercise only for review

## Related
- API: `PUT /api/student-exercises/:id/mark-final`
- Middleware: `requireRole('admin')`
- TCs: TC-WEX-006-01..03
