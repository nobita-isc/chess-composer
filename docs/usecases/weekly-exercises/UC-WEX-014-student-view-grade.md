# UC-WEX-014: Student Views Grade and Final-Mark Status

**Module:** weekly-exercises | **Actor:** Student | **Priority:** P1

## Description
Student sees the final score, how each puzzle went, and the feedback of the teacher.

## Preconditions
- Student authenticated
- The exercise is assigned to the student

## Main Flow
1. Student opens "My exercises"
2. System GETs `/api/students/:id/exercises`
3. Each row has `status`, `score`, `puzzle_results`, `puzzle_hints`, `notes` and `is_final`
4. A graded exercise shows "Graded", the points, how each puzzle went (solved, with a hint, after how many wrong moves, solution opened, wrong, open), the feedback, and "Review"

## Alternate Flows
- 3a. Not graded and open → "Assigned" with the number of solved puzzles; no final score yet
- 3b. Answer PDF uploaded, not graded → "Submitted"
- 3c. Closed by the teacher or the week is over → "Closed" with the reason

## Postconditions
- Read-only view

## Related
- API: `GET /api/students/:id/exercises`, `GET /api/student-exercises/:id`
- TCs: TC-WEX-014-01..02
