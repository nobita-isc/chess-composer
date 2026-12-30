# TC-WEX-014: Student Views Grade and Final-Mark Status

**UC:** [UC-WEX-014](../../usecases/weekly-exercises/UC-WEX-014-student-view-grade.md)
**Module:** weekly-exercises | **Last Updated:** 2026-12-29

---

## TC-WEX-014-01: View graded assignment

- **Type:** Functional
- **Priority:** High
- **Method:** API and UI
- **Automation:** `e2e/puzzle-scoring.spec.js`
- **Precondition:** 3 puzzles: solved with a hint, solution opened, open; finalized by the teacher; `notes` has feedback
- **Steps:**
  1. `GET /api/student-exercises/:id` as the student
  2. Open "My exercises"
- **Expected Result:**
  - Status 200; `score = 0.75`, `status = "graded"`, `notes` = feedback
  - The card shows "Graded", "0.75 of 3 points", how each puzzle went, "Feedback:" with the text, and "Review"
- **Actual Result:** __ fill on execution __
- **Status:** Pending

---

## TC-WEX-014-02: View assignment that is not graded

- **Type:** Edge
- **Priority:** Medium
- **Method:** API and UI
- **Precondition:** Assignment with `status = "assigned"`, `is_final = 0`, one of 3 puzzles solved, the week is not over
- **Steps:**
  1. `GET /api/student-exercises/:id` as the student
  2. Open "My exercises"
- **Expected Result:**
  - Status 200; `score = 1`, `status = "assigned"`, `is_final = 0`
  - "Assigned" and "Continue solving" are shown; no final score
- **Actual Result:** __ fill on execution __
- **Status:** Pending
