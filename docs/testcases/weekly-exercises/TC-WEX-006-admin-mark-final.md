# TC-WEX-006: Admin Marks Attempt as Final

**UC:** [UC-WEX-006](../../usecases/weekly-exercises/UC-WEX-006-admin-mark-final.md)
**Module:** weekly-exercises | **Last Updated:** 2026-12-29

---

## TC-WEX-006-01: Close for the student — need not be graded

- **Type:** Functional
- **Priority:** High
- **Method:** API
- **Precondition:** Admin JWT; assignment not graded, `score = 1`
- **Steps:**
  1. `PUT /api/student-exercises/:id/mark-final` with admin JWT
  2. As the student, `PUT /api/student-exercises/:id/attempt`
  3. As the student, open "My exercises"
- **Expected Result:**
  - Status 200, `success: true`; `is_final = 1`, `status` and `score` unchanged
  - The attempt answers 400 "This exercise is already graded and can no longer be changed"
  - The card shows "Closed" and "Your teacher has closed this exercise."
- **Actual Result:** __ fill on execution __
- **Status:** Pending

---

## TC-WEX-006-02: Mark final — non-admin rejected

- **Type:** Security
- **Priority:** Critical
- **Method:** API
- **Precondition:** Student JWT; `student_exercise` exists
- **Steps:**
  1. `PUT /api/student-exercises/:id/mark-final` with student JWT
- **Expected Result:**
  - Status 403 Forbidden
  - `is_final` unchanged in DB
- **Actual Result:** __ fill on execution __
- **Status:** Pending

---

## TC-WEX-006-03: Finalize after closing

- **Type:** Functional
- **Priority:** High
- **Method:** API
- **Automation:** `packages/server/tests/puzzle-scoring.test.js`
- **Precondition:** Assignment with `is_final = 1`, not graded, one puzzle solved without help
- **Steps:**
  1. `PUT /api/student-exercises/:id/finalize`
- **Expected Result:**
  - Status 200; `score = 1`, `status = "graded"`
- **Actual Result:** __ fill on execution __
- **Status:** Pending
