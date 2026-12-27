/**
 * Sets the password of an admin account, or makes the first one. The database keeps only its hash.
 * The password comes from standard input, so that it is in no setting, process list or shell history.
 *   node packages/server/src/cli/set-admin-password.js [username]    default: admin
 */

import { text } from 'stream/consumers'
import { setAdminPassword } from '../auth/first-admin.js'
import { database } from '../database/SqliteDatabase.js'

try {
  const username = process.argv[2] || 'admin'
  const password = (await text(process.stdin)).replace(/\r?\n$/, '')
  database.initialize()
  await database.initAsync()
  const result = await setAdminPassword(database, { username, password })
  console.log(result === 'created' ? `Created the account "${username}".` : `Changed the password of "${username}".`)
  await database.close()
} catch (error) {
  console.error(error.message)
  process.exit(1)
}
