# System Architecture

## Overview

Chess Composer is a distributed single-page application (SPA) with a REST API backend. Client and server communicate via JSON over HTTP. Authentication via JWT tokens (stateless).

**Testing Strategy**: 3-layer approach — unit tests (Vitest), widget/DOM tests (Vitest + jsdom), E2E tests (Playwright). See [Testing Guide](./testing-guide.md).

```
┌─────────────────┐                    ┌──────────────────┐
│   Web Browser   │                    │   Lichess CSV    │
│  (SPA, 3000)    │ ◄──────────────►  │   (3.5M puzzles) │
│                 │   HTTP/JSON        │                  │
└─────────────────┘                    └──────────────────┘
        │
        │ Vite proxy /api/*
        │
        ▼
┌──────────────────────────┐
│   Hono REST API (3001)   │
│  ├─ routes/ (8 modules)  │
│  ├─ services/ (logic)    │
│  ├─ middleware/ (auth)   │
│  └─ database/ (SQLite)   │
└──────────────────────────┘
        │
        ▼
┌──────────────────────────┐
│   SQLite Database        │
│  (puzzles.db, ~1.5GB)    │
│  ├─ puzzles (3.5M rows)  │
│  ├─ students             │
│  ├─ users                │
│  ├─ exercises            │
│  ├─ results              │
│  ├─ courses/lessons      │
│  └─ lesson_content       │
└──────────────────────────┘
```

## Client Architecture

### Layers

```
┌──────────────────────────────────┐
│     Views (UI Components)        │  index.js → routes
├──────────────────────────────────┤
│   Auth → JWT Management          │  LoginView, AuthManager
├──────────────────────────────────┤
│   API Client (Single HTTP layer) │  ApiClient.js (534 LOC)
├──────────────────────────────────┤
│   Routing & Navigation           │  HashRouter.js
├──────────────────────────────────┤
│   Puzzle/Exercise Logic          │  Generation, validation
├──────────────────────────────────┤
│   Chess Libraries                │  chess.js, Chessground
└──────────────────────────────────┘
```

### Request Flow (Example: Generate Puzzles)

```
User selects theme & count
       │
       ▼
GenerateView.handleGenerate()
       │
       ▼
ApiClient.generatePuzzles(theme, count)
       │
       ▼
POST /api/puzzles/generate
       │
       ▼
{ success: true, data: [...] }
       │
       ▼
ExercisePanel renders puzzles
```

### Key Modules

| Module | Purpose | LOC | Status |
|--------|---------|-----|--------|
| index.js | Entry point, routing | 211 | ✅ |
| ApiClient.js | HTTP client (all endpoints) | 534 | ✅ |
| AuthManager.js | JWT token management | ~80 | ✅ |
| profile/ | My profile (both roles): photo, display name, password; the name and photo in the app frame | ~230 | ✅ |
| HashRouter.js | SPA routing (#/generate, etc.) | ~100 | ✅ |
| ExercisePanel.js | Exercise management: weekly exercises, students, performance (one file per tab) | 60 | ✅ |
| ExercisePuzzleViewer.js | One puzzle screen for solving, reviewing, grading and trying generated puzzles | ~255 | ✅ |
| student/ | Student pages and saving of solve progress | ~500 | ✅ |
| GradeDialog.js | Grading interface | ~300 | ✅ |
| GenerateView.js | Puzzle generation UI | ~683 | ✅ |
| AdminPanel.js | Admin dashboard (modern UI) | 678 | ✅ |
| **CourseManagementPage.js** | **3-pane workspace: courses \| lessons \| editor** | **~600** | **✅** |
| **course-list-pane.js** | **Courses sidebar with create/delete** | **~150** | **✅ New** |
| **lesson-list-pane.js** | **Lessons sidebar with create/delete** | **~150** | **✅ New** |
| **lesson-editor-pane.js** | **Main content editor pane (video/pdf/quiz/puzzle)** | **~200** | **✅ New** |
| **lesson-content-list.js** | **Editable content items with inline editing** | **~200** | **✅ New** |
| **lesson-content-item.js** | **One content item and its inline editor (video, PDF, quiz, puzzle)** | **~180** | **✅** |
| **lesson-content-upload-dialog.js** | **File upload dialog** | **~150** | **✅ New** |
| lesson-player.js | Student lesson player | ~320 | ✅ |
| lesson-puzzle-player.js | chess.com-style puzzle player (dark theme) | 387 | ✅ |
| puzzle-composer.js | Full-screen admin puzzle composer | 558 | ✅ |
| student-courses-page.js | Student course listing page | 164 | ✅ |
| **shared/debounce.js** | **Debounce function for auto-save** | **~30** | **✅ New** |
| **shared/selection-store.js** | **URL hash + localStorage state persistence** | **~80** | **✅ New** |
| **shared/video-url-resolver.js** | **YouTube embed vs. video tag auto-detect** | **~50** | **✅ New** |

### State Management Pattern

Client uses **closure-based state** (no Redux, simple & sufficient):

```javascript
const appState = {
  puzzles: [],
  currentExercise: null,
  student: null,

  getPuzzles() { return [...this.puzzles] },
  setPuzzles(p) { this.puzzles = p.map(x => ({...x})) },
  // ... other getters/setters
}
```

All state updates via getter/setter functions (immutable).

### Routing

Hash-based SPA routing:
```
#/login              → LoginView
#/generate           → GenerateView (admin)
#/student            → StudentDashboard (student)
#/exercises/:id      → ExercisePanel
#/admin              → AdminPanel (admin)
```

Route guards check user role:
```javascript
const routes = {
  '/generate': { view: GenerateView, guard: requireAdmin },
  '/student': { view: StudentDashboard, guard: requireStudent }
}
```

### API Client Pattern

Single HTTP client wraps all endpoints:

```javascript
class ApiClient {
  // Puzzles API
  async generatePuzzles(theme, count) { }
  async createCustomPuzzle(fen, moves) { }

  // Exercises API
  async createExercise(data) { }
  async gradeExercise(exerciseId, studentId, score) { }

  // Students API
  async getStudents() { }
  async createStudent(data) { }

  // All methods:
  // - Attach JWT token to requests
  // - Auto-refresh on 401
  // - Handle validation errors
  // - Return standardized responses
}
```

Auto-refresh flow:
```
Request with token
       │
       ▼ (401 response)
       │
Refresh token
       │
       ▼ (new access token)
       │
Retry original request
```

## Server Architecture

### Layers

```
┌────────────────────────────────┐
│   HTTP Layer (Hono.js)         │  Request/response handling
├────────────────────────────────┤
│   Route Handlers (8 modules)   │  Endpoints, validation
├────────────────────────────────┤
│   Middleware                   │  Auth, role checking
├────────────────────────────────┤
│   Services (Business Logic)    │  PuzzleService, etc.
├────────────────────────────────┤
│   Repositories (Data Access)   │  PuzzleRepository, etc.
├────────────────────────────────┤
│   Database Layer               │  SQLite wrapper
├────────────────────────────────┤
│   Migrations                   │  Schema management
└────────────────────────────────┘
```

### Request Processing Pipeline

```
Request
   │
   ▼
authMiddleware (verify JWT)
   │
   ▼
roleMiddleware (check admin/student)
   │
   ▼
Route handler (parse input)
   │
   ▼
Input validation (Zod schema)
   │
   ▼
Service layer (business logic)
   │
   ▼
Repository layer (query DB)
   │
   ▼
Database (SQLite)
   │
   ▼
Response formatting
   │
   ▼
Client
```

### Route Modules (12 total)

| Module | Endpoints | Methods | Status |
|--------|-----------|---------|--------|
| auth.js | /api/auth/login, /refresh, /me, /password | POST, GET, PUT | ✅ |
| puzzles.js | /api/puzzles/generate, /custom, /stats, /:id/block, /:id/unblock, /:id/fen | POST, GET, PUT | ✅ |
| themes.js | /api/themes/list, /categories, /stats | GET | ✅ |
| exercises.js | /api/exercises/*, /:id (rename), /export | CRUD + PUT, GET | ✅ |
| student-exercises.js | /api/student-exercises/:id and /:id/attempt, /grade, /finalize, /mark-final, /reset-score, /notes, /upload, /download | POST, GET, PUT | ✅ |
| students.js | /api/students/* | CRUD | ✅ |
| reports.js | /api/reports/submit, /list, /dismiss | POST, GET, PATCH | ✅ |
| users.js | /api/users/* (admin only) | CRUD | ✅ |
| profile.js | /api/profile, /api/profile/avatar (own account only) | GET, PUT, DELETE | ✅ |
| lichess.js | /api/lichess/... | GET (proxy) | ✅ |
| courses.js | /api/courses/*, /api/courses/:id/lessons, assignments | CRUD + course preview, admin only | ✅ |
| lesson-content.js | /api/lessons/:id/content, /api/content/*, file upload (100MB), learning materials; /api/my/* for the student's assigned courses | CRUD + POST upload | ✅ |
| videos.js | /api/videos/* (list, upload, delete, search) | CRUD | ✅ |
| game-analyses.js | /api/game-analyses/* (PGN paste/upload, analysis CRUD) | CRUD + POST upload | ✅ New |

### Service Layer Example

```javascript
class PuzzleService {
  constructor(database, databaseGenerator) {
    this.db = database
    this.generator = databaseGenerator
  }

  async generatePuzzles(theme, count, options) {
    // 1. Validate input
    if (count < 1 || count > 50) throw new Error('Invalid count')

    // 2. Call database generator
    const puzzles = await this.generator.generate(theme, count, options)

    // 3. Format response
    return puzzles.map(p => ({
      fen: p.fen,
      moves: p.moves.split(' '),
      rating: p.rating,
      themes: p.themes.split(',')
    }))
  }
}
```

### Repository Pattern Example

```javascript
class PuzzleRepository {
  constructor(database) {
    this.db = database
  }

  findByTheme(theme, limit) {
    // Use in-memory theme index first
    const puzzles = this.db.getThemeIndex().get(theme) || []
    return puzzles.slice(0, limit)
  }

  findById(id) {
    const stmt = this.db.prepare('SELECT * FROM puzzles WHERE id = ?')
    return stmt.get(id)
  }

  findByRating(minRating, maxRating) {
    const stmt = this.db.prepare(
      'SELECT * FROM puzzles WHERE rating BETWEEN ? AND ?'
    )
    return stmt.all(minRating, maxRating)
  }
}
```

### Middleware

**authMiddleware.js**
```javascript
// Verify JWT token on all routes
// Extract user info from token
// Auto-refresh if expired
// Return 401 if invalid
```

**roleMiddleware.js**
```javascript
// Check user.role === 'admin' or 'student'
// Return 403 if unauthorized
// Can wrap specific routes
```

### Database Layer

**SqliteDatabase.js**
```
┌──────────────────────────────┐
│   DatabaseWrapper            │
├──────────────────────────────┤
│  - prepare(sql)              │  Prepared statements
│  - exec(sql)                 │  Execute SQL
│  - transaction(fn)           │  ACID transactions
│  - getThemeIndex()           │  In-memory theme map
│  - getBlockedPuzzles()       │  Cached blocked IDs
└──────────────────────────────┘
```

### Database Drivers

The server exposes a pluggable async `DatabaseDriver` interface so the same
business logic runs on both SQLite (dev default) and Postgres (required in production).

```
┌────────────────────────────────────┐
│  DatabaseDriver (interface)        │
│  ─────────────────────────────     │
│  connect(config): Promise<void>    │
│  query(sql, params): Promise<[]>   │
│  queryOne(sql, params): Promise    │
│  queryScalar(sql, params): Promise │
│  run(sql, params): Promise         │
│  exec(sql): Promise<void>          │
│  transaction(fn): Promise          │
│  close(): Promise<void>            │
└────────────────────────────────────┘
          ▲               ▲
          │               │
┌─────────────────┐  ┌──────────────────┐
│  SqliteDriver   │  │  PostgresDriver  │
│  (better-sqlite3│  │  (pg.Pool)       │
│   sync wrapped  │  │  async native    │
│   in Promises)  │  │  ? → $N adapter  │
└─────────────────┘  └──────────────────┘
```

**Driver selection:** `DATABASE_URL` selects Postgres, otherwise SQLite is used; `DATABASE_DRIVER` overrules both.

Key design points:
- All methods return Promises — callers use `await` regardless of driver.
- `SqliteDriver` wraps `better-sqlite3`'s synchronous API in `Promise.resolve`.
- `PostgresDriver` converts `?` placeholders to `$N` via `param-adapter.js` before
  forwarding to `pg.Pool`.
- `transaction(fn)` provides atomic commit/rollback on both drivers (single-level only).
- `database-config.js` reads env vars and instantiates the correct driver at startup.

See `docs/database-driver.md` for switching drivers, running the migration CLI, and
production deployment guidance.

**In-Memory Theme Index** (SQLite only; Postgres searches in SQL, see `docs/database-driver.md`)
- Loaded at startup from database
- `Map<theme, Array<puzzleIds>>`
- Used for fast theme lookups
- Updated on puzzle block
- ~500MB memory for 3.5M puzzles

### Database Migrations (11 total)

```
001_add_source_field.js              → Add source, game_url
002_add_exercise_tables.js           → Create exercises tables
003_add_puzzle_results.js            → Track puzzle attempts
004_add_users_auth.js                → Add users, auth
005_add_puzzle_hints.js              → Add hint field
006_add_is_final_flag.js             → Add is_final flag
007_add_lessons_platform.js          → courses, lessons, lesson_content, course_assignments, lesson_progress, student_gamification
008_add_puzzle_composer_fields.js    → puzzle_instruction, puzzle_hints, puzzle_video_url on lesson_content
009_add_puzzle_challenges_field.js   → puzzle_challenges (JSON array) on lesson_content
010_add_avg_rating.js                → avg_rating cache on weekly_exercises
011_add_content_description.js       → description (markdown) on lesson_content
```

Run automatically on startup:
```javascript
// In index.js
await runMigrations()
```

### Authentication Flow

```
1. User login (POST /api/auth/login)
   │
   ├─ Limits on failed logins per 15 minutes (auth/login-attempts.js): 10 per username and
   │  address, 100 per address, 100 per username → 429 with Retry-After.
   │  A browser that logged in to the account before (cookie known_browser_*) has its own 10.
   │
   ├─ Username/password → bcrypt verify
   │
   ├─ Check user.role
   │
   └─ Generate tokens:
      - access: JWT { userId, role } expires 15m
      - refresh: JWT { userId, role } expires 7d, accepted by POST /api/auth/refresh only

2. Client stores tokens in localStorage

3. All requests include: Authorization: Bearer <access_token>

4. On 401: Use refresh token to get new access token

5. A new password gives the account a new `token_version`. Refresh tokens of another version are refused, so other
   sessions end within 15 minutes, when their access token does. The browser that changed it gets new tokens.

6. Logout: Client clears localStorage
```

### Uploaded Lesson Files

`/uploads/videos/*` and `/uploads/courses/*` are sent only with `?key=`: end time and signature over folder, name and end time (`lessons/file-links.js`). `<video>` and `<iframe>` cannot send the access token.

- The student's course (assigned only) and the teacher's preview return signed links, valid for 5 to 6 hours.
- The editor and the video library work with plain addresses; a key copied into a field is removed on save. "Copy link" gives an address for lessons, not one that opens by itself.
- A field that holds a file address needs no extra work when it is a text field of `lesson_content` (for students also named in `student-course-view.js`); any other place must call `signFileLinks`.

### PDF Generation

```javascript
// pdfkit-based generation
class PdfGenerator {
  generateExercise(exercise, puzzles) {
    // Create PDF document
    // Add header (name, date)
    // For each puzzle:
    //   - Render board (Chessground → canvas → PDF)
    //   - Add puzzle info (rating, themes)
    //   - Add solution
    // Return buffer
  }

  generateGradesheet(exercise, studentResults) {
    // Create PDF with:
    //   - Student names
    //   - Scores
    //   - Comments
    // Return buffer
  }
}
```

## Data Flow Examples

### Puzzle Generation Flow

```
User: Select backRankMate, count=10
   │
   ▼
POST /api/puzzles/generate
{ theme: 'backRankMate', count: 10 }
   │
   ▼
[Server] puzzles.js route handler
   │
   ▼
PuzzleService.generatePuzzles()
   │
   ├─ DatabaseGenerator.generate(theme, count)
   │  └─ In-memory theme index: get all backRankMate puzzles
   │  └─ Fisher-Yates shuffle, take 10
   │  └─ Filter by rating range
   │
   ├─ Format response
   │
   └─ Return 10 puzzles
      │
      ▼
   Client receives:
   {
     success: true,
     data: [
       { fen, moves: ['e2e4', ...], rating, themes },
       ...
     ]
   }
```

### Exercise Assignment Flow

```
Teacher: Create exercise, assign to 5 students
   │
   ▼
POST /api/exercises
{ name, puzzleIds: [p1, p2, ...] }
   │
   ▼
ExerciseService.create()
   │
   └─ Save to DB (exercise table)
   │
   ▼
POST /api/exercises/{id}/assign
{ studentIds: [s1, s2, s3, s4, s5] }
   │
   ▼
ExerciseService.assignToStudents()
   │
   └─ Create 5 rows in student_exercises table
      (each: student_id, exercise_id, status='assigned')
   │
   ▼
Teacher dashboard: Exercise assigned to 5 students
   │
   ▼
Students see exercise in dashboard
   │
   ▼
Student clicks exercise → open-exercise.js → ExercisePuzzleViewer
   │
   ├─ Load puzzles for exercise
   │
   ├─ Student solves each puzzle
   │  └─ Record result (correct/incorrect/partial)
   │  └─ Record time spent, attempts
   │
   └─ Submit exercise → status='submitted'
      │
      ▼
Teacher: Grade submission
   │
   ├─ Review student's moves
   ├─ Adjust score if needed
   ├─ Add comments
   │
   └─ POST /api/student-exercises/{id}/grade
      { score: 85, comments: '...' }
      │
      ▼
Database: Update student_exercises
         status='graded', score=85, graded_at=now
         │
         ▼
Student sees grade in dashboard
```

### Admin Course Management Flow (3-Pane Workspace)

```
Admin: Navigate to #/courses (CourseManagementPage.js)
   │
   ├─ 3-pane layout loads:
   │
   ├─ Pane 1 (LEFT): course-list-pane.js
   │  └─ Courses table with create/delete, selection tracking
   │
   ├─ Pane 2 (CENTER): lesson-list-pane.js
   │  ├─ Lessons for selected course
   │  └─ Create/delete lesson, selection tracking
   │
   ├─ Pane 3 (RIGHT): lesson-editor-pane.js (main content area)
   │  ├─ lesson-editor-pane.js: Inline lesson title + description (debounced auto-save, Edit/Preview tabs for markdown)
   │  ├─ lesson-content-list.js: Editable content items
   │  │  ├─ lesson-content-item.js, Video: Video URL picker (from library) or external URL, auto-detect YouTube
   │  │  ├─ lesson-content-item.js, PDF: Upload or select PDF
   │  │  ├─ lesson-content-item.js, Quiz: Quiz config
   │  │  └─ lesson-content-item.js, Puzzle: Puzzle challenges editor (launches puzzle-composer.js)
   │  └─ lesson-content-upload-dialog.js: File upload modal
   │
   ├─ Sidebar nav: Video Library link → #/videos (admin-only)
   │  └─ Upload, manage, search, copy video URLs
   │
   ├─ Preview lesson button: Opens lesson-player at current lesson (startLessonId param)
   │
   │
      │
      ▼
State Management (selection-store.js):
   │
   ├─ URL hash: #/courses/{courseId}/lessons/{lessonId}/content/{contentId}
   ├─ localStorage: selection state (fallback if URL cleared)
   └─ Scroll position: restored per content item
      │
      ▼
When editing content item metadata:
   │
   ├─ lesson-editor-pane.js: Detects changes → debounce(500ms) → PUT /api/lessons/:id
   └─ Content fields: Auto-save on blur (PUT /api/content/:id)
      │
      ▼
When editing puzzle content:
   │
   ├─ "Edit Puzzle" → puzzle-composer.js (full-screen overlay)
   ├─ Admin configures challenges, hints, description
   ├─ "Save & Return" → PUT /api/content/:id { puzzle_challenges: [...], description: "..." }
   ├─ Scroll position restored, selection state persisted
   └─ Back in 3-pane view
```

### Puzzle Challenges Flow (Lessons Platform)

```
Admin: Click "Edit Puzzle" in lesson-content-item.js
   │
   ▼
puzzle-composer.js (full-screen overlay)
   │
   ├─ Admin sets up board position (FEN), moves (UCI)
   ├─ Per-move: assign hint text + role (student | computer)
   ├─ Optional: puzzle_instruction, puzzle_video_url, description
   ├─ "Add Another" → appends to local challenges array
   │
   ▼
Save: PUT /api/content/:id
{ content_type: 'puzzle', puzzle_challenges: [...], description: "..." }
   │
   ▼
CourseRepository.updateContent
   │
   ├─ Column allowlist validation (prevents injecting unknown columns)
   ├─ JSON serialization: puzzle_challenges → TEXT
   └─ Stored in lesson_content.puzzle_challenges
   │
   ▼
Student: lesson-player.js loads lesson content
   │
   ├─ content_type === 'puzzle' → mount lesson-puzzle-player.js
   ├─ Deserialize puzzle_challenges JSON
   ├─ For each challenge in sequence:
   │  ├─ Render board at puzzle_fen
   │  ├─ Student moves → validated against puzzle_moves
   │  ├─ Per-move hints shown if student struggles
   │  └─ Computer auto-plays opponent moves
   │
   ├─ ALL challenges solved → PUT /api/my/content/:id/complete
   │  └─ lesson_progress row: completed=1, xp_earned
   │
   └─ Gamification: student_gamification.total_xp += xp_reward, once per student and item (saved together with the row)
```

**puzzle_challenges JSON schema (per challenge):**
```json
{
  "puzzle_fen": "rnbqkbnr/...",
  "puzzle_moves": "e2e4 e7e5",
  "puzzle_instruction": "Find the best move for White",
  "puzzle_hints": [
    { "move": "e2e4", "hint": "Control the center", "role": "student" },
    { "move": "e7e5", "hint": "Black mirrors the pawn", "role": "computer" }
  ],
  "puzzle_video_url": "https://...",
  "xp_reward": 10
}
```

### Reporting Flow

```
Student: "This puzzle has wrong solution"
   │
   ▼
POST /api/reports/submit
{ puzzleId, reason: 'wrongSolution', notes: '...' }
   │
   ▼
PuzzleReportManager.submitReport()
   │
   ├─ Create puzzle_reports row
   └─ Increment report count in cache
   │
   ▼
Teacher: View reports (AdminPanel)
   │
   ├─ GET /api/reports/list
   │
   ├─ See: Puzzle, reason, notes, student
   │
   └─ Options:
      ├─ Dismiss (PATCH /api/reports/dismiss)
      │  └─ Set dismissed=true
      │
      └─ Block puzzle (POST /api/puzzles/block)
         └─ Add to puzzle_modifications table
         └─ Update in-memory blocked cache
         └─ Excluded from future generation
```

### Learning Materials & Content Descriptions Flow

```
Admin: lesson-content-editor → add markdown description
   │
   ├─ markdown-editor.js (split-pane editor with toolbar)
   │
   ├─ Save to lesson_content.description (migration 011)
   │
   └─ POST /api/content or PUT /api/content/:id
      │
      ▼
Student: lesson-player.js loads content
   │
   ├─ Render description via safe-markdown.js
   │  └─ Uses marked + DOMPurify (single source of truth)
   │
   ├─ Show [Download Learning Materials] button
   │
   └─ Download as HTML or Markdown via content-download-helper.js
      └─ Client-side Blob + createObjectURL (no server overhead)
```

**Key Pattern**: `safe-markdown.js` centralizes markdown rendering to prevent XSS across all components. All user markdown → `safeMarkdown()` → HTML.

### Game Analysis Flow (Client-Side WASM Engine)

```
Upload/Paste PGN ─► Server stores record (header parsing, status='pending')
   │
   ├─ GET /api/game-analyses/:id (full PGN text)
   │
   ▼
Client: Stockfish WASM Worker (packages/client/public/stockfish/stockfish.js)
   │
   ├─ stockfish-engine.js: async UCI wrapper (`init()`, `analyze(fen, depth)`)
   ├─ Client spawns Web Worker (no UI blocking)
   ├─ One-shot vendor via scripts/fetch-stockfish.mjs (CDN fallback)
   │
   ▼
Analysis Pipeline (packages/client/src/analysis/):
   │
   ├─ game-analysis-pipeline.js: Sequential game loop
   │  └─ For each game & each position:
   │     • Call engine.analyze(fen, {depth=14-16})
   │     • Capture bestMove, evalCp, legal moves, key positions
   │
   ├─ move-classifier.js: Chess.com-style 10-category classification
   │  └─ Categories: Brilliant / Great / Best / Excellent / Good / Book
   │              Inaccuracy / Mistake / Miss / Blunder
   │  └─ Math: Win% via Lichess formula, Win% loss → category band
   │  └─ Accuracy% = 103.1668·exp(-0.04354·ΔWin%) − 3.1669
   │
   │  Algorithm (how good/bad is decided — it is purely engine valuation):
   │    1. Engine evaluates each position → centipawns (side-to-move)
   │    2. cp → Win% (Lichess curve); loss = Win%(best move) − Win%(played)
   │    3. Band the loss → category. Engine's own #1 move is never an error
   │       (guards 1-ply search-depth eval artifacts).
   │    4. Opening (ply ≤ 16) is lenient: normal development = Book; only a
   │       serious drop (≥25% win) is flagged. Shallow-depth opening evals are
   │       noisy, so e.g. 1...c5 (Sicilian) stays Book, not "inaccuracy".
   │  Thresholds (middlegame): inaccuracy ≥8, mistake ≥16, blunder ≥30 (Win% lost).
   │  NOTE: accuracy is bounded by ENGINE STRENGTH. Default engine is **Stockfish 18
   │  Lite (WASM, single-threaded, ~7MB, embedded NNUE net)** vendored via
   │  scripts/fetch-stockfish.mjs (GitHub releases) and selected through
   │  public/stockfish/engine.json. Loader order: manifest build → bundled
   │  stockfish.js (offline fallback) → CDN. Run fetch-stockfish.mjs to (re)vendor.
   │
   ├─ key-moments-detector.js: Flag surprising/critical moves
   │
   ├─ game-review-ui.js: Chessground board + eval graph + move list
   │  └─ Best-move green arrow, classified badge per move
   │  └─ Win% graph with key-moment markers (clickable jump)
   │  └─ Accuracy summary (per-side %), keyboard nav
   │
   ▼
POST /api/game-analyses/:id/analysis
   └─ Client sends: { analysis_json: {...}, accuracy_white, accuracy_black, engine, depth, status='done' }
   
   ▼
Server caches analysis (no re-analysis on reopen)
   └─ Status: 'done', persisted in game_analyses.analysis_json
```

**Database Table: game_analyses (migration 013)**
```sql
game_analyses (
  id TEXT PRIMARY KEY,
  owner_user_id TEXT,         -- Admin or student owner
  title TEXT,                 -- Computed from PGN headers (e.g., "Player1 vs Player2")
  white TEXT,                 -- Player name
  black TEXT,
  result TEXT,                -- '1-0', '0-1', '1/2-1/2'
  eco TEXT,                   -- ECO code
  pgn TEXT NOT NULL,          -- Full PGN, preserves all moves/comments
  status TEXT DEFAULT 'pending',  -- 'pending' | 'analyzing' | 'done'
  engine TEXT,                -- Stockfish version used
  depth INTEGER,              -- Analysis depth (14-16 typical)
  accuracy_white REAL,        -- Percentage 0-100
  accuracy_black REAL,
  analysis_json TEXT,         -- Per-move classifications, eval, key moments
  created_at TEXT,
  updated_at TEXT
)
Indexes: owner_user_id, created_at
```

**API Endpoints: /api/game-analyses**
- `POST /` — body `{ pgn }` (single or multi-game) → split & create records
- `POST /upload` — multipart `.pgn` file(s) → split & create
- `GET /` — list current user's games (admin → all); owner-scoped
- `GET /:id` — full record incl. analysis_json (ownership-checked)
- `PUT /:id/analysis` — client persists computed results (status='done')
- `DELETE /:id`

**Key Architectural Decisions**
1. **Client-side engine only** — Stockfish WASM runs in Web Worker, zero server CPU
2. **Server is dumb storage** — No engine, just PGN + metadata + analysis JSON cache
3. **Batch analysis** — Sequential queue (one shared engine), progress bar, cancelable
4. **Stockfish vendor** — Bundled in `packages/client/public/stockfish/` for offline PWA; CDN fallback via `scripts/fetch-stockfish.mjs`
5. **Multi-game PGN** — Split on `[Event]` header boundaries; each becomes a separate record; owned by uploader
6. **Access control** — Admins see all, students see only their own games (owner_user_id)

## Performance Architecture

### Puzzle Generation Performance

**Goal**: <2 seconds for 50 puzzles

**How achieved:**
1. **In-memory theme index** - Pre-compute theme→puzzles mapping at startup
   - 3.5M puzzles indexed in ~500MB RAM
   - O(1) theme lookup instead of O(n) database scan
2. **Fisher-Yates sampling** - O(n) random selection without shuffling entire set
3. **SQLite indices** - Rating, themes columns indexed for fast filtering
4. **Connection pooling** - Reuse database connections

**Result**: 10-puzzle generation = <200ms

### Query Optimization

| Query | Index | Time |
|-------|-------|------|
| Find by theme | In-memory map | <1ms |
| Filter by rating | rating index | <10ms |
| Get user | username index | <5ms |
| List exercises | exercise_id | <10ms |

### Caching Strategy

| Cache | Type | TTL | Size |
|-------|------|-----|------|
| Theme index | In-memory | Startup | ~500MB |
| Blocked puzzles | In-memory Set | Startup | ~10MB |
| Theme stats | In-memory | 1 hour | ~1MB |
| User session | JWT token | 15m | N/A (stateless) |

## Scaling Considerations

### Current Limits

- **Database**: ~1.5GB (3.5M puzzles) on single server
- **Memory**: ~500MB for theme index on single server
- **Concurrent users**: ~10-20 (limited by server CPU/memory)
- **Requests/sec**: ~100-200 (limited by better-sqlite3 write concurrency)

### Scaling Path (Future)

1. **Read-only replicas** - Distribute puzzle queries
2. **Redis cache** - Cache theme stats, frequently accessed exercises
3. **Query result caching** - Cache generated puzzle sets
4. **Database sharding** - Split puzzles by rating range
5. **API gateway** - Load balance across multiple servers
6. **CDN** - Static assets (Chessground, CSS)

### Not Needed Yet

- PostgreSQL (SQLite sufficient)
- Kubernetes (single server)
- Message queues (synchronous generation acceptable)
- GraphQL (REST sufficient)

## Security Architecture

### Authentication

```
JWT Token = Header.Payload.Signature

Header: { alg: 'HS256', typ: 'JWT' }
Payload: { userId, role, iat, exp }
Signature: HMAC-SHA256(Header.Payload, secret)
```

- Tokens signed with JWT_SECRET (from env)
- Verified on every request
- Expired after 15m (access) or 7d (refresh)

### Authorization

```
Route guards check user.role:
- requireAdmin: user.role === 'admin'
- requireStudent: user.role === 'student'
```

### Input Validation

```
All API inputs validated with Zod schemas:
- Type checking
- String length bounds
- Number range checks
- Array length limits
- Custom validators (valid FEN, valid UCI moves)
```

### Database Security

```
All queries use parameterized statements:
- Prevents SQL injection
- better-sqlite3 prepared statements
```

### Error Handling

```
Errors don't expose sensitive info:
- User-friendly messages to client
- Stack traces only in server logs
- No database error messages
```

## Deployment Architecture

```
Railway project (.railway/railway.ts):
├─ web           public address: Caddy with the built client; passes /api, /uploads, /health on
├─ api           private network: Hono server, one instance
├─ postgres      private network
├─ files         bucket: uploaded files, opened and uploaded through signed links
└─ files-backup  bucket: daily copy of files
```

See [Deployment](./conventions/deployment.md).
