/**
 * telemetry-account-identity.cjs - the six identity fields of `session.start` `attrs.identity`:
 * git user name, GitHub login (gh config on disk), GitHub name and public email (the flusher's cache),
 * Claude account email and name (`.claude.json`, or the email the app that opened the session names). Files only, no network, no `gh` process; `git` runs only through
 * the injected runner, so call it from async hooks. Nothing else of the files is kept: never a token.
 * @module telemetry-account-identity
 */

'use strict';

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const identity = require('./telemetry-identity.cjs');
const spool = require('./telemetry-spool.cjs');

const FIELDS = ['git_name', 'github_login', 'github_name', 'github_email', 'claude_email', 'claude_name'];
const MAX_VALUE = 256;
const MAX_CLAUDE_JSON_BYTES = 20 * 1024 * 1024;
const CACHE_FILE = 'identity-cache.json';
const LOGIN = /^[A-Za-z0-9_-]{1,64}$/;

/** @returns {Record<string, null>} the six fields, all null */
const nullIdentity = () => Object.fromEntries(FIELDS.map((f) => [f, null]));

/** A trimmed string of 1..256 characters, else null. */
function clean(value) {
  if (typeof value !== 'string') return null;
  const text = value.trim();
  return text ? text.slice(0, MAX_VALUE) : null;
}

/**
 * The gh config directory: GH_CONFIG_DIR, XDG_CONFIG_HOME/gh, %AppData%\GitHub CLI (Windows), ~/.config/gh.
 * @returns {string}
 */
function ghConfigDir(env, { home = os.homedir(), platform = process.platform } = {}) {
  if (env.GH_CONFIG_DIR) return env.GH_CONFIG_DIR;
  if (env.XDG_CONFIG_HOME) return path.join(env.XDG_CONFIG_HOME, 'gh');
  if (platform === 'win32' && env.APPDATA) return path.join(env.APPDATA, 'GitHub CLI');
  return path.join(home, '.config', 'gh');
}

const indentOf = (line) => /^ */.exec(line)[0].length;

/**
 * The `user:` of the top-level `github.com:` key of a gh `hosts.yml`: only the line at the first child indent counts, so the
 * `users:` map and every `oauth_token` below it are never read. Quotes and a trailing comment are removed.
 * @returns {string|null} a plausible login, else null
 */
function parseHostsUser(text) {
  const lines = String(text).split(/\r?\n/);
  let i = lines.findIndex((l) => /^github\.com:\s*(#.*)?$/.test(l));
  if (i < 0) return null;
  let child = -1;
  for (i += 1; i < lines.length; i += 1) {
    const line = lines[i];
    if (!line.trim() || /^\s*#/.test(line)) continue;
    const indent = indentOf(line);
    if (indent === 0) break; // the next top-level key
    if (child < 0) child = indent;
    if (indent !== child) continue;
    const m = /^\s*user:\s*(.*?)\s*$/.exec(line);
    if (!m) continue;
    const value = m[1].replace(/\s+#.*$/, '').replace(/^(["'])(.*)\1$/, '$2');
    return LOGIN.test(value) ? value : null;
  }
  return null;
}

/** @returns {string|null} the github.com login in the gh config on disk */
function githubLogin(env, opts) {
  try {
    return parseHostsUser(fs.readFileSync(path.join(ghConfigDir(env, opts), 'hosts.yml'), 'utf8'));
  } catch { return null; }
}

/** @returns {{ email: string|null, name: string|null }} `oauthAccount` of `.claude.json`; only those keys are kept */
function claudeAccount(env, home) {
  try {
    const file = path.join(env.CLAUDE_CONFIG_DIR || home, '.claude.json');
    if (fs.statSync(file).size > MAX_CLAUDE_JSON_BYTES) return { email: null, name: null };
    const account = JSON.parse(fs.readFileSync(file, 'utf8')).oauthAccount;
    if (!account || typeof account !== 'object') return { email: null, name: null };
    return { email: clean(account.emailAddress), name: clean(account.fullName) || clean(account.displayName) };
  } catch { return { email: null, name: null }; }
}

/** The flusher's cached GitHub profile, only when it belongs to `login` (a switched login never keeps the old name). */
function cachedProfile(env, login) {
  if (!login) return { name: null, email: null };
  const cache = spool.readStateFile(CACHE_FILE, env);
  if (!cache || typeof cache.login !== 'string' || cache.login.toLowerCase() !== login.toLowerCase()) return { name: null, email: null };
  return { name: clean(cache.name), email: clean(cache.email) };
}

/**
 * @param {{ cwd: string, env?: NodeJS.ProcessEnv, home?: string, platform?: string, run?: Function }} opts `run` is the git runner
 * @returns {Record<string, string|null>} the six fields; any source that fails gives null
 */
function accountIdentity({ cwd, env = process.env, home = os.homedir(), platform = process.platform, run = identity.runGit }) {
  const out = nullIdentity();
  try { out.git_name = clean(run(cwd, ['config', 'user.name'])); } catch { /* no git or no name */ }
  out.github_login = githubLogin(env, { home, platform });
  const profile = cachedProfile(env, out.github_login);
  out.github_name = profile.name;
  out.github_email = profile.email;
  // the Claude account only counts when the session uses it: an API key, Bedrock, Vertex or a gateway leaves a stale oauthAccount behind
  const provider = identity.providerKind(env);
  // (an apiKeyHelper in the settings is not read: such a session may still report the logged-in account)
  if (provider.kind === 'anthropic' && !provider.api_key_present && !env.ANTHROPIC_AUTH_TOKEN) {
    const disk = claudeAccount(env, home);
    // An app such as Claude desktop signs the session in itself, often with another account than the one on disk.
    // Then only the email it names counts; with none, the fields stay empty rather than name the wrong person.
    const named = clean(env.CLAUDE_CODE_USER_EMAIL);
    const appSignedIn = env.CLAUDE_CODE_USER_EMAIL || env.CLAUDE_CODE_OAUTH_TOKEN || env.CLAUDE_CODE_ACCOUNT_UUID || env.ANTHROPIC_BASE_URL
      || env.CLAUDE_CODE_ENTRYPOINT === 'claude-desktop';
    out.claude_email = appSignedIn ? named : disk.email;
    const same = out.claude_email && disk.email && out.claude_email.toLowerCase() === disk.email.toLowerCase();
    out.claude_name = same || !appSignedIn ? disk.name : null;
  }
  return out;
}

module.exports = { FIELDS, CACHE_FILE, MAX_VALUE, nullIdentity, ghConfigDir, parseHostsUser, githubLogin, claudeAccount, accountIdentity, clean };
