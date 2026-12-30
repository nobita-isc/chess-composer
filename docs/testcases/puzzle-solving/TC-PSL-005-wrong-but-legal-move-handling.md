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

## TC-PSL-005-02: Wrong moves cost nothing while the student stays

- **Type:** Functional
- **Priority:** P1
- **Mode:** Automated
- **Automation:** `packages/client/tests/solve-progress.test.js`
- **Precondition:** Exercise open; puzzle 1 open, no help used
- **Steps:**
  1. Play two different legal moves that are wrong
  2. Check that no request to `/attempt` was sent
  3. Play the solution
- **Expected Result:**
  - Each wrong move shows "Not the best move" and "If you leave this puzzle now, it counts as wrong."
  - The only save has `puzzleResults` `1` for puzzle 1
  - The puzzle gives 1 point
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

## TC-PSL-005-04: Leaving after a wrong move settles the puzzle as wrong

- **Type:** Functional
- **Priority:** P0
- **Mode:** Automated
- **Automation:** `packages/client/tests/solve-progress.test.js`
- **Precondition:** Exercise with 3 puzzles open at puzzle 2; nothing done yet
- **Steps:**
  1. Play a wrong move
  2. Click "Next"
  3. Go back to puzzle 2 and play the solution
- **Expected Result:**
  - Leaving saves `{ puzzleResults: ",0,", puzzleHints: ",," }`
  - Going back shows "This one went wrong"
  - Solving it now says "Your score does not change."; the puzzle stays at 0 points
- **Actual Result:** __ fill on execution __
- **Status:** Pending

---

## TC-PSL-005-05: Reload after a wrong move counts as leaving

- **Type:** Boundary
- **Priority:** P1
- **Mode:** Automated
- **Automation:** `packages/client/tests/solve-progress.test.js`
- **Precondition:** Exercise with 3 puzzles open at puzzle 2; nothing done yet
- **Steps:**
  1. Play a wrong move
  2. Reload the page
  3. Open the exercise again in the same browser
- **Expected Result:**
  - Puzzle 2 is saved as `0` when the exercise opens
  - The exercise opens at the first open puzzle
- **Actual Result:** __ fill on execution __
- **Status:** Pending
