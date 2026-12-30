# TC-PPL-006: Reset Within Lesson Context

**UC:** [UC-PPL-006](../../usecases/puzzle-play/UC-PPL-006-reset-within-lesson-context.md)
**Module:** puzzle-play | **Last Updated:** 2026-12-29

---

## TC-PPL-006-01: Reset restores starting position, no API call

- **Type:** Functional
- **Priority:** P1
- **Mode:** Automated
- **Automation:** `e2e/puzzle-play.spec.js` §6
- **Precondition:**
  - Lesson puzzle open; student has made 1 correct move (mid-solve)
- **Steps:**
  1. Make one correct move; assert board advanced
  2. Monitor network
  3. Click "Reset" button
  4. Assert board FEN restored to initial puzzle position
  5. Assert no API call made on reset
  6. Assert board remains interactive
- **Expected Result:**
  - Board at starting position; no backend write; student can retry
- **Actual Result:** __ fill on execution __
- **Status:** Pending

---

## TC-PPL-006-02: Reset a solved puzzle — can be played again

- **Type:** Boundary
- **Priority:** P2
- **Mode:** Manual
- **Precondition:** Item finished; its puzzle is open and solved
- **Steps:**
  1. Click "Reset"
  2. Solve the puzzle again
- **Expected Result:**
  - The board shows the starting position and can be played
  - The item stays finished; no second XP
- **Actual Result:** __ fill on execution __
- **Status:** Pending
