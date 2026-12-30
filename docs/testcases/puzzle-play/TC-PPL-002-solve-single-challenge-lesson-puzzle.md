# TC-PPL-002: Solve Single-Challenge Lesson Puzzle

**UC:** [UC-PPL-002](../../usecases/puzzle-play/UC-PPL-002-solve-single-challenge-lesson-puzzle.md)
**Module:** puzzle-play | **Last Updated:** 2026-12-29

---

## TC-PPL-002-01: Complete single-puzzle item — completion and XP saved

- **Type:** Functional
- **Priority:** P0
- **Mode:** Automated
- **Automation:** `e2e/puzzle-play.spec.js`, test 2 (the request only)
- **Precondition:** Student signed in; item with one puzzle and 10 XP, never finished
- **Steps:**
  1. Play all right moves
  2. Look at the requests
  3. Open the course again
- **Expected Result:**
  - "Puzzle solved" is shown
  - `PUT /api/my/content/:id/complete` answers `{ success: true, xp_earned: 10, new_badges: […] }`; no points or number of tries are sent
  - The item is marked as finished
- **Actual Result:** __ fill on execution __
- **Status:** Pending

---

## TC-PPL-002-02: Solve a finished item again — no second XP

- **Type:** Functional
- **Priority:** P1
- **Mode:** Manual
- **Precondition:** Item finished before, 10 XP earned
- **Steps:**
  1. Open the item and click "Solve the puzzle"
  2. Solve it again
- **Expected Result:**
  - The board can be played
  - Total XP is unchanged; the item stays finished
- **Actual Result:** __ fill on execution __
- **Status:** Pending
