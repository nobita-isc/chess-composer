# TC-PPL-003: Solve Multi-Challenge Composed Puzzle

**UC:** [UC-PPL-003](../../usecases/puzzle-play/UC-PPL-003-solve-multi-challenge-composed-puzzle.md)
**Module:** puzzle-play | **Last Updated:** 2026-12-29

---

## TC-PPL-003-01: Solve all puzzles of an item — item finished

- **Type:** Functional
- **Priority:** P0
- **Mode:** Automated
- **Automation:** `e2e/student-course.spec.js`
- **Precondition:** Item with 3 puzzles, not finished
- **Steps:**
  1. Solve puzzle 1, click "Next"
  2. Solve puzzle 2, click "Next"
  3. Solve puzzle 3
- **Expected Result:**
  - After puzzle 1 and 2 nothing is sent
  - After puzzle 3: "That was the last one. Well done!" and one `PUT /api/my/content/:id/complete`
  - The item is marked as finished
- **Actual Result:** __ fill on execution __
- **Status:** Pending

---

## TC-PPL-003-02: Wrong move in one puzzle — the solved ones stay

- **Type:** Functional
- **Priority:** P1
- **Mode:** Manual
- **Precondition:** Item with 3 puzzles; 1 and 2 solved in this visit, on puzzle 3
- **Steps:**
  1. Play a wrong move
  2. Play the solution
- **Expected Result:**
  - "Not the best move" is shown and the move is taken back
  - Puzzles 1 and 2 need not be solved again; the item is finished after puzzle 3
- **Actual Result:** __ fill on execution __
- **Status:** Pending

---

## TC-PPL-003-03: Item gives its XP once, whatever the number of puzzles

- **Type:** Functional
- **Priority:** P1
- **Mode:** Manual
- **Precondition:** Item with 2 puzzles and 20 XP, never finished
- **Steps:**
  1. Solve puzzle 1 without a wrong move
  2. Play 2 wrong moves in puzzle 2, then solve it
- **Expected Result:**
  - `xp_earned` is 20; wrong moves change nothing
  - There is no score per puzzle and no average
- **Actual Result:** __ fill on execution __
- **Status:** Pending
