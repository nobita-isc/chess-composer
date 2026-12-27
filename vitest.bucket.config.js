/** Tests on a real S3 server. Each file makes its own bucket on the server of TEST_S3_ENDPOINT. */
import { defineConfig } from 'vitest/config'

if (!process.env.TEST_S3_ENDPOINT) {
  throw new Error('Set TEST_S3_ENDPOINT to an S3 server where buckets may be created: see docs/testing-guide.md')
}

export default defineConfig({
  test: {
    globals: true,
    environment: 'node',
    include: ['packages/server/tests/bucket/**/*.test.js'],
    testTimeout: 20000,
    hookTimeout: 30000
  }
})
