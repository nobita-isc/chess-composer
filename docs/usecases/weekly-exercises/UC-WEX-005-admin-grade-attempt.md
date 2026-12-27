# UC-WEX-005: Admin Grades Student Attempt

**Module:** weekly-exercises | **Actor:** Admin | **Priority:** P0

## Description
Admin sees what a student did, puzzle by puzzle, and makes the points the grade; or grades by hand.

## Preconditions
- Admin authenticated (`requireRole('admin')`)
- `student_exercise` record exists

## Main Flow
1. Admin opens "Grade" of an exercise, then "Results" of a student: result, help and points per puzzle, also while the student is still working
2. Admin clicks "Finalize score"; with open puzzles the app asks first, they count 0
3. System PUTs `/api/student-exercises/:id/finalize`
4. Server makes the points the score, status graded

Points per puzzle: solved 1 point, solved after a hint 0.75, solution opened, wrong or open 0.

## By Hand
- "Grade by hand": Correct or Wrong per puzzle, `PUT /:id/grade` with `{ score, puzzleResults }`. The server works out the score from the marks and the recorded help; a puzzle whose solution was opened stays 0
- "Quick grade": any score in steps of 0.25, with notes, `PUT /:id/grade` with `{ score, notes }`

## Alternate Flows
- Finalize on a graded exercise → 400
- 3a. `score` missing → 400 "Score is required"
- 3b. `score` < 0 → 400 "Score must be a non-negative number"
- 3c. `puzzleResults` invalid format → 400 "Invalid puzzleResults format"
- 3d. Assignment not found → 400 (service error)

## Postconditions
- `student_exercises.score` and `notes` updated

## Related
- API: `PUT /api/student-exercises/:id/finalize`, `PUT /api/student-exercises/:id/grade`
- TCs: TC-WEX-005-01..03
