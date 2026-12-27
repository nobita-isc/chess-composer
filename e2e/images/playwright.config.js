/** The two images of production together, in Docker: npm run test:e2e:images */
import { defineConfig, devices } from '@playwright/test'
import { BASE } from './containers.js'

export default defineConfig({
  testDir: '..',
  testMatch: ['images/*.spec.js', 'built-app/service-worker.spec.js'],
  timeout: 60000,
  workers: 1, // one test replaces the api
  reporter: 'list',
  use: { ...devices['Desktop Chrome'], baseURL: BASE },
  globalSetup: './containers.js'
})
