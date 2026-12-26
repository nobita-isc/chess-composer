/**
 * game-analysis-repository.js
 * Data access for the Game Analysis feature. Rows are owner-scoped; admins may see all.
 * analysis_json holds the engine results computed in the browser (cached, not recomputed server-side).
 */

function generateId(prefix) {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).substring(2, 8)}`
}

// Columns returned in list views (omit the heavy pgn + analysis_json blobs).
const SUMMARY_COLS =
  'id, owner_user_id, title, white, black, result, eco, status, engine, depth, accuracy_white, accuracy_black, created_at, updated_at'

export class GameAnalysisRepository {
  constructor(database) {
    this.db = database
  }

  /** Insert a pending game record. */
  async create({ ownerUserId, title, white, black, result, eco, pgn }) {
    const id = generateId('ga')
    const now = new Date().toISOString()
    await this.db.run(
      `INSERT INTO game_analyses
         (id, owner_user_id, title, white, black, result, eco, pgn, status, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'pending', ?, ?)`,
      [id, ownerUserId, title || '', white || '', black || '', result || '', eco || '', pgn, now, now]
    )
    return this.findById(id)
  }

  /** List summaries for a user (admins see all). */
  async listByOwner({ ownerId, isAdmin = false, limit = 100, offset = 0 }) {
    const where = isAdmin ? '' : 'WHERE owner_user_id = ?'
    const params = isAdmin ? [] : [ownerId]
    params.push(Number(limit), Number(offset))
    return this.db.query(
      `SELECT ${SUMMARY_COLS} FROM game_analyses ${where} ORDER BY created_at DESC LIMIT ? OFFSET ?`,
      params
    )
  }

  /** Full row including pgn + analysis_json. */
  async findById(id) {
    return this.db.queryOne('SELECT * FROM game_analyses WHERE id = ?', [id])
  }

  /** Persist computed analysis and mark the game done. */
  async saveAnalysis(id, { analysisJson, accuracyWhite, accuracyBlack, engine, depth, status = 'done' }) {
    const now = new Date().toISOString()
    const res = await this.db.run(
      `UPDATE game_analyses
         SET analysis_json = ?, accuracy_white = ?, accuracy_black = ?, engine = ?, depth = ?, status = ?, updated_at = ?
       WHERE id = ?`,
      [
        analysisJson,
        accuracyWhite ?? null,
        accuracyBlack ?? null,
        engine || null,
        depth ?? null,
        status,
        now,
        id
      ]
    )
    if (res.changes === 0) return null
    return this.findById(id)
  }

  /** Delete a game record. */
  async delete(id) {
    const res = await this.db.run('DELETE FROM game_analyses WHERE id = ?', [id])
    return res.changes > 0
  }
}
