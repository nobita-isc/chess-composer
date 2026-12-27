/** Recognises "this value already exists" errors of SQLite and Postgres. */

/**
 * @param {Error & { code?: string, detail?: string }} error
 * @param {string} [column] - only when this column is the one that clashes
 * @returns {boolean}
 */
export function isUniqueViolation(error, column) {
  const message = error?.message ?? ''
  if (error?.code === '23505') { // Postgres: detail is `Key (username)=(x) already exists.`
    const columns = /^Key \((.*?)\)=/.exec(error.detail ?? '')?.[1].split(', ') ?? []
    return !column || columns.includes(column)
  }
  if (!message.includes('UNIQUE constraint failed')) return false // SQLite: `...: users.username, users.role`
  return !column || message.split(/[\s,]+/).some((part) => part.endsWith(`.${column}`))
}
