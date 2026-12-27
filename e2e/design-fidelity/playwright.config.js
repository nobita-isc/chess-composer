/**
 * Compares the running client with the approved artboards.
 * Uses its own port and canned API answers, so it can run next to the dev servers.
 */

import { defineConfig, devices } from '@playwright/test'
import path from 'path'
import { fileURLToPath } from 'url'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..')
export const PORT = 3100

export default defineConfig({
  testDir: '.',
  outputDir: path.join(root, 'test-results/design-fidelity'),
  timeout: 20000,
  workers: 3,
  fullyParallel: true,
  reporter: [['list']],
  use: { ...devices['Desktop Chrome'], baseURL: `http://localhost:${PORT}` },
  webServer: {
    command: `npx vite --port ${PORT} --strictPort`,
    cwd: path.join(root, 'packages/client'),
    env: { BROWSER: 'none' },
    port: PORT,
    reuseExistingServer: false
  }
})
