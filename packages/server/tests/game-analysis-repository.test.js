/**
 * Tests for analysis/game-analysis-repository.js using an in-memory SQLite DB.
 * Applies the real migration 013 and exercises owner scoping + lifecycle.
 */

import { describe, it, expect, beforeAll, afterAll } from 'vitest'
import Database from 'better-sqlite3'
import { GameAnalysisRepository } from '../src/analysis/game-analysis-repository.js'
import { migrate } from '../src/database/migrations/013_add_game_analyses_table.js'

let db
let repo

beforeAll(async () => {
  db = new Database(':memory:')
  const adapter = {
    exec: (sql) => db.exec(sql),
    run: (sql, p = []) => db.prepare(sql).run(...p),
    query: (sql, p = []) => db.prepare(sql).all(...p),
    queryOne: (sql, p = []) => db.prepare(sql).get(...p) || null
  }
  await migrate(adapter)
  repo = new GameAnalysisRepository(adapter)
})

afterAll(() => db.close())

const base = { title: 't', white: 'A', black: 'B', result: '*', eco: '', pgn: '1. e4 e5' }

describe('GameAnalysisRepository', () => {
  it('creates a pending game owned by the user', async () => {
    const row = await repo.create({ ownerUserId: 'u1', ...base })
    expect(row.status).toBe('pending')
    expect(row.owner_user_id).toBe('u1')
  })

  it('scopes list by owner; admin sees all', async () => {
    await repo.create({ ownerUserId: 'u2', ...base })
    const mine = await repo.listByOwner({ ownerId: 'u1', isAdmin: false })
    expect(mine.length).toBeGreaterThan(0)
    expect(mine.every((r) => r.owner_user_id === 'u1')).toBe(true)

    const all = await repo.listByOwner({ ownerId: 'u1', isAdmin: true })
    expect(all.some((r) => r.owner_user_id === 'u2')).toBe(true)
  })

  it('saves analysis and marks the game done', async () => {
    const row = await repo.create({ ownerUserId: 'u1', ...base })
    const updated = await repo.saveAnalysis(row.id, {
      analysisJson: JSON.stringify({ moves: [] }),
      accuracyWhite: 88.5,
      accuracyBlack: 80,
      engine: 'stockfish.js',
      depth: 12
    })
    expect(updated.status).toBe('done')
    expect(updated.accuracy_white).toBe(88.5)
    expect(JSON.parse(updated.analysis_json)).toEqual({ moves: [] })
  })

  it('deletes a game', async () => {
    const row = await repo.create({ ownerUserId: 'u1', ...base })
    expect(await repo.delete(row.id)).toBe(true)
    expect(await repo.findById(row.id)).toBeNull()
  })
})
