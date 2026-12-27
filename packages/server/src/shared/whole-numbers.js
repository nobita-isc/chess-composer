/** Whole-number fields of a request. SQLite stores any text or decimal in them, Postgres refuses it. */

const MAX = 2147483647

/** @returns {string|null} what is wrong with the first field that is neither empty nor a whole number */
export function wholeNumberProblem(data, fields) {
  const bad = fields.find((field) => {
    const value = data[field]
    if (value === undefined || value === null || value === '') return false
    return !/^-?\d+$/.test(String(value)) || Math.abs(Number(value)) > MAX
  })
  return bad ? `${bad} must be a whole number` : null
}

/** The same data with empty text in whole-number fields as null. */
export function emptyNumbersAsNull(data, fields) {
  return { ...data, ...Object.fromEntries(fields.filter((f) => data[f] === '').map((f) => [f, null])) }
}

/** @returns {string|null} for an update: a required field may be missing, but not emptied */
export function emptiedFieldProblem(data, field) {
  return data[field] === '' || data[field] === null ? `${field} must be a whole number` : null
}
