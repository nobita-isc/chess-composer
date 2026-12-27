# Implementation report: differences from the design, and open points

All 17 drawn screens pass the comparison (position and size within 1 px, color, type, border, text). What still differs, and why:

## Left out: the app has no such data
- Users: "8 active this week", "Own exercises and courses".
- Reports: "3 this week". Shows dismissed reports instead.
- Performance: the month trend shows only when both months have scores.

## Added: existing actions the design does not draw
- Row menus (more button) in Exercises, Reports, Courses.
- Reports: "Show dismissed reports". Sign in: show password.
- Solve: solution, rating and themes, FEN with copy. Phone Performance: "Show themes and all results".
- Game review: key moments list.

## Behaves differently
- Solve: Next works while a puzzle is unsolved (drawn disabled), so a student can skip.
- Best-move arrow shows the next best move from the position on the board.
- Strategy tip appears only on mistakes; every move had one before.
- Resizable panes are gone from course editor and lesson player.
- Lesson description has no Markdown preview; no student page shows that field.
- One puzzle screen now covers solving, reviewing, grading several students and generated puzzles.

## Old bugs fixed on the way
- Student answers were not saved at all since `e41b3ab`.
- Student Performance history was empty (wrong field names); exercise names were missing in the list.
- Quizzes were never shown in the lesson player.
- Student Analysis and Courses were missing from the phone bar.
- Answers kept offline were not retried, and could be sent with an expired session.
- Grading puzzle by puzzle erased the written feedback.

## Review
Two independent passes: 1 critical, 6 high, 9 medium, 8 low. Fixed except those under Open.

## Server and router points found on the way
All fixed, see `plans/261227-1019-protect-grades-and-open-lesson-links/plan.md`: late answers replacing a grade, "Reset score" keeping the exercise closed, students reaching assignments of others, lesson addresses falling back to Generate.

## Browser tests
`npm run test:e2e` runs on its own ports (3200, 3201): 24 passed, 4 skipped (skipped before this work too).
