# TC-WEX-005: Admin Grades Student Attempt

**UC:** [UC-WEX-005](../../usecases/weekly-exercises/UC-WEX-005-admin-grade-attempt.md)
**Module:** weekly-exercises | **Last Updated:** 2026-12-29

---

## TC-WEX-005-01: Quick grade — typed score and notes

- **Type:** Functional
- **Priority:** Critical
- **Method:** API
- **Automation:** `packages/server/tests/puzzle-scoring.test.js`
- **Precondition:** Assignment of an exercise with 4 puzzles, not graded
- **Test Data:** `{ "score": 2.75, "notes": "Good work" }`
- **Steps:**
  1. `PUT /api/student-exercises/:id/grade` with the test data
- **Expected Result:**
  - Status 200, `success: true`
  - Stored: `score = 2.75`, `status = "graded"`, `notes = "Good work"`, `graded_at` set
- **Actual Result:** __ fill on execution __
- **Status:** Pending

---

## TC-WEX-005-02: Grade — missing score rejected

- **Type:** Negative
- **Priority:** High
- **Method:** API
- **Precondition:** `student_exercise` exists
- **Test Data:** `{ notes: "No score" }`
- **Steps:**
  1. `PUT /api/student-exercises/:id/grade` with `{ notes: "No score" }`
- **Expected Result:**
  - Status 400, `{ error: "Score is required" }`
- **Actual Result:** __ fill on execution __
- **Status:** Pending

---

## TC-WEX-005-03: Grade — negative score rejected

- **Type:** Boundary
- **Priority:** High
- **Method:** API
- **Test Data:** `{ score: -1 }`
- **Steps:**
  1. `PUT /api/student-exercises/:id/grade` with `{ score: -1 }`
- **Expected Result:**
  - Status 400, `{ error: "Score must be a non-negative number" }`
- **Actual Result:** __ fill on execution __
- **Status:** Pending

---

## TC-WEX-005-04: Score not in quarters rejected

- **Type:** Boundary
- **Priority:** High
- **Method:** API
- **Automation:** `packages/server/tests/puzzle-scoring.test.js`
- **Precondition:** Assignment of an exercise with 4 puzzles
- **Steps:**
  1. `PUT /api/student-exercises/:id/grade` with `{ "score": 2.3 }`
- **Expected Result:**
  - Status 400, `{ error: "Score must be in steps of 0.25" }`
  - Score unchanged
- **Actual Result:** __ fill on execution __
- **Status:** Pending

---

## TC-WEX-005-05: Score above the number of puzzles rejected

- **Type:** Boundary
- **Priority:** High
- **Method:** API
- **Precondition:** Assignment of an exercise with 4 puzzles
- **Steps:**
  1. `PUT /api/student-exercises/:id/grade` with `{ "score": 4.25 }`
  2. The same with `{ "score": 4 }`
- **Expected Result:**
  - First: status 400, `{ error: "Score must be between 0 and 4" }`, score unchanged
  - Second: status 200, `score = 4`
- **Actual Result:** __ fill on execution __
- **Status:** Pending

---

## TC-WEX-005-06: Finalize — points become the final score

- **Type:** Functional
- **Priority:** Critical
- **Method:** API and UI
- **Automation:** `packages/server/tests/puzzle-scoring.test.js`, `packages/client/tests/exercise-results-dialog.test.js`
- **Precondition:** 4 puzzles, all done: solved, solved with a hint, solution opened, wrong; not graded; notes "Good"
- **Steps:**
  1. Open "Grade", then "Results" of the student
  2. Click "Finalize score"
- **Expected Result:**
  - Before: "Points so far" 1.75 of 4
  - No question, as nothing is open
  - `PUT /api/student-exercises/:id/finalize` answers 200; stored: `score = 1.75`, `status = "graded"`, `graded_at` set, `notes = "Good"`
  - The student can no longer earn points: `/attempt` answers 400
- **Actual Result:** __ fill on execution __
- **Status:** Pending

---

## TC-WEX-005-07: Finalize with open puzzles — asks first

- **Type:** Functional
- **Priority:** Critical
- **Method:** UI
- **Automation:** `e2e/puzzle-scoring.spec.js`, `packages/client/tests/exercise-results-dialog.test.js`
- **Precondition:** 3 puzzles: one solved with a hint, one with opened solution, one open
- **Steps:**
  1. Open "Results" and click "Finalize score"
  2. Click "Cancel"
  3. Click "Finalize score" again and confirm
- **Expected Result:**
  - The question says "1 puzzle is still open and counts 0."
  - After cancel nothing is saved
  - After confirming: `score = 0.75`, "Score finalized" is shown; the student sees "0.75 of 3 points"
- **Actual Result:** __ fill on execution __
- **Status:** Pending

---

## TC-WEX-005-08: Finalize a graded exercise rejected

- **Type:** Negative
- **Priority:** High
- **Method:** API
- **Automation:** `packages/server/tests/puzzle-scoring.test.js`, `packages/client/tests/exercise-results-dialog.test.js`
- **Precondition:** Assignment with `status = "graded"`, `score = 4`
- **Steps:**
  1. Open "Results"
  2. `PUT /api/student-exercises/:id/finalize`
- **Expected Result:**
  - "Results" has no "Finalize score"
  - Status 400, `{ error: "This exercise is already graded" }`; `score` stays 4
- **Actual Result:** __ fill on execution __
- **Status:** Pending

---

## TC-WEX-005-09: Marks per puzzle — recorded help still counts

- **Type:** Functional
- **Priority:** High
- **Method:** API
- **Automation:** `packages/server/tests/puzzle-scoring.test.js`
- **Precondition:** 4 puzzles; stored `puzzle_results = ",1,,0"`, `puzzle_hints = "0,1,0,2"` (solution of puzzle 4 opened)
- **Steps:**
  1. `PUT /api/student-exercises/:id/grade` with `{ "score": 0, "puzzleResults": "1,,," }`
  2. The same with `{ "score": 0, "puzzleResults": "0,1,1,1" }`
- **Expected Result:**
  - First: `score = 1.75`, `puzzle_results = "1,1,,0"`; places without a mark keep the answer of the student
  - Second: `score = 1.75`; puzzle 4 is marked right but stays at 0 points, as its solution was opened
  - The sent `score` is not used
- **Actual Result:** __ fill on execution __
- **Status:** Pending
