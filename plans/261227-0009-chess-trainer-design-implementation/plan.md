---
title: "Bring the agreed Chess Trainer design into the app"
status: completed
priority: P1
size: L
human_effort: 9-17h
branch: feat/new-design
scope: [packages/client, e2e, docs]
sources:
  - "design: artifact:a56f9f9d-f12d-4515-ae7e-64640124ce1c"
authoritative: "design: artifact:a56f9f9d-f12d-4515-ae7e-64640124ce1c"
---

# Bring the agreed Chess Trainer design into the app

Restyle and re-lay out every screen of `packages/client` to match the agreed design. Vanilla JS + Vite stays; no framework, no new runtime dependency.

- Design (private to its owner): https://claude.ai/artifact/MRsJXZFAPBsDKrSSk2zWZq, version `1798294505-f5ce`.
- Local copy: `design/artboards/` (exact HTML and CSS values), `design/reference/` (PNG renders, kept out of git: the artboards render the same), `design/generator/` (`lib.mjs` holds tokens and components).

## Requirements
- R1: One token set in CSS. Admin fill `#1d63d8`, text `#1a4fb0`, soft `#eff6ff`, line `#bfdbfe`, nav `#172554`; student fill `#047857`, soft `#ecfdf5`, line `#a7f3d0`, nav `#064e3b`; focus ring `#3b82f6`; neutrals `#ffffff #f8fafc #f1f5f9 #e2e8f0 #cbd5e1 #8391a7 #5b6a80 #475569 #0f172a`; type 30/24/20/16/14/13/12; radius 4/8/12/round; Inter, Fira Code for FEN only. Status and move rating colors as in `design/generator/lib.mjs` (`S`, `M`).
- R2: These desktop screens match their artboards at 1440 px wide: Login, Generate, Exercises, Courses, Reports, Users, GameReview, StudentExercises, Solve, StudentCourses, LessonPlayer, Performance.
- R3: These phone screens match at 390 px wide: MobileLogin, MobileExercises, MobileSolve, MobileCourses, MobileStats. The bottom bar holds Exercises, Courses, Stats, Analysis.
- R4: "Match" is measured with the artboard's sample data: position and size of each named region within 1 px; computed color, font size, weight, radius and border equal; text equal except where R6 applies. Every remaining difference is listed with its reason.
- R5: Move list: no icon on book moves (brown text plus the key "Brown: book move"); other rating icons directly after the move with a 6 px gap; White and Black columns 112 px wide.
- R6: Only real data is shown. A drawn value the app cannot supply is left out, never faked.
- R7: Every action available today stays reachable, including those not drawn (print, print solutions, assign, delete, upload answer, download, mark final, reset score, report puzzle, flip, copy FEN).
- R8: Screens and states not drawn use the same tokens and components: Videos, analyzed games list, student Analysis, all dialogs, loading, empty and error states.
- R9: Keyboard focus is visible, icon-only buttons have names, text contrast is at least 4.5:1, touch targets on phone are at least 44 px.
- R10: A student's solving progress is saved and restored, so "2 of 6 solved" and "Continue solving" are true.
- R11: Existing unit tests, the browser tests and the production build pass.
- R12: `docs/` describes the design system and points to the design.

## Findings that shape the work
- `packages/client/public/css/styles.css` is 5,813 lines, and 33 source files hold hard-coded colors. Changing tokens alone does not change the look.
- `packages/client/src/auth/StudentDashboard.js` calls `openExercisePuzzleViewer(exerciseData, { onGraded })`; that viewer has no student mode and saves nothing. `PuzzlePlayer.js` has one that saves, but commit `e41b3ab` switched viewers and nothing opens it in student mode now.
- `PUT /api/student-exercises/:id/attempt` still works. It writes score, results and hints, leaves `status` alone, and refuses exercises marked final. It does not check the deadline, or that the assignment belongs to the caller.
- `StudentDashboard.js` treats any non-null score as graded. After a partial save that would show "Review" too early, so labels must follow `status`.
- Assigned and graded counts already come with `GET /api/exercises` (`total_assigned`, `total_graded`).
- Drawn values with no data today: Users "8 active this week" (no login time stored), Reports "3 this week" (totals only). Performance "Up 5% from last month" can be computed only when both months have scores.
- Older plan `260411-1959-shared-puzzle-board-refactor` is marked pending, but its shared board exists in `packages/client/src/shared/interactive-puzzle-board.js`. Reuse it.

## Phases
| Phase | Name | Status | Depends on |
|---|---|---|---|
| 1 | [Tokens, shared parts, app frame, sign in](phase-01-foundation-and-shell.md) | completed | - |
| 2 | [Admin screens](phase-02-admin-screens.md) | completed | 1 |
| 3 | [Game review](phase-03-game-review.md) | completed | 1 |
| 4 | [Student screens and saved progress](phase-04-student-screens.md) | completed | 1 |
| 5 | [Dialogs, cleanup, tests, docs](phase-05-cleanup-tests-docs.md) | completed | 2, 3, 4 |

## Decisions
### Saving student progress
- Chosen: restore it as part of this work (R10), with a regression test
- Alternatives: restyle only and fix saving separately; hide progress
- Why: the design's main student message is progress, which is false without saving
- Review later: no
### Drawn numbers without data
- Chosen: leave out "active this week" and "this week"; show the month trend only when both months have scores
- Alternatives: add server fields and a migration for last login
- Why: R6; a migration is a separate change
- Review later: yes
### CSS structure
- Chosen: new files under `packages/client/public/css/design/` loaded after `styles.css`; remove old rules only when nothing uses them
- Alternatives: rewrite `styles.css` at once; a CSS framework
- Why: each screen can be checked and reverted alone
- Review later: no
### Class names and ids used by tests
- Chosen: keep `.pv-overlay`, `#epv-status`, `.pv-nav-text`, `.pv-fen-text`, `[data-action]`, `[data-exercise-id]` as hooks
- Alternatives: rename and rewrite the browser tests
- Why: the tests then prove behavior did not change
- Review later: no
### How the match is checked
- Chosen: a Playwright check on its own port with canned API answers equal to the artboard sample data
- Alternatives: compare by eye; compare against the live database
- Why: repeatable, and it does not touch the running dev servers or `puzzles.db`
- Review later: no

## Out of scope
Server and schema changes (including the missing ownership check on the attempt endpoint, reported to the user), new features, dark theme, translation, a new font, GitHub issues #7 to #13.
