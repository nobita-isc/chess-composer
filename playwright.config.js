/**
 * playwright.config.js
 * Chromium-only Playwright configuration for chess-composer e2e tests.
 * webServer clones the DB and starts the API server on it; global setup adds the test users,
 * global teardown removes the clone. Own ports: the dev servers can keep running.
 */

import { defineConfig, devices } from '@playwright/test';
import { API_PORT as SERVER_PORT, CLIENT_PORT } from './e2e/helpers/ports.js';
import { serverEnv } from './e2e/helpers/test-database.js';

export default defineConfig({
  testDir: 'e2e',
  // These have their own configs.
  testIgnore: ['design-fidelity/**', 'built-app/**', 'images/**'],
  timeout: 30000,
  retries: process.env.CI ? 2 : 0,
  reporter: [['list'], ['html', { open: 'never' }]],

  use: {
    baseURL: `http://localhost:${CLIENT_PORT}`,
    trace: 'on-first-retry',
  },

  projects: [
    {
      name: 'chromium',
      use: { ...devices['Desktop Chrome'] },
    },
  ],

  // Boot the API server with the cloned test DB
  webServer: [
    {
      // Playwright starts the servers before globalSetup, so the copy of the DB is made here.
      command: 'node e2e/helpers/clone-db.js && npm run start -w @chess-composer/server',
      port: SERVER_PORT,
      timeout: 30000,
      // NEVER reuse: a dev server on this port is bound to the MAIN DB and will be polluted by API-based seeding.
      reuseExistingServer: false,
      env: {
        ...serverEnv,
        NODE_ENV: 'test',
        PORT: String(SERVER_PORT),
      },
    },
    {
      command: `npm run dev -w @chess-composer/client -- --port ${CLIENT_PORT} --strictPort`,
      env: { API_PORT: String(SERVER_PORT), BROWSER: 'none' },
      port: CLIENT_PORT,
      timeout: 30000,
      reuseExistingServer: false,
    },
  ],

  globalSetup: './e2e/global-setup.js',
  globalTeardown: './e2e/global-teardown.js',
});
