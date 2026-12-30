# TC-PPL-005: Admin Preview Mode — No Progress Write

**UC:** [UC-PPL-005](../../usecases/puzzle-play/UC-PPL-005-admin-preview-mode-no-progress-write.md)
**Module:** puzzle-play | **Last Updated:** 2026-12-29

---

## TC-PPL-005-01: Admin solves puzzle in preview — nothing saved

- **Type:** Functional
- **Priority:** P0
- **Mode:** Manual
- **Precondition:** Admin signed in; course with a puzzle item
- **Steps:**
  1. Click "Preview" of the course
  2. Open the item and solve the puzzle
- **Expected Result:**
  - "Preview: progress is not saved" is shown
  - "Puzzle solved" is shown
  - No `PUT /api/my/content/:id/complete` is sent; `lesson_progress` is unchanged
- **Actual Result:** __ fill on execution __
- **Status:** Pending

---

## TC-PPL-005-02: Admin can preview draft puzzle — student cannot

- **Type:** Auth
- **Priority:** P0
- **Mode:** Automated
- **Automation:** `e2e/puzzle-play.spec.js` §5
- **Precondition:**
  - Lesson in draft state with a puzzle content item
- **Steps:**
  1. Log in as admin; navigate to draft lesson puzzle; assert board renders
  2. Log out; log in as student; navigate to same URL
  3. Assert student receives 403 or redirect; board does not render
- **Expected Result:**
  - Admin: board renders in preview. Student: blocked.
- **Actual Result:** __ fill on execution __
- **Status:** Pending

---

## TC-PPL-005-03: Account without student record cannot save progress

- **Type:** Auth
- **Priority:** P0
- **Mode:** Automated
- **Automation:** `e2e/puzzle-play.spec.js`, test 5
- **Precondition:** Admin JWT
- **Steps:**
  1. `PUT /api/my/content/:id/complete` with the admin JWT
- **Expected Result:**
  - Status 403, `{ error: "Student account required" }`
  - No row in `lesson_progress`
- **Actual Result:** __ fill on execution __
- **Status:** Pending
