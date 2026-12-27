/**
 * Chess Composer Server
 * Hono-based REST API on Postgres or SQLite; also serves the uploads and the built client
 */

import { serve } from '@hono/node-server';
import { Hono } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import { cors } from 'hono/cors';
import { logger } from 'hono/logger';

import { databaseGenerator } from './database/DatabaseGenerator.js';
import { database } from './database/SqliteDatabase.js';
import { reportManager } from './reports/PuzzleReportManager.js';
import { runMigrations } from './database/migration-runner.js';
import { getDatabaseConfig, redactUrl } from './database/database-config.js';
import { ensureAdmin } from './auth/first-admin.js';
import { isProduction, productionProblems } from './config/production-checks.js';
import { createUploadFolders } from './config/uploads-dir.js';
import { startDailyBackup } from './files/backup-files.js';
import { fileStore } from './files/file-store.js';
import { recordUnknownFiles } from './files/stored-files.js';
import { sweepUnfinishedUploads } from './files/uploads.js';
import { serveClient } from './client-files.js';

import { authRequired } from './middleware/authMiddleware.js';
import auth from './routes/auth.js';
import usersRoute from './routes/users.js';
import profileRoute from './routes/profile.js';
import puzzles from './routes/puzzles.js';
import themes from './routes/themes.js';
import reports from './routes/reports.js';
import lichess from './routes/lichess.js';
import students from './routes/students.js';
import exercises from './routes/exercises.js';
import studentExercises from './routes/student-exercises.js';
import coursesRoute from './routes/courses.js';
import lessonFilesRoute from './routes/lesson-files.js';
import { hideKeys } from './lessons/file-links.js';
import lessonContentRoute from './routes/lesson-content.js';
import fileUploadsRoute, { uploadContent } from './routes/file-uploads.js';
import videosRoute from './routes/videos.js';
import gameAnalysesRoute from './routes/game-analyses.js';

const app = new Hono();

const MB = 1024 * 1024;
/** Largest request body by path; the routes check the exact file size. */
const BODY_LIMITS = [
  [/^\/api\/videos\/upload$/, 510 * MB],
  [/^\/api\/content\/upload$/, 110 * MB],
  [/.*/, 12 * MB]
];

// Middleware
app.use('*', logger((line) => console.log(hideKeys(line)))); // downloads and lesson files carry a key
app.use('*', async (c, next) => {
  await next();
  c.header('X-Content-Type-Options', 'nosniff');
  c.header('X-Frame-Options', 'SAMEORIGIN'); // PDFs open in a frame of the app
  // YouTube needs the origin. A file opened on its own has its key in the address.
  c.header('Referrer-Policy', c.req.path.startsWith('/uploads/') ? 'no-referrer' : 'strict-origin-when-cross-origin');
  if (isProduction()) c.header('Strict-Transport-Security', 'max-age=31536000');
});
if (!isProduction()) { // in production the client comes from this server
  app.use('*', cors({ origin: ['http://localhost:3000', 'http://localhost:5173'], credentials: true }));
}

// Its address holds the permission. Before the limits, which may read a body before the key is checked; it counts itself.
app.put('/api/file-uploads/content', uploadContent);

const limits = BODY_LIMITS.map(([pattern, maxSize]) => [pattern, bodyLimit({
  maxSize,
  onError: (c) => c.json({ success: false, error: 'The request is too large' }, 413)
})]);
app.use('/api/*', (c, next) => limits.find(([pattern]) => pattern.test(c.req.path))[1](c, next));

// Initialize database and services
async function initializeServices() {
  if (isProduction()) {
    const problems = productionProblems();
    if (problems.length > 0) throw new Error(`Not ready for production:\n  - ${problems.join('\n  - ')}`);
  }

  // Banner: surface the active DB target loud and early so accidental main-DB writes from e2e are obvious.
  const { driver, databaseUrl, sqlitePath } = getDatabaseConfig();
  const dbTarget = driver === 'postgres' ? redactUrl(databaseUrl) : (sqlitePath || 'packages/server/data/puzzles.db (default)');
  const envBadge = isProduction() ? '🟢 PRODUCTION' : process.env.NODE_ENV === 'test' ? '🧪 TEST' : '🛠  DEV';
  console.log('═══════════════════════════════════════════════════════════════');
  console.log(`  ${envBadge}  driver=${driver}  db=${dbTarget}`);
  console.log('═══════════════════════════════════════════════════════════════');

  if (fileStore.kind === 'disk') createUploadFolders();

  console.log('Initializing database...');
  if (!databaseGenerator.initialize()) throw new Error('Failed to initialize database');
  await database.initAsync(); // the Postgres connection
  console.log('Database initialized successfully');

  console.log('Running database migrations...');
  await runMigrations(database);
  const adminTask = await ensureAdmin(database, { production: isProduction() });
  if (adminTask) console.warn(adminTask);
  if (process.env.ADMIN_PASSWORD) console.warn('ADMIN_PASSWORD is not used any more. Remove it from the settings.');

  // The app works without this; only links to files the table does not know yet would be missing.
  const filesReady = recordUnknownFiles()
    .then(({ added, gone }) => console.log(`Uploaded files: ${fileStore.kind}, ${added} new in the table, ${gone} gone`))
    .catch((error) => console.error('Could not list the uploaded files:', error.message))
    .then(sweepUnfinishedUploads);
  if (fileStore.kind === 'disk') await filesReady; // a slow bucket must not keep the server from starting

  console.log('Initializing report manager...');
  await reportManager.initialize();
  console.log('Report manager initialized');

  // Connect report manager to generator for blocked puzzle filtering
  databaseGenerator.setBlockedIds(reportManager.getBlockedPuzzleIds());

  // Log stats
  const stats = await databaseGenerator.getStats();
  console.log(`Loaded ${stats.totalPuzzles.toLocaleString()} puzzles with ${stats.totalThemes} themes`);
}

// Initialize on startup. A server without its schema would only fail later, one request at a time.
try {
  await initializeServices();
} catch (error) {
  console.error(error.message);
  process.exit(1);
}

// Auth routes (public - no middleware)
app.route('/api/auth', auth);

// Protected routes (require authentication)
app.use('/api/*', authRequired());
app.route('/api/users', usersRoute);
app.route('/api/profile', profileRoute);
app.route('/api/puzzles', puzzles);
app.route('/api/themes', themes);
app.route('/api/reports', reports);
app.route('/api/lichess', lichess);
app.route('/api/students', students);
app.route('/api/exercises', exercises);
app.route('/api/student-exercises', studentExercises);
app.route('/api/courses', coursesRoute);
app.route('/api', lessonContentRoute);
app.route('/api/file-uploads', fileUploadsRoute);
app.route('/api/videos', videosRoute);
app.route('/api/game-analyses', gameAnalysesRoute);

// Uploaded lesson files (signed links)
app.route('/uploads', lessonFilesRoute);

// Health check
app.get('/health', (c) => {
  return c.json({
    status: 'ok',
    timestamp: new Date().toISOString()
  });
});

serveClient(app);

// 404 handler
app.notFound((c) => {
  return c.json({ success: false, error: 'Not found' }, 404);
});

// Error handler
app.onError((err, c) => {
  console.error('Server error:', err);
  return c.json({ success: false, error: 'Internal server error' }, 500);
});

// Start server
const port = parseInt(process.env.PORT || '3001');

console.log(`Starting server on http://localhost:${port}`);

const server = serve({
  fetch: app.fetch,
  port
});

console.log(`Server running at http://localhost:${port}`);

const stopDailyBackup = startDailyBackup();

// Finish running requests, then close the database. A deploy sends SIGTERM and kills the process soon after.
const SHUTDOWN_LIMIT_MS = 5000;
let stopping = false;
function stop() {
  if (stopping) return;
  stopping = true;
  stopDailyBackup();
  setTimeout(() => server.closeAllConnections(), SHUTDOWN_LIMIT_MS).unref();
  server.close(async () => {
    await database.close();
    process.exit(0);
  });
  server.closeIdleConnections();
}
process.on('SIGTERM', stop);
process.on('SIGINT', stop);
