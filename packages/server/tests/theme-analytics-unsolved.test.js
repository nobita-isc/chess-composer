/** A puzzle tried but never solved counts as a miss for its theme; an untouched one does not count. */
import { expect, it, vi } from 'vitest'

const assignment = { puzzle_results: '1,,', puzzle_wrongs: '2,1,0', score: 0.5, total_puzzles: 3, puzzle_ids: 'p1,p2,p3' }
vi.mock('../src/database/SqliteDatabase.js', () => ({
  database: { query: async (sql) => (sql.includes('student_exercises') ? [assignment] : ['p1', 'p2', 'p3'].map((id) => ({ id, themes: 'fork' }))) }
}))
const { ThemeAnalyticsService } = await import('../src/exercises/ThemeAnalyticsService.js')

it('counts misses', async () => {
  const { themes } = await new ThemeAnalyticsService().getStudentThemeAnalytics('s1')
  expect(themes).toMatchObject([{ theme: 'fork', attempted: 2, correct: 1, accuracy: 50 }])
})
