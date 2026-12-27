/** Theme search on Postgres: right puzzles, blocked ones left out, all found from any starting point. */
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { createTemporaryDatabase, useAsAppDatabase } from '../../test-utils/temporary-postgres.js'

let temporary, database, findPuzzleCandidates, loader
const everything = { themes: [], minRating: 0, maxRating: 5000, minPopularity: 0, limit: 1 }

beforeAll(async () => {
  temporary = await createTemporaryDatabase()
  database = await useAsAppDatabase(temporary.url)
  ;({ findPuzzleCandidates } = await import('../../src/database/puzzle-search.js'))
  ;({ databaseLoader: loader } = await import('../../src/database/DatabaseLoader.js'))
  loader.load()
  await database.run(`INSERT INTO puzzles (id, fen, moves, rating, popularity, themes)
    SELECT 'p' || n, 'fen', 'e2e4', 1000 + n, 50 + n, CASE WHEN n % 2 = 0 THEN 'fork,short' ELSE 'pin,forkish' END FROM generate_series(1, 40) n`)
})
afterAll(async () => {
  await database?.close()
  await temporary?.drop()
})

describe('puzzle search', () => {
  it('matches whole theme names, any of the wanted ones', async () => {
    const search = (themes) => findPuzzleCandidates(database, { ...everything, themes, limit: 5 })
    expect(await search(['fork'])).toHaveLength(20)
    expect(await search(['fork', 'pin'])).toHaveLength(40)
    expect(await search(['unknown'])).toEqual([])
  })

  it('goes on from the beginning when the starting point is near the end', async () => {
    for (const start of ['00000000', '80000000', 'ffffffff']) {
      const ids = await findPuzzleCandidates(database, { ...everything, limit: 2, start })
      expect(new Set(ids).size, start).toBe(40)
    }
  })

  it('keeps to rating and popularity, and leaves blocked puzzles out', async () => {
    const ids = await findPuzzleCandidates(database, { ...everything, minRating: 1010, maxRating: 1012, minPopularity: 61, blockedIds: new Set(['p12']) })
    expect(ids).toEqual(['p11'])
  })

  it('serves the loader with random picks', async () => {
    const seen = new Set()
    for (let i = 0; i < 30; i++) {
      const rows = await loader.queryPuzzles({ themes: ['fork'], minRating: 0, maxRating: 5000, minPopularity: 0, limit: 1 })
      seen.add(rows[0].id)
    }
    expect(seen.size).toBeGreaterThan(3)
  })
})
