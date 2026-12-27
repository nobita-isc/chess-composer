# UC-LSN-010: Authorization — What Non-Admins Can Reach

**Module:** lessons | **Actor:** Student / Unauthenticated | **Priority:** P0

## Description
The course, lesson and content endpoints, reading included, are for admins. Students use `/api/my/*`, which gives them their assigned courses only.

## Preconditions
- User authenticated as student OR unauthenticated

## Main Flow
1. Actor sends a request to any admin lesson/content endpoint
2. `requireRole('admin')` middleware checks JWT role claim
3. Role != 'admin' → 403 Forbidden returned
4. No data modified

## Alternate Flows
- 1a. No JWT present → 401 Unauthorized
- 1b. Expired JWT → 401
- 1c. Student opens, completes or resets something of a course that is not assigned → 403 "This course is not assigned to you", same for unknown ids

## Postconditions
- DB unchanged
- No sensitive data leaked in error response

## Related
- Middleware: `roleMiddleware.js`
- APIs: `POST /api/courses/:id/lessons`, `PUT /api/lessons/:id`, `DELETE /api/lessons/:id`, `POST /api/lessons/:id/content`, `PUT /api/content/:id`, `DELETE /api/content/:id`
- Student APIs: `GET /api/my/courses`, `GET /api/my/courses/:id`, `PUT /api/my/content/:id/complete`, `PUT /api/my/content/:id/reset`
- Automated: `packages/server/tests/student-course-access.test.js`
- TCs: TC-LSN-010-01..06
