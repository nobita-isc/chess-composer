import { describe, expect, it } from 'vitest'
import { isUniqueViolation } from '../../src/database/unique-violation.js'

describe('isUniqueViolation', () => {
  const sqlite = new Error('UNIQUE constraint failed: users.username')
  const postgres = Object.assign(new Error('duplicate key value violates unique constraint "users_username_key"'), { code: '23505', detail: 'Key (username)=(mai) already exists.' })

  it.each([['SQLite', sqlite], ['Postgres', postgres]])('names the column on %s', (_name, error) => {
    expect(isUniqueViolation(error)).toBe(true)
    expect(isUniqueViolation(error, 'username')).toBe(true)
    expect(isUniqueViolation(error, 'student_id')).toBe(false)
  })
  it('reads several columns', () => {
    expect(isUniqueViolation(new Error('UNIQUE constraint failed: t.a, t.b'), 'a')).toBe(true)
    expect(isUniqueViolation({ code: '23505', detail: 'Key (a, b)=(1, 2) already exists.' }, 'b')).toBe(true)
  })
  it('is false for other errors', () => {
    expect(isUniqueViolation(new Error('no such table'))).toBe(false)
    expect(isUniqueViolation(undefined)).toBe(false)
  })
})
