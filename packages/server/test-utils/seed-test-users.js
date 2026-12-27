/**
 * seed-test-users.js
 * Ensures test admin + student users exist in the cloned e2e DB.
 * Safe to call multiple times. Works on SQLite and Postgres.
 */

import bcrypt from 'bcrypt';
import { createDriver } from '../src/database/DatabaseDriver.js';

const BCRYPT_ROUNDS = 10;

export const TEST_ADMIN = {
  id: 'e2e_user_admin_001',
  username: 'e2e_admin',
  password: 'E2eAdmin@2026',
  role: 'admin',
  student_id: null,
};

export const TEST_STUDENT = {
  id: 'e2e_user_student_001',
  username: 'e2e_student',
  password: 'E2eStudent@2026',
  role: 'student',
  student_id: null, // no students row required for basic auth tests
};

/**
 * Insert test users into the e2e database if they don't exist.
 * @param {{ driver: 'sqlite', sqlitePath: string } | { driver: 'postgres', databaseUrl: string }} config
 * @returns {Promise<{ adminId: string, studentId: string }>}
 */
export async function seedTestUsers(config) {
  const db = await createDriver(config);
  try {
    const now = new Date().toISOString();
    for (const user of [TEST_ADMIN, TEST_STUDENT]) {
      await db.run(
        `INSERT INTO users (id, username, password_hash, role, student_id, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?) ON CONFLICT DO NOTHING`,
        [user.id, user.username, bcrypt.hashSync(user.password, BCRYPT_ROUNDS), user.role, user.student_id, now, now]
      );
    }
  } finally {
    await db.close();
  }

  return { adminId: TEST_ADMIN.id, studentId: TEST_STUDENT.id };
}
