import { configDefaults, defineConfig } from 'vitest/config'

export default defineConfig({
  test: {
    globals: true,
    environment: 'node',
    include: ['packages/**/tests/**/*.test.js'],
    exclude: [...configDefaults.exclude, 'packages/server/tests/postgres/**', 'packages/server/tests/bucket/**'], // npm run test:postgres, test:bucket
    testTimeout: 10000,
    coverage: {
      provider: 'v8',
      include: ['packages/server/src/**/*.js'],
      exclude: ['**/node_modules/**', '**/tests/**', '**/dist/**'],
      reporter: ['text', 'text-summary', 'json-summary']
    }
  }
})
