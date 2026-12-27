/**
 * UserRepository.js
 * Data access layer for user management
 */

import { newTokenVersion } from '../auth/token-version.js';
import { database } from '../database/SqliteDatabase.js';
import { isUniqueViolation } from '../database/unique-violation.js';

export class UserRepository {
  generateId() {
    const timestamp = Date.now().toString(36);
    const random = Math.random().toString(36).substring(2, 8);
    return `user_${timestamp}_${random}`;
  }

  async create({ username, password_hash, role, student_id = null }) {
    try {
      const id = this.generateId();
      const now = new Date().toISOString();

      await database.run(
        `INSERT INTO users (id, username, password_hash, token_version, role, student_id, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        [id, username, password_hash, newTokenVersion(), role, student_id, now, now]
      );

      return {
        success: true,
        data: { id, username, role, student_id, created_at: now, updated_at: now }
      };
    } catch (error) {
      if (isUniqueViolation(error, 'username')) {
        return { success: false, error: 'Username already exists' };
      }
      if (isUniqueViolation(error, 'student_id')) {
        return { success: false, error: 'This student already has an account' };
      }
      return { success: false, error: error.message };
    }
  }

  async findByUsername(username) {
    return database.queryOne(
      'SELECT * FROM users WHERE username = ?',
      [username]
    );
  }

  async findById(id) {
    return database.queryOne(
      'SELECT id, username, role, student_id, created_at, updated_at FROM users WHERE id = ?',
      [id]
    );
  }

  /** With the version that refresh tokens are compared with. */
  async findForToken(id) {
    return database.queryOne('SELECT id, username, role, student_id, token_version FROM users WHERE id = ?', [id]);
  }

  async findPassword(id) {
    return database.queryOne('SELECT id, username, role, student_id, password_hash FROM users WHERE id = ?', [id]);
  }

  /**
   * Ends all sessions of the account.
   * @returns {Promise<number|null>} the new token version; null when the password was changed in the meantime
   */
  async replacePassword(id, { oldHash, newHash }) {
    const version = newTokenVersion();
    const { changes } = await database.run(
      'UPDATE users SET password_hash = ?, token_version = ?, updated_at = ? WHERE id = ? AND password_hash = ?',
      [newHash, version, new Date().toISOString(), id, oldHash]
    );
    return changes === 1 ? version : null;
  }

  async findProfile(id) {
    return database.queryOne(
      `SELECT u.username, u.role, u.display_name, u.avatar, s.name as student_name
       FROM users u
       LEFT JOIN students s ON u.student_id = s.id
       WHERE u.id = ?`,
      [id]
    );
  }

  async setDisplayName(id, name) {
    await database.run('UPDATE users SET display_name = ?, updated_at = ? WHERE id = ?', [name, new Date().toISOString(), id]);
  }

  async setAvatar(id, image) {
    await database.run('UPDATE users SET avatar = ?, updated_at = ? WHERE id = ?', [image, new Date().toISOString(), id]);
  }

  async findByStudentId(studentId) {
    return database.queryOne(
      'SELECT id, username, role, student_id, created_at, updated_at FROM users WHERE student_id = ?',
      [studentId]
    );
  }

  async findAll() {
    return database.query(
      `SELECT u.id, u.username, u.role, u.student_id, u.created_at, u.updated_at,
              u.display_name, u.avatar, s.name as student_name
       FROM users u
       LEFT JOIN students s ON u.student_id = s.id
       ORDER BY u.created_at ASC`
    );
  }

  async update(id, data) {
    try {
      const existing = await database.queryOne('SELECT * FROM users WHERE id = ?', [id]);
      if (!existing) {
        return { success: false, error: 'User not found' };
      }

      const now = new Date().toISOString();
      const updated = {
        username: data.username ?? existing.username,
        role: data.role ?? existing.role,
        student_id: data.student_id !== undefined ? data.student_id : existing.student_id,
        updated_at: now
      };

      if (data.password_hash) {
        await database.run(
          `UPDATE users SET username = ?, password_hash = ?, token_version = ?, role = ?, student_id = ?, updated_at = ? WHERE id = ?`,
          [updated.username, data.password_hash, newTokenVersion(), updated.role, updated.student_id, updated.updated_at, id]
        );
      } else {
        await database.run(
          `UPDATE users SET username = ?, role = ?, student_id = ?, updated_at = ? WHERE id = ?`,
          [updated.username, updated.role, updated.student_id, updated.updated_at, id]
        );
      }

      return {
        success: true,
        data: { id, ...updated }
      };
    } catch (error) {
      if (isUniqueViolation(error, 'username')) {
        return { success: false, error: 'Username already exists' };
      }
      if (isUniqueViolation(error, 'student_id')) {
        return { success: false, error: 'This student already has an account' };
      }
      return { success: false, error: error.message };
    }
  }

  async delete(id) {
    try {
      const result = await database.run('DELETE FROM users WHERE id = ?', [id]);

      if (result.changes === 0) {
        return { success: false, error: 'User not found' };
      }

      return { success: true };
    } catch (error) {
      return { success: false, error: error.message };
    }
  }

  async count() {
    return (await database.queryScalar('SELECT COUNT(*) FROM users')) || 0;
  }

  async countByRole(role) {
    return (await database.queryScalar('SELECT COUNT(*) FROM users WHERE role = ?', [role])) || 0;
  }
}

export const userRepository = new UserRepository();
