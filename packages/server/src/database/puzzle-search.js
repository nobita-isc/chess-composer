/**
 * Random puzzle search on Postgres, without a puzzle list in memory.
 * It starts at a random point of the hash order and takes the next matches, so that common themes need no
 * full sort; the caller picks at random among the candidates. Uses the indexes of migration 015.
 */

const HASH = 'left(md5(id), 8)'
/** More candidates than wanted: neighbours in the hash order would else always come together. */
const CANDIDATES_PER_PUZZLE = 20

const randomHash = () => Math.floor(Math.random() * 0x100000000).toString(16).padStart(8, '0')

/**
 * @param {{ query: Function }} db
 * @param {{ themes: string[], minRating: number, maxRating: number, minPopularity: number, limit: number,
 *   blockedIds?: Iterable<string>, start?: string }} filter - start: 8 hex digits, random by default
 * @returns {Promise<string[]>} up to 20 times `limit` ids
 */
export async function findPuzzleCandidates(db, { themes, minRating, maxRating, minPopularity, limit, blockedIds = [], start = randomHash() }) {
  const wanted = limit * CANDIDATES_PER_PUZZLE
  const conditions = ['rating BETWEEN ? AND ?', 'popularity >= ?', 'id <> ALL(?::text[])']
  const params = [Math.ceil(minRating), Math.floor(maxRating), Math.ceil(minPopularity), [...blockedIds]]
  if (themes.length > 0) {
    conditions.push("string_to_array(themes, ',') && ?::text[]")
    params.push(themes)
  }
  const part = async (comparison, count) => (await db.query(
    `SELECT id FROM puzzles WHERE ${conditions.join(' AND ')} AND ${HASH} ${comparison} ? ORDER BY ${HASH} LIMIT ?`,
    [...params, start, count]
  )).map((row) => row.id)

  const ids = await part('>=', wanted)
  if (ids.length < wanted) ids.push(...await part('<', wanted - ids.length)) // past the end: go on from the beginning
  return ids
}
