# TC-PPL-004: Wrong Move Snapback / No Progress Recorded

**UC:** [UC-PPL-004](../../usecases/puzzle-play/UC-PPL-004-wrong-move-snapback-no-progress-recorded.md)
**Module:** puzzle-play | **Last Updated:** 2026-12-29

---

## TC-PPL-004-01: Wrong legal move — taken back, nothing sent

- **Type:** Functional
- **Priority:** P0
- **Mode:** Manual
- **Precondition:** Lesson puzzle open; solution = Nf3
- **Steps:**
  1. Play Nc3 (legal, wrong)
  2. Look at the requests
- **Expected Result:**
  - "Not quite. Try again!" is shown; the knight is back on its square
  - No request is sent; the item is not finished
- **Actual Result:** __ fill on execution __
- **Status:** Pending

---

## TC-PPL-004-02: Several wrong moves cost nothing

- **Type:** Functional
- **Priority:** P1
- **Mode:** Manual
- **Precondition:** Lesson puzzle open; item with one puzzle and 10 XP, never finished
- **Steps:**
  1. Play 3 wrong legal moves
  2. Solve the puzzle
- **Expected Result:**
  - No request between the wrong moves
  - `xp_earned` is 10; the number of tries is not sent
- **Actual Result:** __ fill on execution __
- **Status:** Pending
