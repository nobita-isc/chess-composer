/**
 * Migration 017: What people set themselves: display name and photo, and the version of their sessions
 * A new password gets a new token_version; refresh tokens of another version are refused.
 */

import { addColumnIfNotExists } from '../migration-helpers.js'

export async function migrate(db) {
  await addColumnIfNotExists(db, 'users', 'display_name', 'TEXT')
  await addColumnIfNotExists(db, 'users', 'avatar', 'TEXT')
  await addColumnIfNotExists(db, 'users', 'token_version', 'INTEGER NOT NULL DEFAULT 0')
}
