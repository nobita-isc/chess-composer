/** Settings production must have. Checked before the database opens, so a wrong deploy stops at once. */

import { PUBLIC_JWT_SECRET } from '../auth/public-defaults.js'
import { getDatabaseConfig } from '../database/database-config.js'
import { fileStoreProblems } from '../files/file-store.js'

const MIN_SECRET_LENGTH = 32

export const isProduction = () => process.env.NODE_ENV === 'production'

/** @returns {string[]} what is wrong; never contains a value */
export function productionProblems() {
  const problems = []
  const { JWT_SECRET = '' } = process.env
  if (JWT_SECRET.length < MIN_SECRET_LENGTH || JWT_SECRET === PUBLIC_JWT_SECRET) {
    problems.push(`JWT_SECRET must be a random text of at least ${MIN_SECRET_LENGTH} characters`)
  }
  try {
    if (getDatabaseConfig().driver !== 'postgres') problems.push('DATABASE_URL must point to a Postgres database')
  } catch (error) {
    problems.push(error.message)
  }
  return [...problems, ...fileStoreProblems()]
}
