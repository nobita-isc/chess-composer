/** The admin account: made with the public default password in development, by hand in production. */

import bcrypt from 'bcrypt'
import { authService } from './AuthService.js'
import { PUBLIC_PASSWORD } from './public-defaults.js'

const MIN_ADMIN_PASSWORD_LENGTH = 12
/** The copy tool knows this id: a database that holds only this account counts as empty. */
export const FIRST_ADMIN_ID = 'user_first_admin'

const findAdmins = (db) => db.query("SELECT id, username, password_hash FROM users WHERE role = 'admin'")
const createAdmin = async (db, username, password) => {
  const now = new Date().toISOString()
  await db.run(
    `INSERT INTO users (id, username, password_hash, role, student_id, created_at, updated_at)
     VALUES (?, ?, ?, 'admin', NULL, ?, ?)`,
    [FIRST_ADMIN_ID, username, await authService.hashPassword(password), now, now]
  )
}

/**
 * At server start. Production gets no account and no password here: a password in the settings
 * can be read by everybody who can open them. Nobody can log in with the public default there.
 * @param {object} db
 * @param {{ production: boolean }} opts
 * @returns {Promise<string|null>} what somebody still has to do
 */
export async function ensureAdmin(db, { production }) {
  const admins = await findAdmins(db)
  if (!production) {
    if (admins.length === 0) {
      await createAdmin(db, 'admin', PUBLIC_PASSWORD)
      console.log('   Created the account "admin"')
    }
    return null
  }
  if (admins.length === 0) return 'There is no admin account yet. Make one with set-admin-password.js'
  for (const { password_hash: hash } of admins) {
    if (await bcrypt.compare(PUBLIC_PASSWORD, hash)) {
      return 'An admin account still has the public default password and cannot log in. Set a new one with set-admin-password.js'
    }
  }
  return null
}

/**
 * Sets the password of an admin, or makes the first admin.
 * @returns {Promise<'created'|'changed'>}
 * @throws {Error} with nothing changed; the message never holds the password
 */
export async function setAdminPassword(db, { username = 'admin', password }) {
  const { errors } = authService.validatePassword(password)
  if (password.length < MIN_ADMIN_PASSWORD_LENGTH) errors.unshift(`An admin password needs at least ${MIN_ADMIN_PASSWORD_LENGTH} characters`)
  if (password === PUBLIC_PASSWORD) errors.push('This password is publicly known')
  if (errors.length > 0) throw new Error(errors.join('. '))

  const user = await db.queryOne('SELECT id, role FROM users WHERE username = ?', [username])
  if (user && user.role !== 'admin') throw new Error(`"${username}" is not an admin`)
  if (user) {
    await db.run('UPDATE users SET password_hash = ?, updated_at = ? WHERE id = ?', [await authService.hashPassword(password), new Date().toISOString(), user.id])
    return 'changed'
  }
  const admins = await findAdmins(db)
  if (admins.length > 0) throw new Error(`There is no account "${username}". Admins: ${admins.map((admin) => admin.username).join(', ')}`)
  await createAdmin(db, username, password)
  return 'created'
}
