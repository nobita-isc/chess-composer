/**
 * Migration 004: Add users table for authentication
 * - users: User accounts with roles (admin/student)
 * The first admin is created at server start (auth/first-admin.js).
 * Portable: SQLite + Postgres.
 */

export async function migrate(db) {
  await db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      username TEXT UNIQUE NOT NULL,
      password_hash TEXT NOT NULL,
      role TEXT NOT NULL CHECK(role IN ('admin', 'student')),
      student_id TEXT UNIQUE,
      created_at TEXT DEFAULT CURRENT_TIMESTAMP,
      updated_at TEXT DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (student_id) REFERENCES students(id) ON DELETE CASCADE
    )
  `);

  await db.exec(`CREATE UNIQUE INDEX IF NOT EXISTS idx_users_username ON users(username)`);
  await db.exec(`CREATE INDEX IF NOT EXISTS idx_users_role ON users(role)`);
  await db.exec(`CREATE UNIQUE INDEX IF NOT EXISTS idx_users_student_id ON users(student_id)`);
}

export async function rollback(db) {
  await db.exec('DROP TABLE IF EXISTS users');
}
