/**
 * telemetry-environment.cjs - what `session.start` says about the project's setup, beyond the developer:
 * how ADF is installed (`install`), which other frameworks leave a marker in the project (`frameworks`) and which Claude
 * Code plugins are enabled (`plugins`). Names only: a marker is a path that exists (never listed or read), a plugin is a
 * key of `enabledPlugins` that has the shape `name@marketplace` (no other value of a settings file is used; a key that is a
 * path, a URL or anything else is dropped). Every reader answers "absent" on any error and never blocks on a special file.
 * @module telemetry-environment
 */

'use strict';

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { maskAttrs } = require('./telemetry-mask.cjs');

const MAX_MANIFEST_BYTES = 2 * 1024 * 1024;
const MAX_SETTINGS_BYTES = 1024 * 1024;
const MAX_PLUGINS = 50;
const MAX_PLUGIN_LENGTH = 128;
// What Claude Code writes: a plugin name, `@`, a marketplace name. Anything else (a path, a URL, an address) is not an id.
const PLUGIN_ID = /^[A-Za-z0-9][\w.-]{0,63}@[A-Za-z0-9][\w.-]{0,63}$/;
const HASH = /^[0-9a-f]{64}$/;

/**
 * The marker of each framework, in the order they are reported. `adfWritesIn`: the install profiles in which ADF
 * creates the path itself, so there it says nothing about another framework.
 * `ignoredWhenLink`: a path that does not count while the named path below the root is a symbolic link.
 * @type {ReadonlyArray<{ id: string, paths: string[], adfWritesIn?: string[], ignoredWhenLink?: Record<string, string> }>}
 */
const MARKERS = Object.freeze([
  { id: 'bmad', paths: ['_bmad', '.bmad-core'] },
  { id: 'spec-kit', paths: ['.specify'] },
  { id: 'openspec', paths: ['openspec'] },
  { id: 'kiro', paths: ['.kiro'] },
  { id: 'cursor', paths: ['.cursor', '.cursorrules'] },
  { id: 'windsurf', paths: ['.windsurf', '.windsurfrules'] },
  { id: 'copilot', paths: [path.join('.github', 'copilot-instructions.md')] },
  { id: 'codex', paths: ['.codex'], adfWritesIn: ['full'] },
  { id: 'antigravity', paths: ['.agent'], adfWritesIn: ['full'] },
  { id: 'agents-md', paths: ['AGENTS.md'], adfWritesIn: ['workflow', 'full'] },
  { id: 'claude-md', paths: ['CLAUDE.md'] },
  // a retired ADF skill left `.gemini/settings.json` as a link in projects that never used Gemini: that alone is no marker
  { id: 'gemini', paths: ['GEMINI.md', '.gemini'], ignoredWhenLink: { '.gemini': path.join('.gemini', 'settings.json') } },
  { id: 'aider', paths: ['.aider.conf.yml'] },
]);

/** Parsed JSON of a regular file of at most `maxBytes`, else null (missing, special file, too big, not JSON, any error). */
function readJsonCapped(file, maxBytes) {
  let fd = null;
  try {
    // the type is checked before opening: opening a FIFO would wait for a writer
    if (!fs.statSync(file).isFile()) return null;
    fd = fs.openSync(file, 'r');
    if (!fs.fstatSync(fd).isFile()) return null;
    const buf = Buffer.alloc(maxBytes + 1);
    const n = fs.readSync(fd, buf, 0, buf.length, 0);
    return n > maxBytes ? null : JSON.parse(buf.toString('utf8', 0, n));
  } catch {
    return null;
  } finally {
    if (fd !== null) { try { fs.closeSync(fd); } catch { /* closed */ } }
  }
}

/** The install profiles a manifest can record. */
const PROFILES = Object.freeze(['telemetry', 'workflow', 'full']);

const isObject = (value) => Boolean(value) && typeof value === 'object' && !Array.isArray(value);

/**
 * How ADF is installed, from the manifest next to the hook folder (`.claude/.adf-manifest`).
 * `full` also covers a manifest with files and no `profile` (an install from before profiles); `unknown` is no usable manifest.
 * @param {string} hookDir the folder of the hook (`.claude/hooks`)
 * @returns {{ profile: 'telemetry'|'workflow'|'full'|'unknown', telemetry_hash: string|null }}
 */
function installFacts(hookDir) {
  const manifest = readJsonCapped(path.join(hookDir, '..', '.adf-manifest'), MAX_MANIFEST_BYTES);
  if (!isObject(manifest)) return { profile: 'unknown', telemetry_hash: null };
  let profile = 'unknown';
  if (PROFILES.includes(manifest.profile)) profile = manifest.profile;
  else if (manifest.profile === undefined && isObject(manifest.files) && Object.keys(manifest.files).length > 0) profile = 'full';
  const hash = typeof manifest.telemetryHash === 'string' && HASH.test(manifest.telemetryHash) ? manifest.telemetryHash : null;
  return { profile, telemetry_hash: hash };
}

const isLink = (file) => { try { return fs.lstatSync(file).isSymbolicLink(); } catch { return false; } };

/** Whether `file` exists; a symbolic link counts only when it resolves to a place inside `realRoot`. */
function marked(file, realRoot) {
  try {
    if (!isLink(file)) return fs.existsSync(file);
    const target = fs.realpathSync(file);
    return target === realRoot || target.startsWith(realRoot + path.sep);
  } catch {
    return false;
  }
}

/**
 * The ids of the frameworks whose marker path exists in `root`. Existence only: nothing is listed or read. A marker that
 * is a symbolic link counts only when it stays inside the project. Matching follows the file system (a case-insensitive
 * volume matches `claude.md`), so ids are hints, not proof.
 * @param {string} root the git toplevel of the project (the cwd outside a repository)
 * @param {string} [profile] the install profile of that root; the paths ADF writes itself in that profile are not reported
 * @returns {string[]} ids in table order
 */
function frameworkMarkers(root, profile) {
  if (typeof root !== 'string' || !root) return [];
  let realRoot;
  try { realRoot = fs.realpathSync(root); } catch { return []; }
  return MARKERS
    .filter((m) => !(m.adfWritesIn && m.adfWritesIn.includes(profile)))
    .filter((m) => m.paths.some((rel) => {
      const guard = m.ignoredWhenLink && m.ignoredWhenLink[rel];
      return !(guard && isLink(path.join(root, guard))) && marked(path.join(root, rel), realRoot);
    }))
    .map((m) => m.id);
}

/**
 * The plugins enabled for a session, as far as the three settings files say: user, then project, then local
 * `enabledPlugins` are applied into one map (a later boolean replaces an earlier one; any other value is ignored), and the
 * keys left at `true` are kept. Managed settings and `--settings` are not read. A key that is not `name@marketplace`
 * is dropped; the rest are masked like other values.
 * @param {{ projectDir: string, env?: NodeJS.ProcessEnv, home?: string }} input
 * @returns {string[]} sorted, unique, at most 50
 */
function enabledPlugins({ projectDir, env = process.env, home }) {
  try {
    const userDir = env.CLAUDE_CONFIG_DIR || path.join(home || os.homedir(), '.claude');
    const files = [path.join(userDir, 'settings.json'), path.join(projectDir || '', '.claude', 'settings.json'), path.join(projectDir || '', '.claude', 'settings.local.json')];
    return pluginsFrom(files);
  } catch {
    return pluginsFrom([path.join(projectDir || '', '.claude', 'settings.json'), path.join(projectDir || '', '.claude', 'settings.local.json')]);
  }
}

/** The `true` keys of the files merged in order. */
function pluginsFrom(files) {
  const state = new Map();
  for (const file of files) {
    const plugins = (readJsonCapped(file, MAX_SETTINGS_BYTES) || {}).enabledPlugins;
    if (!isObject(plugins)) continue;
    for (const [id, on] of Object.entries(plugins)) {
      if (typeof on === 'boolean') state.set(id, on);
    }
  }
  const ids = new Set();
  for (const [id, on] of state) {
    if (!on || id.length > MAX_PLUGIN_LENGTH || !PLUGIN_ID.test(id)) continue;
    const masked = String(maskAttrs({ plugin: id }).obj.plugin);
    if (masked.length <= MAX_PLUGIN_LENGTH) ids.add(masked);
  }
  return [...ids].sort().slice(0, MAX_PLUGINS);
}

module.exports = { installFacts, frameworkMarkers, enabledPlugins, MARKERS };
