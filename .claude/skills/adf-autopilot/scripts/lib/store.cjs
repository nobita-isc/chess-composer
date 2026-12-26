'use strict';

/** Autopilot's files: where they live, how they are validated, and every write under one lock. */

const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');
const { acquireFileLock, releaseFileLock } = require('../../../../hooks/lib/adf-config-utils.cjs');

const EVERY_MINUTES = [15, 20, 30, 60, 120, 180, 240, 360, 720];
/** Claude Code sets this to 1 in a session a person attends and to 0 under `claude -p` (seen in 2.1.355, undocumented). */
const isAttended = (env) => env.CLAUDE_CODE_SESSION_ATTENDED === '1';
const isCronOff = (env) => !['', '0', 'false'].includes(String(env.CLAUDE_CODE_DISABLE_CRON || '').toLowerCase());

/** The scheduled prompt. It also identifies the job, so it never changes with the settings. */
const PROMPT = 'Autopilot check, unattended, nobody can answer: read .claude/skills/adf-autopilot/SKILL.md and do the hourly check';
const DEFAULTS = { enabled: false, everyMinutes: 60, dailyHour: 18, remindHours: 24, followUpMinutes: 3, githubLogin: null, deployLogin: null };
const LOCK_WAIT_MS = 1000;
const MAX_LOGINS = 10; // GitHub assigns an issue to at most ten people

const isDir = (p) => { try { return fs.statSync(p).isDirectory(); } catch { return false; } };
const real = (p) => { try { return fs.realpathSync(p); } catch { return path.resolve(p); } };

function gitPaths(dir) {
  try {
    const out = execFileSync('git', ['-C', dir, 'rev-parse', '--path-format=absolute', '--show-toplevel', '--git-dir', '--git-common-dir'],
      { encoding: 'utf8', timeout: 5000, windowsHide: true, stdio: ['ignore', 'pipe', 'ignore'] });
    const [top, gitDir, common] = out.trim().split(/\r?\n/).map(real);
    return { top, gitDir, common };
  } catch { return null; }
}

/** Nearest folder at or above `from` that holds .claude/. ~/.claude is Claude Code's own folder, not a project. */
function nearestProject(from, home) {
  for (let dir = from; ; dir = path.dirname(dir)) {
    if (dir !== home && isDir(path.join(dir, '.claude'))) return dir;
    if (dir === path.dirname(dir)) return null;
  }
}

function need(root) {
  if (!root) throw new Error('no .claude/ folder here or above: run this inside a project that has ADF');
  return root;
}

/**
 * The project whose state is used. A linked worktree maps to the same folder of the main worktree, so all worktrees share one queue.
 * @returns {{ root: string, linked: boolean }}
 */
function findProject(cwd, { home = os.homedir() } = {}) {
  const from = real(cwd);
  const git = gitPaths(from);
  if (git && git.gitDir !== git.common && path.basename(git.common) === '.git') {
    // map first, then search: the project's .claude/ may be ignored by git, or lie above a member repository
    return { root: need(nearestProject(path.join(path.dirname(git.common), path.relative(git.top, from)), real(home))), linked: true };
  }
  return { root: need(nearestProject(from, real(home))), linked: false };
}

const stateDir = (root) => path.join(root, '.claude', 'autopilot');
/**
 * Where Claude writes the text of a message: outside .claude/, because Claude Code asks before every write in there, whatever the allow rules say,
 * and an unattended check would wait at that prompt. One file per session.
 */
const messageFile = (root, session) => path.join(root, '.adf-autopilot', `message-${session || 'none'}.json`);

/** Makes the message folder, ignored by git. */
function prepareMessages(root) {
  const dir = path.dirname(messageFile(root, ''));
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, '.gitignore'), '*\n');
}

const files = (root) => {
  const dir = stateDir(root);
  return { dir, config: path.join(dir, 'config.json'), queue: path.join(dir, 'queue.json'), loop: path.join(dir, 'loop.json') };
};

/** Missing file: `fallback`. A file that is not a JSON object is an error, never silently replaced. */
function readJson(file, fallback) {
  let text;
  try { text = fs.readFileSync(file, 'utf8'); } catch (e) {
    if (e.code === 'ENOENT') return fallback;
    throw new Error(`cannot read ${path.basename(file)}: ${e.code}`);
  }
  let value;
  try { value = JSON.parse(text); } catch { value = null; }
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error(`${path.basename(file)} is not valid JSON: fix or restore it`);
  return value;
}

function writeJson(file, value) {
  const tmp = `${file}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, `${JSON.stringify(value, null, 2)}\n`);
  fs.renameSync(tmp, file);
}

/** Runs `fn` while holding the lock. The lock goes stale after 5 s, so nothing slow (no network) may run inside. */
function withLock(root, fn) {
  const lock = acquireFileLock(path.join(stateDir(root), 'lock'), { timeoutMs: LOCK_WAIT_MS });
  if (!lock) throw new Error('autopilot state is locked by another process: try again');
  try { return fn(); } finally { releaseFileLock(lock); }
}

/** Reads one state file, lets `fn` change it, writes it back; all under the lock. */
function update(root, name, fallback, fn) {
  return withLock(root, () => {
    const file = files(root)[name];
    const value = readJson(file, fallback);
    const result = fn(value);
    writeJson(file, value);
    return result;
  });
}

const intIn = (v, min, max) => Number.isInteger(v) && v >= min && v <= max;

/** Settings with defaults applied. An invalid value throws and names the key. */
function checkConfig(raw) {
  const c = { ...DEFAULTS, ...raw };
  const bad = (key, want) => { throw new Error(`config.json: ${key} must be ${want}`); };
  if (typeof c.enabled !== 'boolean') bad('enabled', 'true or false');
  if (!EVERY_MINUTES.includes(c.everyMinutes)) bad('everyMinutes', `one of ${EVERY_MINUTES.join(', ')}`);
  if (c.dailyHour !== null && !intIn(c.dailyHour, 0, 23)) bad('dailyHour', 'a whole number from 0 to 23, or null');
  if (c.remindHours !== null && !intIn(c.remindHours, 1, 8760)) bad('remindHours', 'a whole number of hours from 1, or null');
  if (c.followUpMinutes !== null && !intIn(c.followUpMinutes, 2, 59)) bad('followUpMinutes', 'a whole number from 2 to 59, or null');
  if (c.language !== undefined && (typeof c.language !== 'string' || !c.language.trim())) bad('language', 'a language name');
  if (c.githubLogin !== null) {
    const logins = Array.isArray(c.githubLogin) ? c.githubLogin : [c.githubLogin];
    if (!logins.length || logins.length > MAX_LOGINS || !logins.every(isLogin)) bad('githubLogin', `a GitHub login, a list of 1 to ${MAX_LOGINS} of them, or null`);
  }
  if (c.deployLogin !== null && !(isLogin(c.deployLogin) && loginsOf(c).some((l) => isSame(l, c.deployLogin)))) bad('deployLogin', 'one login that is in githubLogin too, or null (off)');
  return c;
}

const isLogin = (l) => typeof l === 'string' && /^[a-z\d][\w-]{0,99}$/i.test(l);
const isSame = (a, b) => String(a).toLowerCase() === String(b).toLowerCase();
/** Who may answer on GitHub, each once whatever the case; [] = off. */
const loginsOf = (config) => [config.githubLogin || []].flat().filter((l, i, all) => all.findIndex((x) => isSame(x, l)) === i);

/** The settings as written; throws when autopilot was never switched on here. */
function rawConfig(root) {
  const raw = readJson(files(root).config, null);
  if (!raw) throw new Error('autopilot is not set up in this project: the person switches it on with /adf-autopilot on');
  return raw;
}

/** Cron expression of the check. The minute comes from the folder, so projects on one machine do not all start together. */
function cronOf(root, everyMinutes) {
  let hash = 0;
  for (const ch of real(root)) hash = (hash * 31 + ch.codePointAt(0)) % 1000003;
  if (everyMinutes < 60) {
    const first = 1 + (hash % (everyMinutes - 1));
    return `${Array.from({ length: 60 / everyMinutes }, (_, i) => first + i * everyMinutes).join(',')} * * * *`;
  }
  const minute = 5 + (hash % 50) === 30 ? 31 : 5 + (hash % 50);
  return everyMinutes === 60 ? `${minute} * * * *` : `${minute} */${everyMinutes / 60} * * *`;
}

/** Cron expression of one run `minutes` from now. Minutes 0 and 30 are skipped: Claude Code may fire a one-shot job there early. */
function cronOnce(now, minutes) {
  const d = new Date(now + minutes * 60 * 1000);
  if (d.getMinutes() % 30 === 0) d.setMinutes(d.getMinutes() + 1);
  return `${d.getMinutes()} ${d.getHours()} ${d.getDate()} ${d.getMonth() + 1} *`;
}

module.exports = { PROMPT, isAttended, isCronOff, EVERY_MINUTES, DEFAULTS, findProject, stateDir, messageFile, prepareMessages, files, readJson, writeJson, withLock, update, checkConfig, loginsOf, rawConfig, cronOf, cronOnce };
