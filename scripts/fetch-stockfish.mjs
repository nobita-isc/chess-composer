/**
 * fetch-stockfish.mjs
 * Vendors a Stockfish engine into packages/client/public/stockfish/ for offline use.
 *
 * Run on a machine with internet access:
 *   node scripts/fetch-stockfish.mjs
 *
 * Primary: a MODERN self-contained build (Stockfish 18 "lite-single": small NNUE net baked in,
 * single-threaded, ~7 MB, no separate net file, no COOP/COEP headers) from the nmrugg/stockfish.js
 * GitHub releases. Writes engine.json so the wrapper auto-uses it regardless of version.
 * Fallback: the classic single-file stockfish.js (older but works everywhere).
 */

import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const OUT_DIR = path.join(__dirname, '../packages/client/public/stockfish')

const RELEASES_API = 'https://api.github.com/repos/nmrugg/stockfish.js/releases?per_page=10'
const FALLBACK_URL = 'https://cdnjs.cloudflare.com/ajax/libs/stockfish.js/10.0.2/stockfish.js'

async function download(url, destName) {
  const res = await fetch(url, { headers: { 'User-Agent': 'node' }, redirect: 'follow' })
  if (!res.ok) throw new Error(`HTTP ${res.status} (${destName})`)
  const buf = Buffer.from(await res.arrayBuffer())
  fs.writeFileSync(path.join(OUT_DIR, destName), buf)
  process.stdout.write(`  ✓ ${destName} (${(buf.length / 1024 / 1024).toFixed(1)} MB)\n`)
}

/** Find the lite-single .js + .wasm assets in the latest release that has them. */
async function findModernAssets() {
  const res = await fetch(RELEASES_API, { headers: { 'User-Agent': 'node' } })
  if (!res.ok) return null
  for (const rel of await res.json()) {
    const js = (rel.assets || []).find((a) => /lite-single\.js$/.test(a.name))
    const wasm = (rel.assets || []).find((a) => /lite-single\.wasm$/.test(a.name))
    if (js && wasm) return { tag: rel.tag_name, js, wasm }
  }
  return null
}

async function main() {
  fs.mkdirSync(OUT_DIR, { recursive: true })
  let modern = false

  process.stdout.write('Fetching modern Stockfish (lite-single)…\n')
  try {
    const a = await findModernAssets()
    if (a) {
      await download(a.wasm.browser_download_url, a.wasm.name)
      await download(a.js.browser_download_url, a.js.name)
      fs.writeFileSync(path.join(OUT_DIR, 'engine.json'), JSON.stringify({ main: a.js.name, source: a.tag }))
      process.stdout.write(`Modern engine vendored: ${a.js.name} (${a.tag})\n`)
      modern = true
    } else {
      process.stdout.write('  (no lite-single release asset found)\n')
    }
  } catch (err) {
    process.stdout.write(`  modern fetch failed: ${err.message}\n`)
  }

  process.stdout.write('Vendoring fallback stockfish.js…\n')
  await download(FALLBACK_URL, 'stockfish.js')

  if (!modern && fs.existsSync(path.join(OUT_DIR, 'engine.json'))) {
    fs.rmSync(path.join(OUT_DIR, 'engine.json')) // stale manifest from a prior run
  }
  process.stdout.write(`Done. Engine: ${modern ? 'modern lite-single' : 'fallback stockfish.js'}\n`)
}

main().catch((err) => {
  process.stderr.write(`fetch-stockfish failed: ${err.message}\n`)
  process.exit(1)
})
