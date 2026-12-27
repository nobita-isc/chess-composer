/** Makes sure somebody can log in as admin, and in production not with the public default password. */

import bcrypt from 'bcrypt'
import { PUBLIC_PASSWORD } from './public-defaults.js'

const BCRYPT_ROUNDS = 10
/** The copy tool knows this id: a database that holds only this account counts as empty. */
export const FIRST_ADMIN_ID = 'user_first_admin'

/**
 * @param {object} db
 * @param {{ production: boolean, password?: string }} opts - password: ADMIN_PASSWORD
 * @throws {Error} in production, when a password is needed and none is given
 */
export async function ensureAdmin(db, { production, password }) {
  const admins = await db.query("SELECT id, password_hash FROM users WHERE role = 'admin'")
  const now = new Date().toISOString()

  if (admins.length === 0) {
    if (production && !password) throw new Error('There is no admin account yet. Set ADMIN_PASSWORD to create it.')
    await db.run(
      `INSERT INTO users (id, username, password_hash, role, student_id, created_at, updated_at)
       VALUES (?, 'admin', ?, 'admin', NULL, ?, ?)`,
      [FIRST_ADMIN_ID, await bcrypt.hash(password || PUBLIC_PASSWORD, BCRYPT_ROUNDS), now, now]
    )
    console.log('   Created the account "admin"')
    return
  }

  if (!production) return
  for (const { id, password_hash: hash } of admins) {
    if (!await bcrypt.compare(PUBLIC_PASSWORD, hash)) continue
    if (!password) throw new Error('An admin account still has the public default password. Set ADMIN_PASSWORD to replace it.')
    await db.run('UPDATE users SET password_hash = ?, updated_at = ? WHERE id = ?', [await bcrypt.hash(password, BCRYPT_ROUNDS), now, id])
    console.log('   Replaced the public default password of an admin account')
  }
}
