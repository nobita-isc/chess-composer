# Software Requirements Specification (SRS)

**Project**: Chess Trainer (`chess-composer`)
**Type**: fullstack-web (vanilla JS client, Hono REST server, SQLite or Postgres)
**Version**: 1.0
**Last Updated**: 2026-12-29

Describes what the code does today; every requirement below is implemented. Business goals: [project overview](../project-overview-pdr.md); where it differs, this document says what the app does. Terms: [glossary](../conventions/glossary.md). Test cases: [test summary](../testcases/test-summary.md).

Actors: **Admin** (the teacher) and **Student**. "Points" are the points of a weekly exercise; "XP" belongs to courses. They never mix.

---

## 1. Feature Specifications

Status of all requirements: Implemented.

### Accounts and Profile (ACC)

Signing in, accounts for teachers and students, and each person's own profile.

| ID | Requirement | Priority |
|----|------------|----------|
| FR-ACC-001 | A user signs in with username and password and lands on the start page of their role: admin "Generate", student "My exercises" | Critical |
| FR-ACC-002 | A session renews itself for up to 7 days after its last renewal without a new sign-in; "Log out" ends it in that browser | Critical |
| FR-ACC-003 | Too many failed sign-ins are refused for a while with 429 and `Retry-After` (BR-003) | Critical |
| FR-ACC-004 | An admin lists, creates, edits and deletes accounts, and sets a new password for another user | Critical |
| FR-ACC-005 | While creating a student account, the admin can add the student record in the same dialog | Medium |
| FR-ACC-006 | Every user can set and clear a display name of up to 50 characters | Medium |
| FR-ACC-007 | Every user can set and remove a photo; a JPEG, PNG or WebP file is cropped in the middle to 256×256 pixels | Medium |
| FR-ACC-008 | Every user can change their own password by giving the current one; other sessions end within 15 minutes, this one goes on | High |

**Use cases**: [accounts](../usecases/accounts/)

### Students and Performance (STU)

| ID | Requirement | Priority |
|----|------------|----------|
| FR-STU-001 | An admin lists, creates, edits and deletes student records: name, email, skill level, notes | Critical |
| FR-STU-002 | An admin sees per student: number of exercises, average score in percent, average rating, and the history | High |
| FR-STU-003 | A student sees their own completed exercises, average score, change since last month, score by week (last 5 weeks) and all graded exercises | High |
| FR-STU-004 | Accuracy per theme is shown from graded exercises, with the strongest and the weakest theme | Medium |

**Use cases**: [students](../usecases/students/)

### Puzzles and Reports (PZL)

| ID | Requirement | Priority |
|----|------------|----------|
| FR-PZL-001 | An admin generates 1 to 20 puzzles by themes and rating range; blocked puzzles are never among them | Critical |
| FR-PZL-002 | When too few puzzles match, the rating range is widened by 200 on both sides | Medium |
| FR-PZL-003 | An admin can play a generated puzzle, open it on Lichess, and export the positions as a text file | Medium |
| FR-PZL-004 | An admin creates a puzzle in four ways: typed moves, from Lichess, on a board, from a PGN; the solution is verified before it is saved | High |
| FR-PZL-005 | An admin reports a generated puzzle with a reason and optional notes | Medium |
| FR-PZL-006 | An admin lists reports, dismisses them, corrects the position, and blocks or unblocks the puzzle | Medium |

**Use cases**: [puzzles](../usecases/puzzles/)

### Weekly Exercises (WEX)

| ID | Requirement | Priority |
|----|------------|----------|
| FR-WEX-001 | An admin creates an exercise from puzzles for a week (Monday to Sunday), renames it and deletes it with its assignments | Critical |
| FR-WEX-002 | An admin assigns an exercise to several students at once; a student gets each exercise once | Critical |
| FR-WEX-003 | Admin and assigned students can view an exercise and get it as a PDF | High |
| FR-WEX-004 | An admin sees per student the status, puzzles done and points so far, also while the student is still working | High |
| FR-WEX-005 | "Results" shows the result, the help used and the points of every puzzle | High |
| FR-WEX-006 | "Finalize score" makes the points the final score; the app asks first when puzzles are open | Critical |
| FR-WEX-007 | An admin can grade by hand: Correct or Wrong per puzzle, or a typed score with notes | High |
| FR-WEX-008 | An admin can close an exercise for one student without grading it, and reset the score so that every puzzle counts again | High |
| FR-WEX-009 | A student can upload an answer PDF and write notes while the exercise is open | Medium |
| FR-WEX-010 | A student sees the final score, how each puzzle went, and the teacher's feedback | High |

**Use cases**: [weekly-exercises](../usecases/weekly-exercises/)

### Puzzle Solving (PSL)

Solving the puzzles of a weekly exercise. This is where points are earned.

| ID | Requirement | Priority |
|----|------------|----------|
| FR-PSL-001 | A student solves puzzles on a board by click or drag; the opponent's replies are played by the app | Critical |
| FR-PSL-002 | An exercise opens at the first open puzzle, shows which puzzles are solved, wrong or open, and tells the student how points are counted | High |
| FR-PSL-003 | A wrong move is taken back, counted, and may be tried again until the puzzle is solved (BR-012) | Critical |
| FR-PSL-004 | "Hint" names the piece to move; "Solution" shows the moves. While the puzzle counts, the app first asks and names the price | Critical |
| FR-PSL-005 | Each puzzle counts once; a settled puzzle can be played again without changing result, help or score | Critical |
| FR-PSL-006 | Results and help are saved after each change; without a connection they wait on the device and are sent later | High |
| FR-PSL-007 | The app lets a student solve for points until the end of the week's last day, unless the exercise was graded, submitted or closed before; afterwards it opens for review | High |

**Use cases**: [puzzle-solving](../usecases/puzzle-solving/)

### Courses and Lessons (CRS, LSN)

| ID | Requirement | Priority |
|----|------------|----------|
| FR-CRS-001 | An admin creates, edits and deletes courses with title, description and skill level | Critical |
| FR-CRS-002 | An admin assigns a course to students and takes it away again; the student's progress is kept | High |
| FR-CRS-003 | An admin previews a course as a student sees it; nothing is saved | Medium |
| FR-CRS-004 | A student sees their assigned courses with progress and continues at the first unfinished item | Critical |
| FR-CRS-005 | A quiz is passed when every question is answered correctly; a wrong answer can be corrected | High |
| FR-CRS-006 | Finishing an item gives its XP once; days in a row and finished courses are rewarded (BR-019, BR-020) | Medium |
| FR-CRS-007 | A student can reset the progress of an item; earned XP stays | Low |
| FR-LSN-001 | An admin adds, renames, describes, orders and deletes lessons | Critical |
| FR-LSN-002 | An admin adds, edits, orders and deletes items of type video, PDF, puzzle and quiz | Critical |
| FR-LSN-003 | An item can have formatted notes; a student can save them | Medium |
| FR-LSN-004 | An admin builds one or more puzzles per item with moves, and a hint and explanation per move | High |

**Use cases**: [courses](../usecases/courses/), [lessons](../usecases/lessons/)

### Lesson Puzzles (PPL)

| ID | Requirement | Priority |
|----|------------|----------|
| FR-PPL-001 | A student solves the puzzles of a lesson item in any order with the teacher's hints and explanations | High |
| FR-PPL-002 | The item is finished when all its puzzles are solved in one visit; it gives XP, not points | High |
| FR-PPL-003 | Wrong moves, hints and "Reset" are free and not recorded; an unfinished puzzle starts again when it is reopened | Medium |

**Use cases**: [puzzle-play](../usecases/puzzle-play/)

### Video Library (VID)

| ID | Requirement | Priority |
|----|------------|----------|
| FR-VID-001 | An admin uploads several videos at once, with progress per file and an optional folder | High |
| FR-VID-002 | An admin searches by title, filters by folder, renames and deletes videos, and picks one for a lesson item | High |

**Use cases**: [videos](../usecases/videos/)

### Game Analysis (GAM)

| ID | Requirement | Priority |
|----|------------|----------|
| FR-GAM-001 | Every user adds games by pasting PGN or uploading `.pgn` files | High |
| FR-GAM-002 | Games are analyzed by Stockfish in the browser, one by one or all, with progress; the result is saved | High |
| FR-GAM-003 | The review shows board, evaluation bar and graph, accuracy of both sides, a category per move, key moments, and an explanation in Vietnamese with the opponent's line when a move makes the position worse | High |
| FR-GAM-004 | On the board another move than the game's starts an own line that is rated beside the game; own lines are not saved | Medium |
| FR-GAM-005 | A user sees and deletes only their own games; an admin all games | Critical |

**Use cases**: [game-analysis](../usecases/game-analysis/)

---

## 2. Screen Descriptions

All screens have a loading, an empty and an error state. Look and components: [design system](../design/design-system.md). Below 768 px the menu becomes tabs at the bottom and admin tables become cards.

| Screen | Address | Role | Purpose and main actions |
|--------|---------|------|--------------------------|
| Sign in | `#/login` | none | Username, password; shows why sign-in failed |
| Generate | `#/generate` | Admin | Themes, rating, count; cards with positions; play, report, export |
| Exercises | `#/exercises` | Admin | Tabs for weekly exercises, students and performance; create, assign, grade, PDF |
| Courses | `#/courses`, `#/courses/<id>/lessons/<id>` | Admin | Courses, lessons and items side by side; edit, order, assign, preview |
| Puzzle reports | `#/reports` | Admin | Counts, list with 20 per page; dismiss, edit FEN, block, create puzzle |
| User management | `#/users` | Admin | Accounts; create, edit, delete |
| Video library | `#/videos` | Admin | Search, folder, upload, rename, copy link, delete |
| My exercises | `#/my-exercises` | Student | The current exercise with the next puzzle, then earlier weeks; status Assigned, Submitted, Closed or Graded |
| My courses | `#/courses` | Student | Course cards with progress, streak and XP; opens the lesson player |
| Performance | `#/performance` | Student | Numbers, score by week, themes, graded exercises |
| Game analysis | `#/analysis` | Both | Games with status and accuracy; add, analyze, review, delete |
| My profile | `#/profile` | Both | Photo and name, password, account data (read only) |

Full-page layers without an address of their own:

| Layer | Opens from | Main elements |
|-------|-----------|---------------|
| Solve screen | An exercise or a generated puzzle | Board, goal, moves, status message, Hint, Solution, Flip board, Previous, Next; for grading also the students and Correct or Wrong |
| Results of a student | "Grade" of an exercise | Puzzles done, points, table per puzzle, Grade by hand, Finalize score |
| Lesson player | A course | List of items, content, notes, XP, Previous, Complete and continue |
| Lesson puzzle | A puzzle item | Board, hints and explanations of the teacher, Reset, Video |
| Puzzle composer | A puzzle item, admin | Position, moves with hint and explanation, several puzzles |

## 3. Screen Flows

```mermaid
flowchart TD
    Login[Sign in] --> Role{Role}
    Role -->|admin| Generate
    Generate --> Create[Create exercise]
    Create --> Exercises
    Exercises --> Assign[Assign to students]
    Exercises --> Grade[Grade exercise]
    Grade --> Results[Results of a student]
    Results --> Open{Puzzles open?}
    Open -->|yes| Ask[Confirm: open puzzles count 0]
    Open -->|no| Graded
    Ask --> Graded
    Results --> ByHand[Grade by hand]
    ByHand --> Graded
    Role -->|student| Mine[My exercises]
    Mine --> Solve[Solve screen]
    Solve --> Mine
    Role -->|student| Courses[My courses]
    Courses --> Player[Lesson player]
    Player --> LessonPuzzle[Lesson puzzle]
```

Status of an exercise for one student:

```mermaid
stateDiagram-v2
    [*] --> assigned: assign
    assigned --> submitted: answer PDF uploaded
    assigned --> graded: finalize or grade
    submitted --> graded: finalize or grade
    graded --> graded: grade by hand again
    graded --> assigned: reset score
    submitted --> assigned: reset score
```

"Close for the student" sets `is_final` and leaves the status as it is; only a reset opens the exercise again.

How one puzzle of an exercise is settled:

```mermaid
stateDiagram-v2
    [*] --> Open
    Open --> OpenHint: hint
    Open --> Solved: all moves right (1 point)
    OpenHint --> SolvedHint: all moves right (0.75)
    Open --> OpenWrong: wrong move
    OpenHint --> OpenWrong: wrong move
    OpenWrong --> OpenWrong: wrong move or hint
    OpenWrong --> SolvedAfterWrong: all moves right (0.5)
    OpenWrong --> SolutionOpened: solution (0)
    Open --> SolutionOpened: solution (0)
    OpenHint --> SolutionOpened: solution (0)
```

## 4. API Contracts

JSON over HTTP. Success: `{ success: true, data }`; failure: `{ success: false, error }`; exceptions are named below. Everything under `/api` except `POST /api/auth/login` and `POST /api/auth/refresh` needs `Authorization: Bearer <access token>`; the address for file content carries its own permission.

Errors that every endpoint can answer: 401 not signed in, 403 wrong role or not one's own, 413 request too large, 500 server error. The tables list the others.

### Accounts and profile

| Method and path | Role | Request | Response | Errors |
|---|---|---|---|---|
| `POST /api/auth/login` | public | `{ username, password }` | access and refresh token, user | 400, 401, 429 |
| `POST /api/auth/refresh` | public | `{ refresh_token }` | new pair of tokens | 400, 401 |
| `GET /api/auth/me` | any | | the user | |
| `PUT /api/auth/password` | any | `{ current_password, new_password }` | new pair of tokens | 400, 429 |
| `GET /api/profile` | any | | name, photo, account | |
| `PUT /api/profile` | any | `{ display_name }` | the profile | 400 |
| `PUT /api/profile/avatar` | any | `{ image }` JPEG data URL | the profile | 400 |
| `DELETE /api/profile/avatar` | any | | the profile | |
| `GET /api/users`, `GET /api/users/:id` | admin | | accounts | 404 |
| `POST /api/users` | admin | `{ username, password, role, student_id }` | the account | 400 |
| `PUT /api/users/:id` | admin | the same, all optional | the account | 400 |
| `DELETE /api/users/:id` | admin | | | 400 |

### Students

| Method and path | Role | Request | Response | Errors |
|---|---|---|---|---|
| `GET /api/students`, `GET /api/students/:id` | admin | | records | 404 |
| `POST /api/students`, `PUT /api/students/:id` | admin | `{ name, email, skill_level, notes }` | the record | 400 |
| `DELETE /api/students/:id` | admin | | | 400 |
| `GET /api/students/:id/exercises` | admin, own | | assignments with exercise data | 404 |
| `GET /api/students/:id/theme-analytics` | admin, own | | accuracy per theme | 404 |
| `GET /api/students/:id/performance` | admin | | totals, averages, history | 404 |

### Puzzles, themes and reports

| Method and path | Role | Request | Response | Errors |
|---|---|---|---|---|
| `POST /api/puzzles/generate` | admin | `{ theme, count, minRating, maxRating, minPopularity }` | puzzles, `meta` | 400 |
| `POST /api/puzzles` | admin | `{ id, fen, moves[], source, themes[], rating, game_url }`, moves in SAN | the puzzle | 400 |
| `GET /api/puzzles/custom/stats` | admin | | count per source | |
| `GET /api/puzzles/:id` | admin | | the puzzle | 404 |
| `PUT /api/puzzles/:id/block`, `PUT /api/puzzles/:id/unblock` | admin | | `{ puzzleId, blocked }` | 400 |
| `PUT /api/puzzles/:id/fen` | admin | `{ fen }` | `{ puzzleId, fen }` | 400 |
| `GET /api/themes`, `GET /api/themes/categories`, `GET /api/themes/stats` | any | | themes, categories, counts | |
| `GET /api/lichess/puzzle/:id`, `GET /api/lichess/daily` | any | | a puzzle from Lichess | 404 |
| `POST /api/reports` | admin | `{ puzzleId, reason, notes }` | the report | 400 |
| `GET /api/reports` | admin | `page`, `pageSize`, `includeDismissed` | `{ reports, total }` | |
| `GET /api/reports/stats` | admin | | total, pending, dismissed, blocked | |
| `PUT /api/reports/:id/dismiss`, `DELETE /api/reports/:id` | admin | | | 400 |

### Weekly exercises

| Method and path | Role | Request | Response | Errors |
|---|---|---|---|---|
| `GET /api/exercises`, `GET /api/exercises/current-week` | admin | | exercises | |
| `POST /api/exercises` | admin | `{ puzzleIds[], filters, name, weekStart }` | the exercise | 400 |
| `GET /api/exercises/:id` | admin, assigned | | the exercise with puzzles | 404 |
| `GET /api/exercises/:id/pdf` | admin, assigned | | PDF | 404 |
| `PUT /api/exercises/:id` | admin | `{ name }` | the exercise | 400, 404 |
| `DELETE /api/exercises/:id` | admin | | | 400 |
| `POST /api/exercises/:id/assign` | admin | `{ studentIds[] }` | `{ assigned, errors }` | 400 |
| `GET /api/exercises/:id/assignments` | admin | | assignments with student name | |

### Work of one student on one exercise

`:id` is the assignment. "own" is the student it belongs to. An unknown assignment answers 404, or 400 when an admin changes it.

| Method and path | Role | Request | Response | Errors |
|---|---|---|---|---|
| `GET /api/student-exercises/:id` | admin, own | | the assignment | |
| `PUT /api/student-exercises/:id/attempt` | admin, own | `{ puzzleResults, puzzleHints, puzzleWrongs }`; empty places for unchanged puzzles; a sent `score` is ignored | the assignment as stored | 400 format, graded or closed |
| `PUT /api/student-exercises/:id/finalize` | admin | | the assignment | 400 already graded |
| `PUT /api/student-exercises/:id/grade` | admin | `{ score, notes, puzzleResults }`; `score` required, replaced when marks are sent | the assignment | 400 |
| `PUT /api/student-exercises/:id/mark-final` | admin | | the assignment | 400 |
| `PUT /api/student-exercises/:id/reset-score` | admin | | the assignment | 400 |
| `POST /api/student-exercises/:id/upload` | admin, own | PDF file | the assignment | 400 |
| `GET /api/student-exercises/:id/download` | admin, own | | PDF | 404 |
| `PUT /api/student-exercises/:id/notes` | admin, own | `{ notes }` | the assignment | 400 |

### Courses, lessons and files

| Method and path | Role | Request | Response | Errors |
|---|---|---|---|---|
| `GET /api/courses`, `GET /api/courses/:id` | admin | | courses | 404 |
| `POST /api/courses`, `PUT /api/courses/:id` | admin | `{ title, description, skill_level, thumbnail_url }` | the course | 400, 404 |
| `DELETE /api/courses/:id` | admin | | | 404 |
| `GET /api/courses/:id/preview` | admin | | the course as a student gets it | 404 |
| `GET /api/courses/:id/lessons`, `POST /api/courses/:id/lessons` | admin | `{ title }` | lessons | 400 |
| `GET /api/courses/:id/assignments`, `POST /api/courses/:id/assign` | admin | `{ studentIds[] }` | assignments | 400 |
| `DELETE /api/courses/:id/assignments/:studentId` | admin | | | |
| `PUT /api/lessons/:id`, `DELETE /api/lessons/:id` | admin | title, description | the lesson | 400, 404 |
| `PUT /api/lessons/:id/reorder` | admin | `{ orderedIds[] }` | | 400 |
| `GET /api/lessons/:id/content`, `POST /api/lessons/:id/content` | admin | `{ content_type, title }` | items | 400 |
| `PUT /api/content/:id`, `DELETE /api/content/:id` | admin | fields of the item | the item | 400, 404 |
| `POST /api/file-uploads` | admin | `{ kind, name, type, size }` | `{ id, url, headers }`, valid for 1 hour | 400 |
| `POST /api/content/files`, `POST /api/videos` | admin | `{ id }` of the finished upload | the file or video | 400 |
| `POST /api/content/upload`, `POST /api/videos/upload` | admin | file in the request; older way | the file or video | 400 |
| `GET /api/videos`, `GET /api/videos/folders` | admin | `folder`, `q`, `limit`, `offset` | videos, folders | |
| `PUT /api/videos/:id`, `DELETE /api/videos/:id` | admin | title, description, folder | the video | 400, 404 |
| `GET /uploads/:folder/:filename` | link with key | | the file | 403 |

### Courses of the student

All need an account with a student record: 403 "Student account required"; a course or item that is not assigned: 403.

| Method and path | Request | Response |
|---|---|---|
| `GET /api/my/courses`, `GET /api/my/courses/:id` | | courses with progress; one course with items and signed file links |
| `PUT /api/my/content/:id/complete` | `{ puzzle_result }` optional | `{ success, xp_earned, new_badges }` |
| `PUT /api/my/content/:id/reset` | | `{ success }` |
| `GET /api/my/gamification` | | XP, streak, badges |

### Game analysis

Every signed-in user, own games only; an admin all games.

| Method and path | Request | Response | Errors |
|---|---|---|---|
| `POST /api/game-analyses` | `{ pgn }` | the games, 201 | 400 |
| `POST /api/game-analyses/upload` | `.pgn` files | the games, 201 | 400 |
| `GET /api/game-analyses` | `limit`, `offset` | games without analysis | |
| `GET /api/game-analyses/:id`, `DELETE /api/game-analyses/:id` | | the game with PGN and analysis | 404 |
| `PUT /api/game-analyses/:id/analysis` | `{ analysis, accuracyWhite, accuracyBlack, engine, depth }` | the game | 400, 404 |

`GET /health` answers without sign-in whether the server is up.

## 5. Data Models

Ids are text unless noted; times are ISO text. The migrations in `packages/server/src/database/migrations/` are the source of truth.

| Table | Fields besides `id` and times | Constraints |
|-------|-------------------------------|-------------|
| `users` | username, password_hash, role, student_id, display_name, avatar, token_version | username and student_id unique; role admin or student |
| `students` | name, email, skill_level, notes | name required |
| `puzzles` | fen, moves (UCI), rating, rating_deviation, popularity, nb_plays, themes, game_url, opening_tags, source | |
| `categories`, `themes` | names, icon, order; themes also lichess_tag, puzzle_count | lichess_tag unique |
| `puzzle_reports` | puzzle_id, reason, notes, dismissed | |
| `puzzle_modifications` | puzzle_id (key), blocked, modified_fen | one row per puzzle |
| `weekly_exercises` | week_start, week_end, name, puzzle_ids, filters, avg_rating | |
| `student_exercises` | see below | one row per student and exercise |
| `courses` | title, description, thumbnail_url, skill_level | beginner, intermediate or advanced |
| `lessons` | course_id, order_index, title, description | |
| `lesson_content` | lesson_id, order_index, content_type, title, description, video_url, file_path, file_size, duration_min, puzzle fields, puzzle_challenges, quiz_data, xp_reward | type video, pdf, puzzle or quiz |
| `course_assignments` | course_id, student_id, assigned_at | one row per course and student |
| `lesson_progress` | student_id, content_id, completed, puzzle_result, completed_at, xp_earned | one row per student and item |
| `student_gamification` | student_id (key), total_xp, current_streak, longest_streak, last_activity_date, badges | |
| `videos` | title, description, file_path, file_size, duration_seconds, mime_type, folder | |
| `game_analyses` | owner_user_id, title, white, black, result, eco, pgn, status, engine, depth, accuracy_white, accuracy_black, analysis_json | status pending or done |
| `stored_files` | key, deleted_at | |

### `student_exercises`

| Field | Type | Meaning |
|-------|------|---------|
| student_id, exercise_id | text | whose work on what |
| status | text | `assigned`, `submitted` or `graded` |
| score | number, quarters allowed | points so far; the final score once graded |
| total_puzzles | whole number | highest possible score |
| puzzle_results | text, one place per puzzle: `1` solved, `0` wrong, empty open | for example `1,0,,` |
| puzzle_hints | text, one place per puzzle: `0` none, `1` hint, `2` solution opened | for example `1,0,0,0` |
| puzzle_wrongs | text, one place per puzzle: wrong moves before it was settled; empty in rows from before 2026-12-30 | for example `0,3,0,0` |
| is_final | 0 or 1 | closed for the student |
| notes, answer_pdf_path, assigned_at, graded_at | text | |

**Relationships**: student → user (1:0..1); student ↔ weekly exercise through `student_exercises`; course → lesson → item (1:N); student ↔ course through `course_assignments`; student → `lesson_progress` (1:N). Deleting a student, exercise, course or lesson deletes what depends on it.

## 6. Business Rules & Validations

| ID | Rule | Applies To | Enforcement |
|----|------|-----------|-------------|
| BR-001 | An access token is valid for 15 minutes, a refresh token for 7 days; a changed password or deleted account ends refresh tokens | ACC | Server |
| BR-002 | A password has at least 8 characters with an upper-case letter, a lower-case letter and a number | ACC | Server |
| BR-003 | Sign-in is limited within 15 minutes: 10 failures per address and username, 100 per address, 100 per username. Checks of the current password count too | ACC | Server |
| BR-004 | A username has 3 to 50 letters, digits, `_` or `-` and is unique | ACC | Server |
| BR-005 | A student account is linked to exactly one student record, and a record has at most one account; an admin account has none | ACC | Server |
| BR-006 | The account `admin` cannot be deleted; nobody changes their own password under User management | ACC | Server |
| BR-007 | A student record needs a name; the email must be valid; the level is beginner, intermediate or advanced | STU | Server |
| BR-008 | A created puzzle needs a valid position and a solution whose moves are all legal; the rating is 500 to 3500 | PZL | Both |
| BR-009 | Points per puzzle: solved 1, solved after a hint 0.75, solved after one or more wrong moves 0.5 (with or without a hint), solution opened, wrong or open 0 | WEX, PSL | Both |
| BR-010 | A puzzle is settled when it is solved or its solution is opened. Leaving it after a wrong move keeps it open. A settled puzzle takes no other result and no help from the student | WEX, PSL | Both |
| BR-011 | Recorded help is never taken back; several hints on one puzzle cost the same as one | PSL | Both |
| BR-012 | Every wrong move is counted and saved at once until the puzzle is settled; the number never goes down except by a reset. A checkmate other than the one in the solution is not a wrong move: it solves the puzzle | PSL | Both |
| BR-013 | The server works out the score from results, help and wrong moves; a score sent with an attempt is ignored | WEX, PSL | Server |
| BR-014 | A graded or closed exercise takes no more answers, notes or PDF from the student | WEX | Server |
| BR-015 | Finalizing makes the points so far the final score, counts open puzzles 0, and works once; after a reset it works again | WEX | Server |
| BR-016 | A typed score is between 0 and the number of puzzles in steps of 0.25. Marks per puzzle win over the student's results, but recorded help and wrong moves still count | WEX | Server |
| BR-017 | A reset sets status `assigned` and score 0, clears results, help, wrong moves and `is_final`, and keeps notes and PDF | WEX | Server |
| BR-018 | An answer file is a PDF of up to 10 MB | WEX | Server |
| BR-019 | An item gives its XP (10 unless set) once per student, also after a reset | CRS, PPL | Server |
| BR-020 | The streak grows by one per day with a finished item and starts again after a missed day. Badges: 7 days, 30 days, first course, each course, each lesson whose puzzles are all solved. Badges are stored, but the app does not show them yet and does not send the puzzle result the lesson badge needs | CRS | Server |
| BR-021 | A course or item can be opened only by an assigned student; links to lesson files end after 5 to 6 hours | CRS | Server |
| BR-022 | Lesson files: mp4, pdf, png, jpg, jpeg or webm up to 100 MB. Library videos: mp4, webm or mov up to 500 MB. An unfinished upload is removed after 24 hours | LSN, VID | Server |
| BR-023 | A video address is http, https or a file of the library; notes of an item have at most 10,000 characters | LSN | Server |
| BR-024 | One upload of games has at most 2 MB; of more than 100 games only the first 100 are added | GAM | Server |
| BR-025 | A report has one of the reasons wrong solution, duplicate, broken position or other, and notes of up to 500 characters | PZL | Server |
| BR-026 | A photo is stored as JPEG of up to 64 KB; a display name has visible characters, or is empty to remove it | ACC | Server |

## 7. Non-Functional Requirements

| Category | Requirement | Target |
|----------|------------|--------|
| Security | Passwords are stored as bcrypt hashes | 10 rounds |
| Security | Roles and ownership are checked on the server for every request that needs them | 401 or 403, tests per route |
| Security | Responses carry protective headers; production uses HTTPS only | `nosniff`, `SAMEORIGIN`, `Strict-Transport-Security` |
| Reliability | Answers survive a lost connection | no answer lost that the browser stored |
| Reliability | Answers saved at the same moment from two tabs are all kept | server test `puzzle-scoring.test.js` |
| Availability | A deploy lets running requests finish | stop on SIGTERM; `/health` for the platform |
| Recoverability | Database and files are backed up daily; a deleted file can be restored | 30 days for files |
| Portability | The same server code runs on SQLite and Postgres | shared tests on both |
| Usability | Phone layout below 768 px | form text at least 16 px, touch targets at least 44 px |
| Performance | Puzzles load from an index; a request asks for a limited number | at most 20 puzzles per request |
