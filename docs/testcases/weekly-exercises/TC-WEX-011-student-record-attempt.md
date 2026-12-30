# TC-WEX-011: Student Records Attempt

**UC:** [UC-WEX-011](../../usecases/weekly-exercises/UC-WEX-011-student-record-attempt.md)
**Module:** weekly-exercises | **Last Updated:** 2026-12-29

---

## TC-WEX-011-01: Record attempt — server works out the score

- **Type:** Functional
- **Priority:** Critical
- **Method:** API
- **Automation:** `packages/server/tests/puzzle-scoring.test.js`
- **Precondition:** Exercise with 4 puzzles, assigned to the student, status `assigned`, `is_final = 0`, nothing done yet; student JWT
- **Test Data:** `{ "score": 4, "puzzleResults": "1,0,1,", "puzzleHints": "0,0,1,0" }`
- **Steps:**
  1. `PUT /api/student-exercises/:id/attempt` with the test data
- **Expected Result:**
  - Status 200, `success: true`
  - Stored: `score = 1.75`; the sent score 4 is ignored
  - Stored: `puzzle_results = "1,,1,"`, `puzzle_hints = "0,0,1,0"`, `puzzle_wrongs = "0,1,0,0"`: a `0` without an opened solution is one wrong move, the puzzle stays open
- **Actual Result:** __ fill on execution __
- **Status:** Pending

---

## TC-WEX-011-02: Attempt — invalid puzzleResults format rejected

- **Type:** Negative
- **Priority:** High
- **Method:** API
- **Test Data:** `{ score: 2, puzzleResults: "1,X,0" }`
- **Steps:**
  1. `PUT /api/student-exercises/:id/attempt` with `puzzleResults: "1,X,0"`
- **Expected Result:**
  - Status 400, `{ error: "Invalid puzzleResults format" }`
- **Actual Result:** __ fill on execution __
- **Status:** Pending

---

## TC-WEX-011-03: Attempt with a score only — score stays

- **Type:** Boundary
- **Priority:** Medium
- **Method:** API
- **Precondition:** Assignment with one puzzle solved, `score = 1`; student JWT
- **Steps:**
  1. `PUT /api/student-exercises/:id/attempt` with `{ "score": 0 }`
- **Expected Result:**
  - Status 200; `score = 1`, results and help unchanged
- **Actual Result:** __ fill on execution __
- **Status:** Pending

---

## TC-WEX-011-04: Settled puzzles take no other answer

- **Type:** Functional
- **Priority:** Critical
- **Method:** API
- **Automation:** `packages/server/tests/puzzle-scoring.test.js`
- **Precondition:** 4 puzzles; stored `puzzle_results = "1,0,,"`, `puzzle_hints = "0,2,0,0"` (solution of puzzle 2 opened)
- **Test Data:** `{ "puzzleResults": "0,1,1,", "puzzleHints": "2,1,0,0" }`
- **Steps:**
  1. `PUT /api/student-exercises/:id/attempt` with the test data
- **Expected Result:**
  - Status 200; `puzzle_results = "1,0,1,"`, `puzzle_hints = "0,2,0,0"`, `score = 2`
  - Puzzles 1 and 2 keep result and help; only puzzle 3 is new
- **Actual Result:** __ fill on execution __
- **Status:** Pending

---

## TC-WEX-011-05: Attempt after grading or closing rejected

- **Type:** Negative
- **Priority:** Critical
- **Method:** API
- **Automation:** `packages/server/tests/puzzle-scoring.test.js`, `packages/server/tests/student-exercise-access-and-grades.test.js`
- **Precondition:** Student JWT; one assignment with `status = "graded"`, one with `is_final = 1`
- **Steps:**
  1. `PUT /api/student-exercises/:id/attempt` for each of them
- **Expected Result:**
  - Status 400, `{ error: "This exercise is already graded and can no longer be changed" }`
  - Score, results and help unchanged
- **Actual Result:** __ fill on execution __
- **Status:** Pending

---

## TC-WEX-011-06: Invalid puzzleHints rejected

- **Type:** Negative
- **Priority:** High
- **Method:** API
- **Automation:** `packages/server/tests/puzzle-scoring.test.js`
- **Precondition:** Student JWT; assignment open
- **Steps:**
  1. `PUT /api/student-exercises/:id/attempt` with `{ "puzzleResults": "1,,,", "puzzleHints": "3,,," }`
- **Expected Result:**
  - Status 400, `{ error: "Invalid puzzleHints format" }`
  - Nothing is saved
- **Actual Result:** __ fill on execution __
- **Status:** Pending

---

## TC-WEX-011-07: Two tabs save at the same moment

- **Type:** Boundary
- **Priority:** High
- **Method:** API
- **Automation:** `packages/server/tests/puzzle-scoring.test.js`
- **Precondition:** Exercise with 4 puzzles, assigned to the student, status `assigned`, `is_final = 0`, nothing done yet; student JWT
- **Steps:**
  1. Send at the same moment: `1,,,` without help; `,1,,` with help `,1`; `,,0,` without help
- **Expected Result:**
  - All answer 200
  - Stored: `puzzle_results = "1,1,0,"`, `score = 1.75`; no answer is lost
- **Actual Result:** __ fill on execution __
- **Status:** Pending
