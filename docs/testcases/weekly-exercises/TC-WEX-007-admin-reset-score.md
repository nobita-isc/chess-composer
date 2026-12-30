# TC-WEX-007: Admin Resets Student Score

**UC:** [UC-WEX-007](../../usecases/weekly-exercises/UC-WEX-007-admin-reset-score.md)
**Module:** weekly-exercises | **Last Updated:** 2026-12-29

---

## TC-WEX-007-01: Reset score — every puzzle counts again

- **Type:** Functional
- **Priority:** High
- **Method:** API
- **Automation:** `packages/server/tests/puzzle-scoring.test.js`, `packages/server/tests/student-exercise-access-and-grades.test.js`
- **Precondition:** Admin JWT; 4 puzzles, all solutions opened, `status = "graded"`, `is_final = 1`
- **Steps:**
  1. `PUT /api/student-exercises/:id/reset-score` with admin JWT
  2. As the student, `PUT /api/student-exercises/:id/attempt` with `{ "puzzleResults": "1,,,", "puzzleHints": "" }`
- **Expected Result:**
  - Status 200; `score = 0`, `status = "assigned"`, `is_final = 0`, `graded_at`, `puzzle_results` and `puzzle_hints` empty
  - The attempt answers 200; `score = 1`
- **Actual Result:** __ fill on execution __
- **Status:** Pending

---

## TC-WEX-007-02: Reset score — non-admin rejected

- **Type:** Security
- **Priority:** Critical
- **Method:** API
- **Precondition:** Student JWT; `student_exercise` with score set
- **Steps:**
  1. `PUT /api/student-exercises/:id/reset-score` with student JWT
- **Expected Result:**
  - Status 403 Forbidden
  - Score unchanged in DB
- **Actual Result:** __ fill on execution __
- **Status:** Pending
