# TC-PSL-009: Multi-Puzzle Exercise Navigation

**UC:** [UC-PSL-009](../../usecases/puzzle-solving/UC-PSL-009-multi-puzzle-exercise-navigation.md)
**Module:** puzzle-solving | **Last Updated:** 2026-12-29

---

## TC-PSL-009-01: Next puzzle loads after completing current

- **Type:** Functional
- **Priority:** P1
- **Mode:** Automated
- **Automation:** `e2e/puzzle-solving.spec.js` §9
- **Precondition:**
  - Exercise with 3 puzzles; student on puzzle 1
- **Steps:**
  1. Complete puzzle 1 correctly
  2. Assert "Next Puzzle" button active
  3. Click Next
  4. Assert board loads puzzle 2 FEN
  5. Assert progress indicator shows "2 of 3"
- **Expected Result:**
  - Puzzle 2 board rendered; indicator updated; puzzle 1 marked solved
- **Actual Result:** __ fill on execution __
- **Status:** Pending

---

## TC-PSL-009-02: Solved puzzle can be played again without changing the score

- **Type:** Functional
- **Priority:** P1
- **Mode:** Automated
- **Automation:** `e2e/puzzle-scoring.spec.js`, `packages/client/tests/solve-progress.test.js`
- **Precondition:** Exercise open for solving; puzzle 1 solved with a hint (0.75), student on puzzle 2
- **Steps:**
  1. Click "Previous"
  2. Play the solution of puzzle 1 again
- **Expected Result:**
  - "You solved this puzzle with a hint" is shown and the board can be played
  - Solving again says "Your score does not change."
  - `puzzle_results`, `puzzle_hints` and `score` are unchanged
- **Actual Result:** __ fill on execution __
- **Status:** Pending

---

## TC-PSL-009-03: Skip an untouched puzzle — it stays open

- **Type:** Boundary
- **Priority:** P2
- **Mode:** Automated
- **Automation:** `packages/client/tests/solve-progress.test.js`
- **Precondition:** Exercise with 2 puzzles; puzzle 1 open, no move played
- **Steps:**
  1. Click "Next"
  2. Click "Previous"
- **Expected Result:**
  - Nothing is saved for puzzle 1
  - Puzzle 1 still counts and can give 1 point
- **Actual Result:** __ fill on execution __
- **Status:** Pending

---

## TC-PSL-009-04: Exercise opens at the first open puzzle

- **Type:** Functional
- **Priority:** P1
- **Mode:** Automated
- **Automation:** `e2e/puzzle-scoring.spec.js`
- **Precondition:** Exercise with 3 puzzles; puzzles 1 and 2 are settled
- **Steps:**
  1. Open the exercise from "My exercises"
- **Expected Result:**
  - "Puzzle 3 of 3" is shown
- **Actual Result:** __ fill on execution __
- **Status:** Pending
