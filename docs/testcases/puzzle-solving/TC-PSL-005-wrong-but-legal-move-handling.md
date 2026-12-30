# TC-PSL-005: Wrong-but-Legal Move Handling

**UC:** [UC-PSL-005](../../usecases/puzzle-solving/UC-PSL-005-wrong-but-legal-move-handling.md)
**Module:** puzzle-solving | **Last Updated:** 2026-12-29

---

## TC-PSL-005-01: Wrong legal move — feedback shown, piece snaps back

- **Type:** Functional
- **Priority:** P0
- **Mode:** Automated
- **Automation:** `e2e/puzzle-solving.spec.js` §5
- **Precondition:**
  - Puzzle open; solution = e2-e4; student plays e2-e3 (legal but wrong)
- **Steps:**
  1. Click e2; click e3
  2. Assert wrong-move visual feedback (red highlight or shake class present)
  3. Wait for snapback animation (~600ms)
  4. Assert piece back on e2
  5. Assert board position unchanged
- **Expected Result:**
  - Wrong feedback shown; piece snaps back; board at original position
- **Actual Result:** __ fill on execution __
- **Status:** Pending

---

## TC-PSL-005-02: Every wrong move is counted, and solving then gives 0.5 points

- **Type:** Functional
- **Priority:** P0
- **Mode:** Automated
- **Automation:** `e2e/puzzle-scoring.spec.js`
- **Precondition:** Exercise with 2 puzzles open at puzzle 1, no help used
- **Steps:**
  1. Play a wrong move twice
  2. Play the solution
- **Expected Result:**
  - After the second wrong move: "2 wrong moves so far: this puzzle now gives 0.5 points at most."
  - `puzzle_wrongs` is `1,0`, then `2,0`; the puzzle stays open
  - Solving says "After 2 wrong moves: 0.5 points."; `score = 0.5`
- **Actual Result:** __ fill on execution __
- **Status:** Pending

---

## TC-PSL-005-03: Board accepts input only after snapback completes

- **Type:** Boundary
- **Priority:** P2
- **Mode:** Manual
- **Precondition:**
  - Puzzle open; student makes wrong move
- **Steps:**
  1. Make a wrong move
  2. Immediately (within 100ms) attempt another move during snapback animation
  3. Observe whether second input is accepted
- **Expected Result:**
  - Second input ignored while snapback in progress; board only accepts input after animation complete
- **Actual Result:** __ fill on execution __
- **Status:** Pending

---

## TC-PSL-005-04: Leaving or reloading after a wrong move keeps the puzzle open

- **Type:** Functional
- **Priority:** P0
- **Mode:** Automated
- **Automation:** `e2e/puzzle-scoring.spec.js`
- **Precondition:** TC-PSL-005-02 after step 1
- **Steps:**
  1. Reload the page
  2. Open the exercise again
- **Expected Result:**
  - It opens at puzzle 1 and says "2 wrong moves so far" and "You can still solve this puzzle for 0.5 points."
- **Actual Result:** __ fill on execution __
- **Status:** Pending

---

## TC-PSL-005-05: A hint after a wrong move costs nothing more

- **Type:** Boundary
- **Priority:** P1
- **Mode:** Automated
- **Automation:** `packages/client/tests/puzzle-help-questions.test.js`
- **Precondition:** Puzzle open with 1 wrong move, no help used
- **Steps:**
  1. Click "Hint"
  2. Play the solution
- **Expected Result:**
  - The hint is shown without a question
  - The puzzle gives 0.5 points
- **Actual Result:** __ fill on execution __
- **Status:** Pending

---

## TC-PSL-005-06: Another checkmate solves the puzzle

- **Type:** Boundary
- **Priority:** P1
- **Mode:** Automated
- **Automation:** `packages/client/tests/interactive-puzzle-board.test.js`
- **Precondition:** Puzzle at its last move with two moves that give checkmate; the solution names one
- **Steps:**
  1. Play the other checkmate
- **Expected Result:**
  - The puzzle is solved; nothing is counted as wrong
- **Actual Result:** __ fill on execution __
- **Status:** Pending

---

## TC-PSL-005-07: The student is told the rule

- **Type:** Functional
- **Priority:** P1
- **Mode:** Automated
- **Automation:** `e2e/puzzle-scoring.spec.js`
- **Precondition:** An open exercise
- **Steps:**
  1. Open "My exercises"
  2. Open the exercise
- **Expected Result:**
  - Both screens say: "Solved without a wrong move: 1 point. With a hint: 0.75. After a wrong move, one or more: 0.5 at most. Solution opened or not solved: 0."
- **Actual Result:** __ fill on execution __
- **Status:** Pending
