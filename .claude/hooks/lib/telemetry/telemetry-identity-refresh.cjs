/**
 * telemetry-identity-refresh.cjs - the flusher's daily refresh of `state/identity-cache.json`: the public GitHub name and
 * email of the account `gh` is logged in as. Runs only in the detached flusher, never in a hook. The session's own
 * tokens and host are removed from the environment, so the profile is always that of the account in `hosts.yml`.
 * @module telemetry-identity-refresh
 */

'use strict';

const fs = require('node:fs');
const path = require('node:path');
const cp = require('node:child_process');
const cfg = require('./telemetry-config.cjs');
const spool = require('./telemetry-spool.cjs');
const { CACHE_FILE, githubLogin, clean } = require('./telemetry-account-identity.cjs');

const DAY = 24 * 3600 * 1000;
const TIMEOUT_MS = 5000;
const MIN_BUDGET_MS = 6000;
const GH_ARGS = ['api', '--hostname', 'github.com', 'user', '--jq', '{login,name,email}'];
const DROP_ENV = ['GH_TOKEN', 'GITHUB_TOKEN', 'GH_ENTERPRISE_TOKEN', 'GITHUB_ENTERPRISE_TOKEN', 'GH_HOST'];

/** @returns {NodeJS.ProcessEnv} the environment `gh` runs with: no tokens, no host override, no prompts */
function ghEnv(env) {
  const out = { ...env, GH_PROMPT_DISABLED: '1', GH_NO_UPDATE_NOTIFIER: '1', NO_COLOR: '1' };
  for (const name of DROP_ENV) delete out[name];
  return out;
}

/**
 * Run a command without a shell: stdin ignored, stderr discarded, killed after `timeoutMs`.
 * @returns {Promise<string>} stdout; rejects on a spawn error, a non-zero exit or a timeout
 */
function execFile(file, args, { env, timeoutMs }) {
  return new Promise((resolve, reject) => {
    let child;
    let settled = false;
    let timer = null;
    let grace = null;
    const finish = (fn, value) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      clearTimeout(grace);
      try { child.stdout.destroy(); } catch { /* closed */ } // a background child of gh may still hold the pipe
      fn(value);
    };
    try {
      child = cp.spawn(file, args, { env, timeout: timeoutMs, windowsHide: true, shell: false, stdio: ['ignore', 'pipe', 'ignore'] });
    } catch (err) { reject(err); return; }
    let out = '';
    child.stdout.on('data', (chunk) => { if (out.length < 64 * 1024) out += chunk; });
    child.stdout.on('error', () => {});
    child.on('error', (err) => finish(reject, err));
    // settle on exit (after a short grace for the last data), not on 'close': that waits for every holder of the pipe
    child.on('exit', (code, signal) => {
      grace = setTimeout(() => (code === 0 && !signal ? finish(resolve, out) : finish(reject, new Error(`gh exited ${code ?? signal}`))), 100);
    });
    timer = setTimeout(() => { try { child.kill(); } catch { /* gone */ } finish(reject, new Error('gh timed out')); }, timeoutMs + 500);
  });
}

/** Tests and a dev spool use their own endpoint or directory: those never call the real GitHub. */
function gateOpen(env) {
  if (env.ADF_TELEMETRY_DIR) return false;
  try { return !cfg.isLoopbackHost(new URL(cfg.resolveEndpoint(env)).hostname); } catch { return false; }
}

/** Delete the cache (opt-out or telemetry off). */
function removeIdentityCache(env) {
  try { fs.unlinkSync(path.join(spool.sub('state', env), CACHE_FILE)); } catch { /* none */ }
}

/**
 * Refresh the cache when it is older than 24 h, belongs to another login, or was never tried today.
 * @param {{ env: NodeJS.ProcessEnv, now?: () => number, msLeft: number, home?: string, platform?: string,
 *           exec?: (file: string, args: string[], opts: { env: object, timeoutMs: number }) => Promise<string> }} ctx
 * @returns {Promise<void>} never rejects
 */
async function refreshIdentityCache({ env, now = Date.now, msLeft, home, platform, exec = execFile }) {
  try {
    if (env.ADF_TELEMETRY_IDENTITY === '0' || env.ADF_TELEMETRY === '0') { removeIdentityCache(env); return; }
    if (!(msLeft > MIN_BUDGET_MS)) return;
    const login = githubLogin(env, { home, platform });
    if (!login) return;
    const at = now();
    const cache = spool.readStateFile(CACHE_FILE, env) || {};
    const sameLogin = typeof cache.login === 'string' && cache.login.toLowerCase() === login.toLowerCase();
    if (sameLogin && at - Number(cache.fetched_at) < DAY) return;
    // a cache of another login is refreshed at once; a failed try (no login stored) and a stale one of this login wait a day
    if ((sameLogin || typeof cache.login !== 'string') && at - Number(cache.attempted_at) < DAY) return;
    let profile = null;
    try {
      const parsed = JSON.parse(await exec('gh', GH_ARGS, { env: ghEnv(env), timeoutMs: TIMEOUT_MS }));
      // a profile of another account (a token the environment removal missed) is never stored
      if (parsed && typeof parsed.login === 'string' && parsed.login.toLowerCase() === login.toLowerCase()) profile = parsed;
    } catch { /* no gh, not logged in, offline, timeout, bad output */ }
    // a failure keeps the profile of the same login (still waiting a day); another login's profile is dropped
    spool.writeStateFile(CACHE_FILE, profile
      ? { login, name: clean(profile.name), email: clean(profile.email), fetched_at: at, attempted_at: at }
      : { ...(sameLogin ? cache : {}), attempted_at: at }, { env });
  } catch { /* fail open */ }
}

/** The flusher's default: gated, then refreshes. */
async function defaultRefresh(ctx) {
  if (gateOpen(ctx.env)) await refreshIdentityCache(ctx);
}

module.exports = { refreshIdentityCache, defaultRefresh, gateOpen, removeIdentityCache, ghEnv, execFile };
