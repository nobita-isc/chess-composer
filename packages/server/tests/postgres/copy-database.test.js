/** Copy from SQLite to Postgres: complete, repeatable, and careful with data that is already there. */
import { mkdtempSync, rmSync, writeFileSync } from 'fs'
import { tmpdir } from 'os'
import path from 'path'
import Database from 'better-sqlite3'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { ensureAdmin, FIRST_ADMIN_ID } from '../../src/auth/first-admin.js'
import { copyDatabase, TargetNotEmptyError } from '../../src/cli/copy-database.js'
import { missingUploadFiles } from '../../src/cli/missing-upload-files.js'
import { createDriver } from '../../src/database/DatabaseDriver.js'
import { runMigrations } from '../../src/database/migration-runner.js'
import { createTemporaryDatabase } from '../../test-utils/temporary-postgres.js'

let temporary, target, folder, source
const row = (counts, table) => counts.find((c) => c.table === table)

beforeEach(async () => {
  folder = mkdtempSync(path.join(tmpdir(), 'chess-copy-'))
  const file = path.join(folder, 'source.db')
  writeFileSync(file, '')
  const filling = await createDriver({ driver: 'sqlite', sqlitePath: file })
  await runMigrations(filling)
  await filling.exec(`
    PRAGMA foreign_keys = OFF;
    INSERT INTO categories (id, name, display_name) VALUES (7, 'tactics', 'Tactics');
    INSERT INTO themes (id, category_id, lichess_tag, display_name) VALUES (9, 7, 'fork', 'Fork');
    INSERT INTO puzzles (id, fen, moves, rating, themes) VALUES ('p1', 'f', 'm', 1500, 'fork'), ('p2', 'f', 'm', 1600, 'pin');
    INSERT INTO students (id, name, created_at, updated_at) VALUES ('s1', 'Mai', 'now', 'now');
    INSERT INTO users (id, username, password_hash, role, created_at, updated_at) VALUES ('u1', 'admin', 'copied-hash', 'admin', 'now', 'now');
    INSERT INTO student_gamification (student_id, total_xp) VALUES ('s1', 5), ('gone', 6);
    INSERT INTO lessons (id, course_id, order_index, title, created_at) VALUES ('l-orphan', 'gone', 0, 'x', 'now');
    INSERT INTO lesson_content (id, lesson_id, order_index, content_type, title, file_path, created_at) VALUES ('c-orphan', 'l-orphan', 0, 'pdf', 'x', '/uploads/courses/lost.pdf', 'now');
    INSERT INTO puzzle_reports (id, puzzle_id, reason, reported_at) VALUES (41, 'p1', 'other', 1782645001595);
  `)
  await filling.close()
  source = new Database(file, { readonly: true })
  temporary = await createTemporaryDatabase()
  target = await createDriver({ driver: 'postgres', databaseUrl: temporary.url })
})
afterEach(async () => {
  source.close()
  await target.close()
  await temporary.drop()
  rmSync(folder, { recursive: true })
})

describe('copying the SQLite data', () => {
  it('copies all tables, leaves out rows without a parent and counts them', async () => {
    const counts = await copyDatabase({ source, target })
    expect(counts.filter((c) => !c.match)).toEqual([])
    expect(row(counts, 'student_gamification')).toMatchObject({ sqliteCount: 2, orphans: 1, pgCount: 1 })
    expect(row(counts, 'lesson_content')).toMatchObject({ orphans: 1, pgCount: 0 }) // its lesson is left out
    expect((await target.queryOne('SELECT reported_at FROM puzzle_reports')).reported_at).toBe(1782645001595)
  })

  it('gives new rows ids after the copied ones', async () => {
    await copyDatabase({ source, target })
    const report = await target.queryOne("INSERT INTO puzzle_reports (puzzle_id, reason, reported_at) VALUES ('p1', 'other', 1) RETURNING id")
    expect(report.id).toBe(42)
    const category = await target.queryOne("INSERT INTO categories (name, display_name) VALUES ('new', 'New') RETURNING id")
    expect(category.id).toBe(8)
  })

  it('goes on after an interruption only when told to, and keeps rows that are there', async () => {
    await copyDatabase({ source, target, table: 'students' })
    await target.run("UPDATE students SET name = 'Changed'")
    await expect(copyDatabase({ source, target })).rejects.toThrow(TargetNotEmptyError)
    const counts = await copyDatabase({ source, target, allowNonEmpty: true })
    expect(counts.every((c) => c.match)).toBe(true)
    expect(await target.queryScalar('SELECT name FROM students')).toBe('Changed')
  })

  it('replaces the account the server made on its first start, and nothing else', async () => {
    await runMigrations(target)
    await ensureAdmin(target, { production: true, password: 'Started-before-copy-1' })
    expect(await target.queryScalar('SELECT id FROM users')).toBe(FIRST_ADMIN_ID)
    await copyDatabase({ source, target })
    expect(await target.query('SELECT id, password_hash FROM users')).toEqual([{ id: 'u1', password_hash: 'copied-hash' }])
  })

  it('stops at an account that somebody made', async () => {
    await runMigrations(target)
    await target.run("INSERT INTO users (id, username, password_hash, role, created_at, updated_at) VALUES ('x', 'boss', 'h', 'admin', 'now', 'now')")
    await expect(copyDatabase({ source, target })).rejects.toThrow(/users \(1 rows\)/)
  })

  it('reports different counts', async () => {
    await copyDatabase({ source, target })
    await target.run("DELETE FROM puzzles WHERE id = 'p2'")
    const counts = await copyDatabase({ source, target, verifyOnly: true })
    expect(counts.filter((c) => !c.match).map((c) => c.table)).toEqual(['puzzles'])
  })

  it('treats a table the source does not have as empty, and a dry run writes nothing', async () => {
    const old = new Database(':memory:')
    old.exec('CREATE TABLE students (id TEXT PRIMARY KEY, name TEXT, created_at TEXT, updated_at TEXT)')
    expect((await copyDatabase({ source: old, target })).every((c) => c.match && c.pgCount === 0)).toBe(true)
    await copyDatabase({ source, target, dryRun: true })
    expect(await target.queryScalar('SELECT COUNT(*) FROM puzzles')).toBe(0)
  })

  it('stops before copying when an exercise is assigned twice to a student', async () => {
    const old = new Database(':memory:')
    old.exec("CREATE TABLE student_exercises (id TEXT, student_id TEXT, exercise_id TEXT); INSERT INTO student_exercises VALUES ('a', 's1', 'e1'), ('b', 's1', 'e1')")
    await expect(copyDatabase({ source: old, target })).rejects.toThrow(/student s1, exercise e1/)
  })

  it('names upload files that are missing', () => {
    expect(missingUploadFiles(source, folder)).toEqual(['courses/lost.pdf'])
  })
})
