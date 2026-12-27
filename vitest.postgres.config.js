/** Tests on a real Postgres. Each file makes and drops its own database on the server of TEST_DATABASE_URL. */
import { defineConfig } from 'vitest/config'

if (!process.env.TEST_DATABASE_URL) {
  throw new Error('Set TEST_DATABASE_URL to a Postgres where databases may be created: see docs/testing-guide.md')
}

export default defineConfig({
  test: {
    globals: true,
    environment: 'node',
    include: ['packages/server/tests/postgres/**/*.test.js'],
    testTimeout: 20000,
    hookTimeout: 30000
  }
})
