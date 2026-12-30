# TC-PPL-007: Close Puzzle Mid-Solve → Reopen Behavior

**UC:** [UC-PPL-007](../../usecases/puzzle-play/UC-PPL-007-close-puzzle-mid-solve-reopen-behavior.md)
**Module:** puzzle-play | **Last Updated:** 2026-12-29

---

## TC-PPL-007-01: Navigate away mid-solve → reopen shows starting position

- **Type:** Functional
- **Priority:** P1
- **Mode:** Automated
- **Automation:** `e2e/puzzle-play.spec.js` §7
- **Precondition:**
  - Lesson puzzle open; student has made 1 correct move (unsolved)
- **Steps:**
  1. Make one correct move
  2. Click a different lesson content item (navigate away)
  3. Navigate back to the puzzle content item
  4. Assert board renders at starting FEN (not mid-solve state)
  5. Assert board is interactive
- **Expected Result:**
  - Puzzle resets to start on reopen; no partial state persisted; student can solve fresh
- **Actual Result:** __ fill on execution __
- **Status:** Pending

---

## TC-PPL-007-02: Reopen a finished item

- **Type:** Functional
- **Priority:** P1
- **Mode:** Manual
- **Precondition:** Item with a puzzle, finished before
- **Steps:**
  1. Open the course
  2. Select the item
- **Expected Result:**
  - The item is marked as finished and offers "Reset progress"
  - "Solve the puzzle" opens the board at the starting position
- **Actual Result:** __ fill on execution __
- **Status:** Pending
