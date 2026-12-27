/**
 * game-analyses.js — Game Analysis routes (admin + students; data owner-scoped).
 * Server stores PGN + cached analysis only; the engine runs in the browser.
 */

import { Hono } from 'hono'
import { database } from '../database/SqliteDatabase.js'
import { GameAnalysisRepository } from '../analysis/game-analysis-repository.js'
import { wholeNumberProblem } from '../shared/whole-numbers.js'
import { parsePgnText } from '../analysis/pgn-header-parser.js'

const MAX_PGN_BYTES = 2 * 1024 * 1024 // 2 MB of PGN text per request
const MAX_GAMES = 100 // cap games created per request
const MAX_ANALYSIS_BYTES = 5 * 1024 * 1024 // 5 MB cap on stored analysis JSON

const repo = new GameAnalysisRepository(database)
const games = new Hono()

/** Resolve a game by id and enforce ownership (admins bypass). Returns row or null (after replying). */
async function loadOwned(c) {
  const row = await repo.findById(c.req.param('id'))
  const user = c.get('user')
  if (!row) {
    c.set('_err', c.json({ success: false, error: 'Not found' }, 404))
    return null
  }
  if (row.owner_user_id !== user.id && user.role !== 'admin') {
    c.set('_err', c.json({ success: false, error: 'Forbidden' }, 403))
    return null
  }
  return row
}

/** Create N game records from PGN text. Shared by POST / and POST /upload. */
async function createFromText(c, text) {
  if (!text || text.length > MAX_PGN_BYTES) {
    return c.json({ success: false, error: 'PGN missing or too large (max 2MB)' }, 400)
  }
  const parsed = parsePgnText(text, MAX_GAMES)
  if (parsed.length === 0) {
    return c.json({ success: false, error: 'No valid games found in PGN' }, 400)
  }
  const ownerUserId = c.get('user').id
  const created = []
  for (const g of parsed) {
    created.push(await repo.create({ ownerUserId, ...g }))
  }
  return c.json({ success: true, data: created }, 201)
}

// POST / — create from pasted PGN text { pgn }
games.post('/', async (c) => {
  try {
    const body = await c.req.json()
    return await createFromText(c, body && body.pgn)
  } catch {
    return c.json({ success: false, error: 'Invalid request body' }, 400)
  }
})

// POST /upload — create from one or more uploaded .pgn files
games.post('/upload', async (c) => {
  try {
    const body = await c.req.parseBody({ all: true })
    const raw = body['file']
    const files = Array.isArray(raw) ? raw : raw ? [raw] : []
    if (files.length === 0) return c.json({ success: false, error: 'No file uploaded' }, 400)

    let combined = ''
    for (const f of files) {
      if (typeof f === 'string') continue
      combined += '\n\n' + (await f.text())
      if (combined.length > MAX_PGN_BYTES) break
    }
    return await createFromText(c, combined.trim())
  } catch {
    return c.json({ success: false, error: 'Upload failed' }, 400)
  }
})

// GET / — list caller's games (admin sees all)
games.get('/', async (c) => {
  const user = c.get('user')
  const { limit, offset } = c.req.query()
  const rows = await repo.listByOwner({
    ownerId: user.id,
    isAdmin: user.role === 'admin',
    limit: parseInt(limit, 10) || 100,
    offset: parseInt(offset, 10) || 0
  })
  return c.json({ success: true, data: rows })
})

// GET /:id — full record (incl. pgn + analysis_json)
games.get('/:id', async (c) => {
  const row = await loadOwned(c)
  if (!row) return c.get('_err')
  return c.json({ success: true, data: row })
})

// PUT /:id/analysis — persist computed analysis
games.put('/:id/analysis', async (c) => {
  const row = await loadOwned(c)
  if (!row) return c.get('_err')
  let body
  try {
    body = await c.req.json()
  } catch {
    return c.json({ success: false, error: 'Invalid body' }, 400)
  }
  const problem = wholeNumberProblem(body, ['depth'])
  if (problem) return c.json({ success: false, error: problem }, 400)
  const analysisJson = typeof body.analysis === 'string' ? body.analysis : JSON.stringify(body.analysis || {})
  if (analysisJson.length > MAX_ANALYSIS_BYTES) {
    return c.json({ success: false, error: 'Analysis payload too large' }, 400)
  }
  const updated = await repo.saveAnalysis(row.id, {
    analysisJson,
    accuracyWhite: body.accuracyWhite,
    accuracyBlack: body.accuracyBlack,
    engine: body.engine,
    depth: body.depth
  })
  return c.json({ success: true, data: updated })
})

// DELETE /:id
games.delete('/:id', async (c) => {
  const row = await loadOwned(c)
  if (!row) return c.get('_err')
  await repo.delete(row.id)
  return c.json({ success: true })
})

export default games
