# TC-PSL-010: Solve Full Puzzle → Backend Persists Score

**UC:** [UC-PSL-010](../../usecases/puzzle-solving/UC-PSL-010-solve-full-puzzle-persist-score.md)
**Module:** puzzle-solving | **Last Updated:** 2026-12-29

---

## TC-PSL-010-01: Solve without help — 1 point

- **Type:** Functional
- **Priority:** P0
- **Mode:** Automated
- **Automation:** `packages/server/tests/puzzle-scoring.test.js`, `packages/client/tests/solve-progress.test.js`
- **Precondition:** Exercise with 4 puzzles, assigned to the student, status `assigned`, `is_final = 0`, nothing done yet
- **Steps:**
  1. Solve puzzle 1 without help
  2. Look at the request to `PUT /api/student-exercises/:id/attempt`
- **Expected Result:**
  - Request: `{ puzzleResults: "1,,,", puzzleHints: ",,," }`, no score
  - Response 200; stored: `score = 1`, `puzzle_results = "1,,,"`, `puzzle_hints = "0,0,0,0"`
  - "Puzzle solved" is shown
- **Actual Result:** __ fill on execution __
- **Status:** Pending

---

## TC-PSL-010-02: Points of all outcomes add up

- **Type:** Functional
- **Priority:** P0
- **Mode:** Automated
- **Automation:** `packages/server/tests/puzzle-scoring.test.js`
- **Precondition:** Exercise with 4 puzzles, assigned to the student, status `assigned`, `is_final = 0`, nothing done yet
- **Steps:**
  1. Solve puzzle 1 without help
  2. Solve puzzle 2 after a hint
  3. Open the solution of puzzle 3
  4. Leave puzzle 4 open
- **Expected Result:**
  - Points: 1 + 0.75 + 0 + 0
  - Stored: `score = 1.75`, `puzzle_results = "1,1,0,"`, `puzzle_hints = "0,1,2,0"`
- **Actual Result:** __ fill on execution __
- **Status:** Pending

---

## TC-PSL-010-03: Session ends mid-solve — answer is not lost

- **Type:** Negative
- **Priority:** P1
- **Mode:** Manual
- **Precondition:** Exercise open; the session can no longer be renewed (for example, the password was changed on another device)
- **Steps:**
  1. Solve the puzzle
  2. Sign in again in the same browser
  3. Open the exercise
- **Expected Result:**
  - The save answers 401 and the sign-in page is shown
  - After signing in the puzzle is saved as solved
- **Actual Result:** __ fill on execution __
- **Status:** Pending

---

## TC-PSL-010-04: Answers wait while there is no connection

- **Type:** Functional
- **Priority:** P1
- **Mode:** Automated
- **Automation:** `packages/client/tests/open-student-exercise.test.js`
- **Precondition:** Exercise open; the connection is cut after opening it
- **Steps:**
  1. Solve a puzzle
  2. Close the exercise
  3. Restore the connection
  4. Open the exercise again
- **Expected Result:**
  - "Your progress is not saved yet. Keep going, we will try again." is shown while offline
  - The waiting answer is sent before the exercise opens; the puzzle is solved
- **Actual Result:** __ fill on execution __
- **Status:** Pending
