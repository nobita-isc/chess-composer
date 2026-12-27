# TC-LSN-010: Authorization — What Non-Admins Can Reach

**UC:** [UC-LSN-010](../../usecases/lessons/UC-LSN-010-authorization-non-admin.md)
**Module:** lessons | **Last Updated:** 2026-12-27

---

## TC-LSN-010-01: Student cannot create lesson

- **Type:** Security
- **Priority:** Critical
- **Method:** API
- **Precondition:** Authenticated as student (role = "student"); course exists
- **Test Data:** `{ title: "Hacked Lesson" }`
- **Steps:**
  1. `POST /api/courses/:id/lessons` with student JWT
- **Expected Result:**
  - Status 403 Forbidden
  - No lesson row created in DB
  - Response body does not expose DB structure
- **Actual Result:** __ fill on execution __
- **Status:** Pending

---

## TC-LSN-010-02: Student cannot delete lesson

- **Type:** Security
- **Priority:** Critical
- **Method:** API
- **Precondition:** Student JWT; lesson exists
- **Steps:**
  1. `DELETE /api/lessons/:id` with student JWT
- **Expected Result:**
  - Status 403; lesson row unchanged in DB
- **Actual Result:** __ fill on execution __
- **Status:** Pending

---

## TC-LSN-010-03: Unauthenticated cannot update content

- **Type:** Security
- **Priority:** Critical
- **Method:** API
- **Precondition:** No auth token; content item exists
- **Steps:**
  1. `PUT /api/content/:id` with no Authorization header
- **Expected Result:**
  - Status 401 Unauthorized
  - DB unchanged
- **Actual Result:** __ fill on execution __
- **Status:** Pending

---

## TC-LSN-010-04: Student cannot read through the teacher endpoints

- **Type:** Security
- **Priority:** Critical
- **Method:** API, automated in `packages/server/tests/student-course-access.test.js`
- **Precondition:** Student JWT
- **Steps:**
  1. `GET /api/courses`, `/api/courses/:id`, `/api/courses/:id/lessons`, `/api/lessons/:id/content`
- **Expected Result:**
  - Status 403 each; status 200 as admin
- **Actual Result:** as expected
- **Status:** Passed (automated)

---

## TC-LSN-010-05: Student cannot open a course that is not assigned

- **Type:** Security
- **Priority:** Critical
- **Method:** API, automated in `packages/server/tests/student-course-access.test.js`
- **Precondition:** Student JWT; a course assigned to another student only
- **Steps:**
  1. `GET /api/my/courses/:id` for that course and for an unknown id
- **Expected Result:**
  - Status 403 with the same message for both
- **Actual Result:** as expected
- **Status:** Passed (automated)

---

## TC-LSN-010-06: Student cannot complete or reset items of such a course

- **Type:** Security
- **Priority:** Critical
- **Method:** API, automated in `packages/server/tests/student-course-access.test.js`
- **Precondition:** Student JWT; an item of that course
- **Steps:**
  1. `PUT /api/my/content/:id/complete`, then `/reset`
- **Expected Result:**
  - Status 403 each; no progress and no points written
- **Actual Result:** as expected
- **Status:** Passed (automated)
