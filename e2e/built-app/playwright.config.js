/** The built client served by the API server, as in production: npm run test:e2e:built */
import { defineConfig, devices } from '@playwright/test'
import { serverEnv } from '../helpers/test-database.js'

const PORT = Number(process.env.E2E_BUILT_PORT) || 3202

export default defineConfig({
  testDir: '.',
  timeout: 30000,
  reporter: 'list',
  use: { ...devices['Desktop Chrome'], baseURL: `http://localhost:${PORT}` },
  webServer: {
    command: 'npm run build && node e2e/helpers/clone-db.js && npm run start',
    cwd: '../..',
    port: PORT,
    timeout: 60000,
    reuseExistingServer: false,
    env: { ...serverEnv, NODE_ENV: 'test', PORT: String(PORT) }
  },
  globalTeardown: '../global-teardown.js'
})
