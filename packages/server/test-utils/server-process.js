/** Starts the real server for a test, on a free port, with nothing of this shell's settings. */

import { spawn } from 'child_process'
import { createServer } from 'net'
import { fileURLToPath } from 'url'

const ENTRY = fileURLToPath(new URL('../src/index.js', import.meta.url))

const freePort = () => new Promise((resolve) => {
  const probe = createServer().listen(0, () => {
    const { port } = probe.address()
    probe.close(() => resolve(port))
  })
})

/**
 * @param {Record<string, string>} env
 * @returns {Promise<{ base: string, output: () => string, exited: Promise<number|null>, stop: () => Promise<number|null> }>}
 *   resolves when the server answers or has ended
 */
export async function startServer(env) {
  const port = await freePort()
  const child = spawn(process.execPath, [ENTRY], { env: { PATH: process.env.PATH, PORT: String(port), ...env } })
  let text = ''
  child.stdout.on('data', (data) => { text += data })
  child.stderr.on('data', (data) => { text += data })
  let running = true
  const exited = new Promise((resolve) => child.on('exit', (code) => { running = false; resolve(code) }))
  const base = `http://127.0.0.1:${port}`
  while (running && !await fetch(`${base}/health`).then((r) => r.ok, () => false)) {
    await new Promise((resolve) => setTimeout(resolve, 50))
  }
  return { base, output: () => text, exited, stop: () => { child.kill('SIGTERM'); return exited } }
}
