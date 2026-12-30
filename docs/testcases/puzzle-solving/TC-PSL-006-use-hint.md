# TC-PSL-006: Use Hint

**UC:** [UC-PSL-006](../../usecases/puzzle-solving/UC-PSL-006-use-hint.md)
**Module:** puzzle-solving | **Last Updated:** 2026-12-29

---

## TC-PSL-006-01: First hint asks, names the piece, and is saved at once

- **Type:** Functional
- **Priority:** P0
- **Mode:** Automated
- **Automation:** `e2e/puzzle-scoring.spec.js`, `packages/client/tests/puzzle-help-questions.test.js`
- **Precondition:** Puzzle open and not settled, no help used; the solution starts with a pawn move
- **Steps:**
  1. Click "Hint"
  2. Check the question "Use a hint?"
  3. Confirm with "Show the hint"
  4. Reload the page and open the exercise again
  5. Solve the puzzle
- **Expected Result:**
  - The question says "With a hint, this puzzle gives 0.75 points instead of 1."
  - The message says "Look for a move with your pawn."
  - `puzzle_hints` of the puzzle is `1` before it is solved, also after the reload
  - Solving says "With a hint: 0.75 points."
- **Actual Result:** __ fill on execution __
- **Status:** Pending

---

## TC-PSL-006-02: More hints on the same puzzle cost nothing more

- **Type:** Functional
- **Priority:** P1
- **Mode:** Automated
- **Automation:** `packages/client/tests/puzzle-help-questions.test.js`
- **Precondition:** Puzzle with at least two moves; the first hint was used
- **Steps:**
  1. Play the first right move
  2. Click "Hint" again
  3. Solve the puzzle
- **Expected Result:**
  - No question for the second hint
  - The puzzle gives 0.75 points
- **Actual Result:** __ fill on execution __
- **Status:** Pending

---

## TC-PSL-006-03: Cancel the question costs nothing

- **Type:** Negative
- **Priority:** P1
- **Mode:** Automated
- **Automation:** `e2e/puzzle-scoring.spec.js`, `packages/client/tests/puzzle-help-questions.test.js`
- **Precondition:** Puzzle open and not settled, no help used
- **Steps:**
  1. Click "Hint", then "Cancel"
  2. Click "Solution", then "Cancel"
  3. Solve the puzzle
- **Expected Result:**
  - Neither hint nor solution is shown; nothing is saved by the cancelled questions
  - The puzzle gives 1 point
- **Actual Result:** __ fill on execution __
- **Status:** Pending

---

## TC-PSL-006-04: Opening the solution gives 0 points and settles the puzzle

- **Type:** Functional
- **Priority:** P0
- **Mode:** Automated
- **Automation:** `e2e/puzzle-scoring.spec.js`, `packages/server/tests/puzzle-scoring.test.js`
- **Precondition:** Puzzle open and not settled
- **Steps:**
  1. Click "Solution"
  2. Confirm with "Open the solution"
  3. Play the moves shown
- **Expected Result:**
  - The question says "This puzzle then gives no points, also when you play it afterwards."
  - `puzzle_hints` of the puzzle is `2`, `puzzle_results` is `0`
  - Playing it afterwards changes nothing: 0 points
- **Actual Result:** __ fill on execution __
- **Status:** Pending

---

## TC-PSL-006-05: Help on a settled puzzle is free

- **Type:** Boundary
- **Priority:** P2
- **Mode:** Automated
- **Automation:** `packages/client/tests/puzzle-help-questions.test.js`
- **Precondition:** Puzzle solved without help (1 point)
- **Steps:**
  1. Go back to the puzzle
  2. Click "Hint", then "Solution"
- **Expected Result:**
  - No question is asked; hint and solution are shown
  - Nothing is saved; the puzzle keeps 1 point and "Solved"
- **Actual Result:** __ fill on execution __
- **Status:** Pending
