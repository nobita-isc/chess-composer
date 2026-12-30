# Test Summary

**Last Updated:** 2026-12-30
**Modules with test cases:** lessons (LSN), weekly-exercises (WEX), puzzle-solving (PSL), puzzle-play (PPL)

Counts are of the files in this folder; 2 obsolete cases (UC-PSL-007) are left out.

---

## Module / UC / TC Count

| Module | Use Cases | TC Files | Active TCs | Name an automated test | Manual or not linked to a test |
|---|---|---|---|---|---|
| lessons | 10 | 10 | 30 | 0 | 30 |
| weekly-exercises | 15 | 15 | 49 | 14 | 35 |
| puzzle-solving | 10 | 10 | 32 | 28 | 4 |
| puzzle-play | 8 | 8 | 19 | 11 | 8 |
| **Total** | **43** | **43** | **130** | **53** | **77** |

Use cases without test cases yet: ACC (7), CRS (6), GAM (5), PZL (4), STU (3), VID (2), 27 in total. Automated tests for many of them exist in `e2e/` and in the `tests/` folders of the packages.

---

## Priority Distribution

| Priority | LSN | WEX | PSL | PPL | Total |
|---|---|---|---|---|---|
| P0 | 0 | 0 | 12 | 8 | 20 |
| P1 | 0 | 0 | 16 | 9 | 25 |
| P2 | 0 | 0 | 4 | 2 | 6 |
| Critical | 9 | 14 | 0 | 0 | 23 |
| High | 12 | 25 | 0 | 0 | 37 |
| Medium | 8 | 8 | 0 | 0 | 16 |
| Low | 1 | 2 | 0 | 0 | 3 |

LSN and WEX use Critical to Low, PSL and PPL use P0 to P2.

---

## Type Distribution

| Type | LSN | WEX | PSL | PPL | Total |
|---|---|---|---|---|---|
| Functional | 12 | 20 | 18 | 14 | 64 |
| Negative | 8 | 10 | 8 | 2 | 28 |
| Boundary | 1 | 9 | 6 | 1 | 17 |
| Edge | 2 | 4 | 0 | 0 | 6 |
| Auth | 0 | 0 | 0 | 2 | 2 |
| Security | 7 | 6 | 0 | 0 | 13 |

---

## Automation Status

| Rules | Automated tests |
|---|---|
| Points, settled puzzles, finalize, marks by hand | `packages/server/tests/puzzle-scoring.test.js` |
| Who may use an assignment, late answers, reset | `packages/server/tests/student-exercise-access-and-grades.test.js` |
| Settling and saving in the browser | `packages/client/tests/solve-progress.test.js`, `open-student-exercise.test.js` |
| Questions before hint and solution | `packages/client/tests/puzzle-help-questions.test.js` |
| Results and "Finalize score" | `packages/client/tests/exercise-results-dialog.test.js` |
| Hint, solution and open puzzle up to the final score, in the browser | `e2e/puzzle-scoring.spec.js` |
| Board and moves | `e2e/puzzle-solving.spec.js` |
| Lesson puzzles and courses | `e2e/puzzle-play.spec.js`, `e2e/student-course.spec.js` |

A named test covers the rule of the case, not always every step. In puzzle-solving and puzzle-play the references with a `§` number date from the planning in May 2026 and were not checked again. There is no `lessons` or `weekly-exercises` file in `e2e/`; these modules are tested on the server.

---

## Coverage Matrix — Lessons (LSN)

| UC | Title | TC IDs | Count |
|---|---|---|---|
| UC-LSN-001 | Create Lesson | TC-LSN-001-01..03 | 3 |
| UC-LSN-002 | View Lessons List | TC-LSN-002-01..02 | 2 |
| UC-LSN-003 | Inline Edit Lesson Title | TC-LSN-003-01..03 | 3 |
| UC-LSN-004 | Inline Edit Lesson Description | TC-LSN-004-01..03 | 3 |
| UC-LSN-005 | Delete Lesson | TC-LSN-005-01..03 | 3 |
| UC-LSN-006 | Add Content Item | TC-LSN-006-01..03 | 3 |
| UC-LSN-007 | Edit Video URL Inline | TC-LSN-007-01..03 | 3 |
| UC-LSN-008 | Delete Content Item | TC-LSN-008-01..02 | 2 |
| UC-LSN-009 | Selection Persistence | TC-LSN-009-01..02 | 2 |
| UC-LSN-010 | Authorization — What Non-Admins Can Reach | TC-LSN-010-01..06 | 6 |

---

## Coverage Matrix — Weekly Exercises (WEX)

| UC | Title | TC IDs | Count |
|---|---|---|---|
| UC-WEX-001 | Admin Creates Weekly Exercise | TC-WEX-001-01..03 | 3 |
| UC-WEX-002 | Admin Lists Exercises | TC-WEX-002-01..02 | 2 |
| UC-WEX-003 | Admin Assigns Exercise to Students | TC-WEX-003-01..03 | 3 |
| UC-WEX-004 | Admin Views Student Assignments | TC-WEX-004-01..02 | 2 |
| UC-WEX-005 | Admin Grades Student Attempt | TC-WEX-005-01..09 | 9 |
| UC-WEX-006 | Admin Marks Attempt as Final | TC-WEX-006-01..03 | 3 |
| UC-WEX-007 | Admin Resets Student Score | TC-WEX-007-01..02 | 2 |
| UC-WEX-008 | Admin Updates Exercise Name | TC-WEX-008-01..03 | 3 |
| UC-WEX-009 | Admin Deletes Exercise | TC-WEX-009-01..02 | 2 |
| UC-WEX-010 | Student Views Assigned Exercise and Downloads PDF | TC-WEX-010-01..02 | 2 |
| UC-WEX-011 | Student Records Attempt | TC-WEX-011-01..07 | 7 |
| UC-WEX-012 | Student Uploads Work File | TC-WEX-012-01..04 | 4 |
| UC-WEX-013 | Student Adds Personal Notes | TC-WEX-013-01..02 | 2 |
| UC-WEX-014 | Student Views Grade and Final-Mark Status | TC-WEX-014-01..02 | 2 |
| UC-WEX-015 | Authorization — Student Cannot Grade, Mark-Final, or Reset-Score | TC-WEX-015-01..03 | 3 |

---

## Coverage Matrix — Puzzle Solving (PSL)

| UC | Title | TC IDs | Count |
|---|---|---|---|
| UC-PSL-001 | Open Assigned Exercise Puzzle | TC-PSL-001-01..03 | 3 |
| UC-PSL-002 | Make Correct First Move (Click) | TC-PSL-002-01..02 | 2 |
| UC-PSL-003 | Make Correct First Move (Drag) | TC-PSL-003-01..02 | 2 |
| UC-PSL-004 | Reject Illegal Move | TC-PSL-004-01..02 | 2 |
| UC-PSL-005 | Wrong-but-Legal Move Handling | TC-PSL-005-01..07 | 7 |
| UC-PSL-006 | Use Hint (Reveal Correct Move) | TC-PSL-006-01..05 | 5 |
| UC-PSL-007 | Reset Puzzle | TC-PSL-007-01..02 | obsolete |
| UC-PSL-008 | Promotion Picker (Pawn to 8th Rank) | TC-PSL-008-01..03 | 3 |
| UC-PSL-009 | Multi-Puzzle Exercise Navigation | TC-PSL-009-01..04 | 4 |
| UC-PSL-010 | Solve Full Puzzle → Backend Persists Result and Score | TC-PSL-010-01..04 | 4 |

---

## Coverage Matrix — Puzzle Play (PPL)

| UC | Title | TC IDs | Count |
|---|---|---|---|
| UC-PPL-001 | Student Opens Lesson Puzzle Content Item | TC-PPL-001-01..03 | 3 |
| UC-PPL-002 | Solve Single-Challenge Lesson Puzzle | TC-PPL-002-01..02 | 2 |
| UC-PPL-003 | Solve Multi-Challenge Composed Puzzle (Composer-Built) | TC-PPL-003-01..03 | 3 |
| UC-PPL-004 | Wrong Move Snapback / No Progress Recorded | TC-PPL-004-01..02 | 2 |
| UC-PPL-005 | Admin Preview Mode — Board Interactive, NO Progress Write | TC-PPL-005-01..03 | 3 |
| UC-PPL-006 | Reset Within Lesson Context | TC-PPL-006-01..02 | 2 |
| UC-PPL-007 | Close Puzzle Mid-Solve → Reopen Behavior | TC-PPL-007-01..02 | 2 |
| UC-PPL-008 | Board Flip When Puzzle Is Black-to-Move | TC-PPL-008-01..02 | 2 |

---

## Notable Gaps / Risks

- TC-PPL-001-02 and TC-PPL-005-02 speak of unpublished lessons. The app has no draft state: a student sees a course as soon as it is assigned. Decide whether to drop these cases or to build the feature.
- TC-PSL-005-03: how long the board ignores moves after a wrong one is not specified; testers use 500 ms.
- Promotion, en passant and castling are skipped in `e2e/puzzle-solving.spec.js`; test them by hand.
- No test case has a recorded result yet; "Actual Result" is filled in when QA runs them.
