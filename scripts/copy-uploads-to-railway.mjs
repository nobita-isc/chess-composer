/**
 * Copies uploaded files to the Railway volume, one by one: replacing a whole folder would remove files uploaded in the app.
 * A file with the same size is already there; another size means that an earlier copy was interrupted.
 */

import { spawnSync } from 'child_process'
import fs from 'fs'
import path from 'path'
import { UPLOADS_DIR } from '../packages/server/src/config/uploads-dir.js'

const volume = process.argv[2]
const FOLDERS = ['', 'courses', 'videos'] // answers of students lie in the folder itself

const railway = (args, stdio) => spawnSync('railway', ['volume', 'files', '--volume', volume, ...args], { encoding: 'utf-8', stdio })

function sizesOnRailway(folder) {
  const { status, stdout } = railway(['list', `/${folder}`, '--json'], ['ignore', 'pipe', 'inherit'])
  if (status !== 0) {
    console.error(`STOP: could not read /${folder} on Railway. The app must have started there once: npm run railway -- deploy`)
    process.exit(1)
  }
  return new Map(JSON.parse(stdout).files.map(({ name, size }) => [name, size]))
}

const counts = { copied: 0, 'already there': 0, failed: 0 }
for (const folder of FOLDERS) {
  const dir = path.join(UPLOADS_DIR, folder)
  const files = fs.existsSync(dir) ? fs.readdirSync(dir, { withFileTypes: true }).filter((entry) => entry.isFile() && !entry.name.startsWith('.')) : []
  if (files.length === 0) continue
  const there = sizesOnRailway(folder)
  for (const { name } of files) {
    const file = path.join(dir, name)
    if (there.get(name) === fs.statSync(file).size) { counts['already there'] += 1; continue }
    const { status, signal } = railway(['upload', '--overwrite', file, path.posix.join('/', folder, name)], ['ignore', 'inherit', 'inherit'])
    if (signal) process.exit(130)
    counts[status === 0 ? 'copied' : 'failed'] += 1
    if (status !== 0) console.error(`Not copied: ${path.join(folder, name)}`)
  }
}
console.log(`From ${UPLOADS_DIR}: ${Object.entries(counts).map(([what, n]) => `${n} ${what}`).join(', ')}.`)
if (counts.copied > 0) console.log('The app finds new files when it starts. Restart it now: railway restart --service web')
if (counts.failed > 0) process.exitCode = 1
