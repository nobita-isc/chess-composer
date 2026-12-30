# Codebase Summary

Chess Composer is a **monorepo** with 2 npm workspaces (client & server), ~16K LOC total. Client is Vanilla JS SPA (Vite). Server is Node.js REST API (Hono). Both share chess.js dependency.

**Last Updated**: 2026-06-28 (includes game analysis with client-side Stockfish WASM engine)

## Directory Structure

```
chess_composer/
├── packages/
│   ├── client/                  # SPA (port 3000)
│   │   ├── src/
│   │   │   ├── index.js         # Entry point, routing
│   │   │   ├── api/
│   │   │   │   └── ApiClient.js # HTTP client (8 API sections)
│   │   │   ├── auth/            # JWT, login, user management
│   │   │   ├── core/            # Chess logic, routing
│   │   │   ├── data/            # Sample puzzles (fallback)
│   │   │   ├── exercises/       # Puzzle solver, grading, PDF
│   │   │   ├── lessons/         # Chess lessons platform (courses, puzzles, player)
│   │   │   ├── puzzles/         # Generation, creation, validation
│   │   │   ├── reports/         # Admin panel, reporting
│   │   │   ├── views/           # GenerateView, StudentDashboard
│   │   │   └── public/          # Static HTML, CSS
│   │   ├── package.json         # chess.js, chessground
│   │   └── vite.config.js       # Vite config, /api proxy
│   │
│   └── server/                  # REST API (port 3001)
│       ├── src/
│       │   ├── index.js         # Hono app, middleware, migrations
│       │   ├── auth/            # JWT generation, verification
│       │   ├── database/        # SQLite wrapper, loader, generator
│       │   ├── exercises/       # Exercise CRUD, PDF generation
│       │   ├── lessons/         # CourseRepository, lessons platform logic
│       │   ├── middleware/      # Auth, role checking
│       │   ├── puzzles/         # Puzzle generation, validation
│       │   ├── reports/         # Reporting system, blocking
│       │   ├── routes/          # 11 route modules (API endpoints)
│       │   ├── shared/          # Move converter, utilities
│       │   ├── students/        # Student CRUD
│       │   └── users/           # User management, auth
│       ├── data/                # SQLite database (puzzles.db)
│       ├── package.json         # Hono, better-sqlite3, pdfkit
│       └── src/database/migrations/  # Schema migrations
│
├── docker/                      # Production images: web (Caddy with the client) and api (server)
│
├── scripts/                     # Build utilities
│   └── build-sqlite-db-optimized.js  # CSV→SQLite pipeline
│
├── docs/                        # Documentation
├── package.json                 # Monorepo config (workspaces)
└── README.md                    # Project overview
```

## Client Architecture (~13,000+ LOC, 40+ files)

### Entry Point: `src/index.js` (211 LOC)
- Role-based routing dispatcher
- Creates views: GenerateView (admin), StudentDashboard (student), LoginView
- Initializes API client, auth manager
- Handles route guards and navigation

### API Client: `src/api/ApiClient.js` (534 LOC)
- Single HTTP client for all backend communication
- 8 API sections:
  - `puzzles/*` - Generate, custom create
  - `lichess/*` - Lichess API proxy
  - `themes/*` - List themes
  - `reports/*` - Puzzle reporting
  - `students/*` - Student management
  - `exercises/*` - Weekly exercises
  - `student-exercises/*` - Grading
  - `users/*` - User management
- Auto-refresh tokens on 401
- Standard response format: `{ success, data, error }`

### Auth Module: `src/auth/` (3 files)
- **AuthManager.js** - JWT token management, login/logout
- **profile/** - My profile page; `my-profile.js` loads the own profile once for the page and the app frame, `avatar-image.js` makes the 256 x 256 JPEG
- **jwt-decode.js** - Parse JWT payload (no external dependency)
- **LoginView.js** - Login UI, credential handling

### Core Module: `src/core/` (3 files)
- **HashRouter.js** - Hash-based SPA routing (#/generate, #/student, etc.)
- **routeConfig.js** - Route definitions with guards (requireAdmin, requireStudent)
- **ChessEngineV2.js** - Stockfish integration (optional)

### Shared parts: `src/shared/`
Buttons, tables, dialogs, menus, toasts, icons and boards used by every screen. See `docs/design/design-system.md`.

### Student Module: `src/student/`
- **exercises-page.js**, **performance-page.js** - the student's pages; the shell is `src/auth/StudentDashboard.js`
- **open-exercise.js** - opens an exercise, continues from saved answers, queues answers while offline
- **solve-progress.js** - results and help per puzzle; each counts once; only changes are sent, and the server's answer wins
- **puzzle-points.js** - points of a puzzle, the same rule as on the server
- **performance-stats.js** - score by week, trend and average

### Exercises Module: `src/exercises/`
Exercise management, puzzle solving, grading and printing.

- **ExercisePanel.js** - page with three tabs: `weekly-exercises-tab.js`, `students-tab.js`, `performance-tab.js`
- **ExercisePuzzleViewer.js** - puzzle screen for solving, reviewing and grading (one or several students, keys C and X); its markup is in `solve-screen.js`
- **exercise-assignments-dialog.js** - who has the exercise, with grading, closing and reset actions
- **exercise-results-dialog.js** - one student's puzzles with points, and "Finalize score"
- **CreateExerciseDialog.js**, **StudentDialog.js**, **GradeDialog.js**, **assign-exercise-dialog.js**, **student-performance-dialog.js**
- **PrintPreview.js** - printed puzzles and solutions, a page of its own

### Lessons Module: `src/lessons/` (~20 files, ~4,000 LOC)

Chess lessons platform — 3-pane workspace for course/lesson/content CRUD, inline editors, puzzle composer, and student player with rich markdown descriptions.

**Key components (2026-05-04)**

**Video Library (Admin)**
- **video-manager-page.js** - Upload, organize, search, copy URLs for mp4/webm/mov (max 500MB)
- `video-picker-dialog.js` picks a library video for a lesson
- Auto-detect YouTube URLs for iframe embed vs. `<video>` tag rendering

**Admin Course Management (3-Pane Workspace)**
- **CourseManagementPage.js** (~600 LOC) - Main coordinator: loads 3-pane layout, manages state
- **course-list-pane.js** (~150 LOC) - LEFT: Courses table, create/delete, selection tracking
- **lesson-list-pane.js** (~150 LOC) - CENTER: Lessons table, create/delete, selection tracking
- **lesson-editor-pane.js** (~200 LOC) - RIGHT: Main content editor (lesson meta + content list)
- **course-mgmt-dialogs.js** (~100 LOC) - Create course/lesson modals
- **lesson-content-list.js** - Content items with drag and arrow-key order; each row and its editor is `lesson-content-item.js`
- **lesson-content-upload-dialog.js** (~150 LOC) - File upload for video/PDF

**Shared Utilities (Workspace Support)**
- **shared/debounce.js** (~30 LOC) - Debounce function for auto-save patterns
- **shared/selection-store.js** (~80 LOC) - URL hash + localStorage state persistence
- **shared/video-url-resolver.js** (~50 LOC) - YouTube embed vs. video tag auto-detection

**Student-Facing Components**
- **lesson-player.js** - Student lesson player: course contents, video, PDF, quiz (`lesson-quiz.js`), puzzle and notes; markup in `lesson-player-view.js`
- **lesson-puzzle-player.js** - Puzzle solving inside a lesson, with per-move hints and automatic replies
- **puzzle-composer.js** (580 LOC) - Full-screen admin puzzle composer: board preview, per-move hint editor, multi-puzzle batch creation, move validation, description field
- **student-courses-page.js** (164 LOC) - Student course listing and assignment view

**State Management & Persistence**
- URL hash: `#/courses/{courseId}/lessons/{lessonId}/content/{contentId}`
- localStorage backup: selection state
- Scroll position: restored per content item after puzzle composer round-trips

**Inline Editing Features**
- Lesson title/description: Debounced auto-save (500ms delay)
- Content item fields: Auto-save on blur
- Video URLs: Now editable (was previously immutable)
- Description fields: Markdown editor integration for all content types

**puzzle_challenges architecture**: Multiple puzzles stored as a JSON array in one `lesson_content` row. Each challenge object: `puzzle_fen`, `puzzle_moves`, `puzzle_instruction`, `puzzle_hints[]`, `puzzle_video_url`, `description`, `xp_reward`. Student must solve ALL challenges before the item marks complete.

### Puzzles Module: `src/puzzles/` (4 files, ~1,200 LOC)
- **CreatePuzzleDialog.js** (785 LOC) - Custom puzzle creation form
  - Could split: FENInput, MovesInput, ValidationDisplay
- **puzzleGeneration.js** - Client-side puzzle utilities
- **staticBoard.js** - Non-interactive board display
- **validation/PuzzleValidator.js** - Input validation

### Analysis Module: `src/analysis/` (~5-6 files, ~1,500+ LOC)

Client-side Stockfish WASM engine + analysis pipeline for game PGN analysis.

**Key components (2026-06-28)**
- **stockfish-engine.js** (~150 LOC) - Async UCI wrapper for Stockfish WASM Web Worker
  - `init()`, `analyze(fen, depth)`, `setOption()`, `stop()`, `quit()`
  - Event-driven (resolves on `bestmove`), command queueing, single analysis at a time
- **game-analysis-pipeline.js** (~200 LOC) - Sequential batch analysis orchestrator
  - Iterates games & positions, calls engine, tracks progress, cancelable
- **move-classifier.js** (~250 LOC) - Chess.com-style 10-category classification
  - Lichess win% formula: `Win% = 50 + 50·(2/(1+exp(-0.00368208·cp)) − 1)`
  - Accuracy%: `103.1668·exp(-0.04354·ΔWin%) − 3.1669`
  - Categories: Brilliant/Great/Best/Excellent/Good/Book/Inaccuracy/Mistake/Miss/Blunder
- **key-moments-detector.js** (~100 LOC) - Identifies critical positions & eval swings
- **game-review-ui.js** (~400 LOC) - Chess.com-like review interface
  - Chessground board + best-move arrow, classified move list, win% eval graph, accuracy panel, keyboard nav

**Architecture**
- Stockfish vendored to `packages/client/public/stockfish/` (lite, single-threaded, ~7MB WASM)
- Web Worker spawned by stockfish-engine.js (no UI blocking)
- One shared engine instance for batch analysis (sequential queue)
- Review screen (`analysis-review.js`): evaluation bar (`eval-bar.js`), the user's own lines (`review-lines.js`, kept in memory only), engine ratings for them (`position-evaluator.js`)
- `move-explanation-vi.js` explains a move that lost 5 points or more of the win chance, with the opponent's reply; it states only what the stored line shows
- `saved-analysis.js` brings analyses saved by earlier versions up to date when they are opened
- Configurable depth (14-16), configurable MultiPV for top-N moves

### Reports Module: `src/reports/` (3 files)
- **AdminPanel.js** (678 LOC) - Admin dashboard
  - Could split: StatsPanel, ReportsList, UserManagement
- **ReportDialog.js** - Report submission/viewing
- **constants.js** - Report reasons, categories

### Views Module: `src/views/` (1 file)
- **GenerateView.js** (~683 LOC) - Puzzle generation UI
  - Could split: ThemeSelector, FilterPanel, PuzzleGrid, GenerateButton

## Server Architecture (~5,400+ LOC, 35+ files)

### Entry Point: `src/index.js` (126 LOC)
- Hono app initialization
- Middleware registration (auth, role checking, CORS)
- Database initialization
- Migration runner
- Route registration (8 modules)
- Server startup on port 3001

### Database Layer: `src/database/` (4 files, ~760 LOC)

**SqliteDatabase.js** (209 LOC)
- better-sqlite3 wrapper
- Database initialization, schema verification
- In-memory theme index (`Map<theme, puzzles[]>`)
- Query helpers (prepared statements)
- Indices for fast lookups

**DatabaseLoader.js** (209 LOC)
- CSV parsing and loading
- Theme filtering
- Rating/popularity filtering
- Fisher-Yates random sampling
- Fallback puzzles if database unavailable

**DatabaseGenerator.js** (337 LOC)
- Theme-to-Lichess tag mapping (90+ themes)
- Criteria relaxation (if no puzzles found)
- UCI→SAN move conversion
- Rating range filtering
- Caching of generated sets

**12 Migrations** (`migrations/001-013.js`)
- 001: Add source field to puzzles
- 002: Add exercise tables
- 003: Add puzzle_results table
- 004: Add users auth table
- 005: Add puzzle_hints field
- 006: Add is_final flag
- 007: Chess lessons platform tables (courses, lessons, lesson_content, course_assignments, lesson_progress, student_gamification)
- 008: Puzzle composer fields (puzzle_instruction, puzzle_hints, puzzle_video_url) on lesson_content
- 009: puzzle_challenges column on lesson_content (multi-puzzle JSON array)
- 010: Add avg_rating column (if used by grading)
- 011: Add description column on lesson_content (rich markdown descriptions)
- 012: Add videos table (video library)
- 013: Add game_analyses table (game analysis with cached engine results)

### Auth Module: `src/auth/` (7 files)
- **AuthService.js** - JWT generation/verification, bcrypt hashing
  - Access token: 15min, refresh token: 7d
  - Password: 10-round bcrypt
- **login-attempts.js**, **client-address.js**, **known-browser.js** - limits on failed logins
- **auth-secret.js** - the secret behind login tokens and file links

### Analysis Module: `src/analysis/` (2 files, ~150 LOC)

Server-side support for game analysis (dumb storage, client does engine work).

- **game-analysis-repository.js** (~100 LOC) - CRUD for game_analyses table, ownership scoping
- **pgn-header-parser.js** (~50 LOC) - Split multi-game PGN, extract headers (white, black, result, ECO) via chess.js

### Routes Module: `src/routes/` (13 files, ~1,500+ LOC)
Each route module registers endpoints for a domain.

**auth.js** - POST /api/auth/login, /refresh, /me; PUT /api/auth/password
**puzzles.js** - POST /api/puzzles/generate, POST /custom, GET /stats, PUT /:id/block, PUT /:id/unblock, PUT /:id/fen
**themes.js** - GET /api/themes/list, /categories, /stats
**exercises.js** - CRUD weekly exercises, PUT /:id (rename), GET /export (PDF)
**student-exercises.js** - POST /grade, /upload-pdf, GET /list, PUT /:id/* (status updates)
**students.js** - CRUD students
**reports.js** - POST /submit, GET /list, PATCH /dismiss, /stats
**users.js** - User management (admin only)

**profile.js** - Own display name and photo (`users.display_name`, `users.avatar`: a JPEG of at most 64 KB as data URL)
**lesson-files.js** - GET /uploads/videos/*, /uploads/courses/*, only with a signed link (`lessons/file-links.js`)
**lichess.js** - Proxy Lichess API (reference puzzles)
**courses.js** - CRUD courses, lessons; GET /api/courses, /api/courses/:id, assignments (admin only); DELETE /:id/assignments/:studentId takes a course away from a student and keeps the progress
**lesson-content.js** - CRUD lesson_content items; file upload (video/PDF 100MB max); /api/my/* for students: assigned courses only, fields in `lessons/student-course-view.js`. Completing an item gives its XP once per student: a reset clears `completed` and keeps the `lesson_progress` row
**game-analyses.js** - CRUD game analyses; PGN paste/upload (single or multi-game); analysis caching

### Middleware: `src/middleware/` (2 files)
- **authMiddleware.js** - JWT verification, token refresh
- **roleMiddleware.js** - Role-based access control (requireAdmin, etc.)

### Services & Repositories: `src/*` (9+ files)
Domain-specific business logic following repository pattern.

**Auth**: AuthService
**Users**: UserService, UserRepository
**Puzzles**: PuzzleCreationService, PuzzleRepository, PuzzleValidator
**Exercises**: ExerciseService, ExerciseRepository

**Points of a weekly exercise** (`exercises/puzzle-points.js`): solved 1, solved after a hint 0.75, solved after a wrong move 0.5, solution opened or wrong 0. `student_exercises.puzzle_results` holds 1, 0 or nothing per puzzle, `puzzle_hints` 0 none, 1 hint, 2 solution, `puzzle_wrongs` the number of wrong moves until it was settled (migration 019). A puzzle with a result is settled: later saves of the student do not change it. The server works out the score; `PUT /:id/finalize` makes it the grade.
**Students**: StudentRepository
**Reports**: PuzzleReportManager
**Lessons**: CourseRepository (courses, lessons, lesson_content, assignments, progress, gamification)

### Shared Module: `src/shared/` (3 files)
- **MoveConverter.js** - SAN↔UCI conversion for move display
- **markdown-editor.js** (~120 LOC) - Split-pane markdown editor with live preview, toolbar buttons
- **content-download-helper.js** (~180 LOC) - Export descriptions as styled HTML or markdown, includes print-friendly CSS

### PDF Generation: `src/exercises/PdfGenerator.js`
- pdfkit-based exercise and gradesheet generation
- Custom fonts, layouts, chess board rendering
- <2 second generation time for typical exercises

## Database Schema

```sql
-- Puzzles (from Lichess CSV)
puzzles (
  id TEXT PRIMARY KEY,
  fen TEXT,
  moves TEXT,          -- UCI format
  rating INTEGER,
  popularity INTEGER,
  themes TEXT,         -- comma-separated
  source TEXT,
  game_url TEXT,
  is_blocked BOOLEAN
)

-- Teacher data
weekly_exercises (
  id INTEGER PRIMARY KEY,
  week_start DATE,
  week_end DATE,
  name TEXT,
  puzzle_ids TEXT,     -- JSON array
  filters JSON,        -- rating range, themes
  created_at TIMESTAMP
)

-- Student data
students (
  id INTEGER PRIMARY KEY,
  name TEXT,
  email TEXT,
  skill_level TEXT,
  notes TEXT,
  created_at TIMESTAMP
)

-- Authentication
users (
  id INTEGER PRIMARY KEY,
  username TEXT UNIQUE,
  password_hash TEXT,
  role TEXT,           -- 'admin' | 'student'
  student_id INTEGER,
  created_at TIMESTAMP
)

-- Assignments & results
student_exercises (
  id INTEGER PRIMARY KEY,
  student_id INTEGER,
  exercise_id INTEGER,
  score REAL,
  total_puzzles INTEGER,
  answer_pdf_path TEXT,
  status TEXT,         -- 'assigned' | 'submitted' | 'graded'
  assigned_at TIMESTAMP,
  graded_at TIMESTAMP,
  notes TEXT
)

puzzle_results (
  id INTEGER PRIMARY KEY,
  student_exercise_id INTEGER,
  puzzle_id TEXT,
  result TEXT,         -- 'correct' | 'incorrect' | 'partial'
  attempt_count INTEGER,
  time_spent_seconds INTEGER
)

-- Reporting
puzzle_reports (
  id INTEGER PRIMARY KEY,
  puzzle_id TEXT,
  reason TEXT,
  notes TEXT,
  dismissed BOOLEAN,
  reported_at TIMESTAMP
)

puzzle_modifications (
  puzzle_id TEXT PRIMARY KEY,
  blocked BOOLEAN,
  modified_fen TEXT,
  modified_at TIMESTAMP
)

-- Lessons platform (migration 007-009)
courses (
  id TEXT PRIMARY KEY,
  title TEXT,
  description TEXT,
  thumbnail_url TEXT,
  skill_level TEXT,          -- 'beginner' | 'intermediate' | 'advanced'
  created_at TEXT,
  updated_at TEXT
)

lessons (
  id TEXT PRIMARY KEY,
  course_id TEXT,
  order_index INTEGER,
  title TEXT,
  description TEXT,
  created_at TEXT
)

lesson_content (
  id TEXT PRIMARY KEY,
  lesson_id TEXT,
  order_index INTEGER,
  content_type TEXT,         -- 'video' | 'pdf' | 'puzzle' | 'quiz'
  title TEXT,
  video_url TEXT,
  file_path TEXT,
  file_size INTEGER,
  duration_min INTEGER,
  puzzle_id TEXT,
  puzzle_fen TEXT,
  puzzle_moves TEXT,
  quiz_data TEXT,            -- JSON
  xp_reward INTEGER,
  puzzle_instruction TEXT,   -- migration 008
  puzzle_hints TEXT,         -- JSON: per-move hints (student/computer roles) — migration 008
  puzzle_video_url TEXT,     -- migration 008
  puzzle_challenges TEXT,    -- JSON array of challenge objects — migration 009
  description TEXT,          -- migration 011: markdown content descriptions for students
  created_at TEXT
)

course_assignments (
  id TEXT PRIMARY KEY,
  course_id TEXT,
  student_id TEXT,
  assigned_at TEXT
)

lesson_progress (
  id TEXT PRIMARY KEY,
  student_id TEXT,
  content_id TEXT,
  completed INTEGER,
  puzzle_result TEXT,
  completed_at TEXT,
  xp_earned INTEGER
)

student_gamification (
  student_id TEXT PRIMARY KEY,
  total_xp INTEGER,
  current_streak INTEGER,
  longest_streak INTEGER,
  last_activity_date TEXT,
  badges TEXT              -- JSON array
)

-- Video library (2026-05-04)
videos (
  id TEXT PRIMARY KEY,
  title TEXT,
  file_path TEXT,          -- relative path: /uploads/videos/...
  file_size INTEGER,
  duration_min INTEGER,
  mime_type TEXT,          -- video/mp4, video/webm, etc.
  folder TEXT,             -- flat path-string for organization
  uploaded_at TEXT,
  uploaded_by TEXT         -- admin user ID
)

-- Game analysis (2026-06-28)
game_analyses (
  id TEXT PRIMARY KEY,
  owner_user_id TEXT,      -- Student or admin owner
  title TEXT,              -- From PGN headers (e.g., "White vs Black")
  white TEXT,              -- Player name
  black TEXT,
  result TEXT,             -- '1-0', '0-1', '1/2-1/2'
  eco TEXT,                -- ECO code
  pgn TEXT NOT NULL,       -- Full PGN with all moves/comments
  status TEXT DEFAULT 'pending',  -- 'pending' | 'analyzing' | 'done'
  engine TEXT,             -- Stockfish version
  depth INTEGER,           -- Analysis depth (14-16 typical)
  accuracy_white REAL,     -- Accuracy percentage 0-100
  accuracy_black REAL,
  analysis_json TEXT,      -- Per-move classifications, eval, key moments
  created_at TEXT,
  updated_at TEXT
)
```

## Build Pipeline

**scripts/build-sqlite-db-optimized.js**
- Reads Lichess CSV (3.5M rows)
- 10K row batch inserts for speed
- Creates indices on fen, rating, themes
- WAL mode for faster writes
- Theme→puzzles map for memory index
- Outputs: `packages/server/data/puzzles.db` (~1.5GB)

**Build variants:**
- `npm run build:db` - Full Lichess database
- `npm run build:db:test` - 1,000 puzzles for testing

## Key Design Patterns

| Pattern | Usage | Example |
|---------|-------|---------|
| Repository | Data access abstraction | PuzzleRepository, UserRepository |
| Service | Business logic | PuzzleCreationService, ExerciseService |
| Middleware | HTTP concerns | authMiddleware, roleMiddleware |
| Modal | UI state management | GradeDialog, CreateExerciseDialog |
| Closure | Client-side state | App object encapsulation |
| In-memory cache | Theme index | `Map<theme, puzzles[]>` |
| Fisher-Yates | Random sampling | Puzzle selection |
| Column allowlist | Safe dynamic UPDATE | CourseRepository.updateContent() |

## Code Quality

| Aspect | Status |
|--------|--------|
| Immutability | ✅ No mutations in updates |
| File size | 🟡 Some files >200 LOC (marked above) |
| Error handling | ✅ Try-catch, user-friendly messages |
| Input validation | ✅ Zod schemas on API inputs |
| Security | ✅ No hardcoded secrets, parameterized queries |
| Testing | ✅ **3-layer: Unit (Vitest), Widget (jsdom), E2E (Playwright) — 62 widget tests (95% coverage)** |
| Documentation | ✅ JSDoc comments, clear naming |
| Dependencies | ✅ Minimal, production-ready packages |

## Test Infrastructure (2026-05-04)

| Component | Type | Coverage | Count |
|-----------|------|----------|-------|
| **Board widget** | Unit + jsdom | 95% | 62 tests |
| **Puzzle solving** | E2E | Full flow | 11 passing specs |
| **Puzzle play** | E2E | Full flow | 9 passing specs |
| **Lesson content** | Integration | Routes + DB | 12 tests |
| **Smoke tests** | E2E | Critical paths | Multiple |
| **Total** | - | - | **620+ tests** |

**Test Utilities:**
- `seed-test-db.js` — WAL-safe SQLite clone (puzzles-e2e.db)
- `sign-test-token.js` — JWT test token generation
- `seed-test-users.js` — Test user seeding
- E2E helpers — board-actions, api-assertions, seed-exercise, seed-lesson
- Auth fixture — Token-based login automation

## Technology Summary

| Layer | Technology | Version | Purpose |
|-------|-----------|---------|---------|
| **Client** | Vanilla JS | ES6+ | Main UI logic |
| **Client** | Vite | 5.4.11 | Dev server, build |
| **Client** | chess.js | 1.0.0-beta.8 | Move validation, FEN parsing |
| **Client** | Chessground | 9.2.1 | Interactive board rendering |
| **Server** | Hono | 4.6.18 | REST framework |
| **Server** | better-sqlite3 | 11.0.0 | Database (sync) |
| **Server** | bcrypt | 6.0.0 | Password hashing |
| **Server** | jsonwebtoken | 9.0.3 | JWT tokens |
| **Server** | pdfkit | 0.15.0 | PDF generation |
| **Client** | marked | (latest) | Markdown parsing (~5KB gz) |
| **Build** | Node.js | 22+ | Runtime |
| **Monorepo** | npm workspaces | - | Package management |

## External Data

**Lichess Database** (~3.5M puzzles)
- Not included in repo (external download)
- CSV format: PuzzleId, FEN, Moves, Rating, Themes, etc.
- Downloaded via `npm run build:db`
- ~1.5GB SQLite after processing

## Performance Notes

- Puzzle generation: <1s for 50 puzzles (in-memory theme index)
- PDF generation: <2s per exercise (pdfkit)
- Database query: <100ms typical (SQLite indices)
- Client renders: <100ms (Vanilla JS, no virtual DOM overhead)
- Memory footprint: ~500MB (theme index + in-memory cache)
- Inline grading: instant (no server roundtrip until save)

## Recent Changes (2026-06-28)

**New: Game Analysis with Client-Side Stockfish WASM Engine**
- stockfish-engine.js: Async UCI wrapper for Stockfish WASM Web Worker
- game-analysis-pipeline.js: Sequential batch analysis orchestrator
- move-classifier.js: Chess.com-style 10-category classification with Lichess math
- key-moments-detector.js: Critical position & eval swing detection
- game-review-ui.js: Chess.com-like review interface (board + eval graph + summary)
- pgn-header-parser.js (server): Split multi-game PGN, extract headers
- game-analysis-repository.js (server): CRUD for game_analyses table with ownership scoping
- /api/game-analyses routes: POST (paste/upload PGN), GET (list/detail), PUT (persist analysis), DELETE
- Migration 013: game_analyses table with owner_user_id, title, white, black, result, eco, pgn, status, engine, depth, accuracy_white, accuracy_black, analysis_json
- Stockfish vendor: Lite single-threaded WASM bundled to packages/client/public/stockfish/
- scripts/fetch-stockfish.mjs: One-shot vendor script with CDN fallback

**Previous (2026-05-04): Video Library, Markdown Descriptions, Lesson Preview**
- video-library-page.js (admin): upload mp4/webm/mov (max 500MB), folder organization, copy URL, search
- /api/videos/* routes: admin-only CRUD for library management
- shared/video-url-resolver.js: auto-detect YouTube embeds (iframe) vs. raw video (`<video>` tag)
- lesson-meta-editor.js: Edit/Preview tabs for markdown descriptions, manual Save button
- content-item-video.js: picker for library videos or external URLs
- lesson-player.js: startLessonId param for preview launching
- Migration N/A: videos table added (no schema changes to existing content)

**Previous (2026-05-03): Playwright E2E Tests + Board Widget Unit Tests**
- E2E infra: Playwright (Chromium), headless + headed modes
- E2E specs: puzzle-solving (11 pass), puzzle-play (9 pass), smoke tests
- Board widget tests: 62 tests, 95% coverage on interactive puzzle board
- DB isolation: WAL-safe SQLite clone via seed-test-db.js (puzzles-e2e.db)
- Auth helpers: sign-test-token.js, seed-test-users.js, auth-fixture.js
- Vitest workspace: jsdom project for opt-in DOM tests

**New: Course Management UX Overhaul (3-Pane Workspace)**
- CourseManagementPage.js refactored: eliminated stacked modals, introduced 3-pane workspace layout
- course-list-pane.js, lesson-list-pane.js, lesson-editor-pane.js — separate sidebar panes + main editor
- Inline editors (lesson-meta-editor.js, content-item-*.js): Edit title/description/URLs directly in workspace
- Breadcrumb navigation: Shows context path (course → lesson → content)
- Resizable splitters: pane-splitter.js extracted and shared with lesson-player.js
- Selection persistence: URL hash + localStorage for state recovery and scroll restoration
- Debounced auto-save: 500ms delay on lesson metadata changes
- Video URL now editable (previously immutable)
- Deleted: lesson-content-editor.js (functionality refactored into pane-based editors)
- New utilities: shared/debounce.js, shared/selection-store.js, shared/pane-splitter.js

**Previous (2026-04-12): Rich Content Descriptions & Learning Materials**
- markdown-editor.js (120 LOC) — split-pane editor with live preview, toolbar (bold, italic, headers, lists, links)
- content-download-helper.js (180 LOC) — export descriptions as styled HTML or markdown with print-friendly CSS
- lesson-player.js — renders descriptions with proper typography, collapsible panels, Notes sidebar tab
- puzzle-composer.js — added description field to puzzle composer form
- Migration 011 — description TEXT column on lesson_content

**Previous: Chess Lessons Platform & Puzzle Composer Redesign**
- Full lessons platform: courses → lessons → content items (video, PDF, puzzle, quiz)
- Puzzle composer (chess.com-style) with multi-puzzle challenges
- Student puzzle player with interactive solving and timeline feedback
- Gamification: XP rewards, streaks, badges
- File uploads: video/PDF up to 100MB
- migrations 008 & 009: puzzle composer fields and puzzle_challenges JSON array

**Previous: UI Modernization & Polish**
- Inline puzzle grading with C/X keyboard shortcuts
- Exercise rename (PUT /api/exercises/:id)
- Modern UI patterns (ep-table, btn-outline, fixed-position dropdowns)

## Integration Points

- **Lichess**: CSV database (offline)
- **chess.js**: Move validation, FEN parsing (npm)
- **Chessground**: Board UI (npm)
- **pdfkit**: PDF generation (npm)
- **bcrypt**: Password hashing (npm)
- **better-sqlite3**: Database (npm)
- **No external APIs** beyond optional Lichess reference proxy
