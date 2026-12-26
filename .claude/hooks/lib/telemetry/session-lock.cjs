'use strict';

/**
 * session-lock.cjs - the per-session lock of the emitter, the lock all sessions share, and the bounds of the SessionEnd read.
 * The transcript read of a session is serialized by one lock file. Its holder may read a large transcript for longer than
 * the stale limit, so a lock whose process is still running is kept for up to LIVE_HOLDER_MS. The lock of a process that has ended
 * is free at once: at the end of `claude -p` Claude Code stops the background Stop, often while it holds the lock, and then runs SessionEnd.
 * Tests shorten the wait with ADF_TELEMETRY_LOCK_TIMEOUT_MS and the SessionEnd read with ADF_TELEMETRY_FINAL_READ_BYTES (one step) and
 * ADF_TELEMETRY_READ_LIMIT_S (all steps, 0 = one step); none is a user setting.
 * SessionEnd runs synchronously under a 10 s hook timeout. It repeats a small step, at most FINAL_READ_BYTES over main and every agent
 * file together, and starts a further one only when it can end within READ_LIMIT_S after the start of its process. What is left holds a
 * step that takes longer than the one before, two waits for the commit lock (FINAL_COMMIT_WAIT_MS each: a part that is due, the end), the git
 * calls (2 s for all), the last event and the flusher spawn.
 * @module session-lock
 */

const path = require('node:path');
const { acquireFileLock } = require('../adf-config-utils.cjs');

const FINAL_LOCK_WAIT_MS = 1500;
const FINAL_COMMIT_WAIT_MS = 500;
const FINAL_READ_BYTES = 8 * 1024 * 1024;
const READ_LIMIT_S = 4;
const LIVE_HOLDER_MS = 10 * 60 * 1000;

const intEnv = (value) => (Number.parseInt(value, 10) >= 0 ? Number.parseInt(value, 10) : null);

/** Options for `acquireFileLock`; `final` is the SessionEnd step. */
function lockOpts(env, final = false) {
  const wait = intEnv(env.ADF_TELEMETRY_LOCK_TIMEOUT_MS) ?? 3000;
  return { timeoutMs: final ? Math.min(wait, FINAL_LOCK_WAIT_MS) : wait, retryMs: 25, liveHolderMs: LIVE_HOLDER_MS };
}

const lockPath = (sessionId, spool, env) => path.join(spool.sub('lock', env), `${spool.safeName(sessionId)}.lock`);

/**
 * Take the one lock under which the reports of this computer account are sent (commit-ledger.cjs). Git never runs while it is held.
 * @param {boolean} final SessionEnd, which waits for a shorter time
 * @returns {object|null} for `releaseFileLock`; null when it is not free in time
 */
function commitLock(spool, env, final) {
  const opts = lockOpts(env);
  return acquireFileLock(path.join(spool.sub('lock', env), 'commits.lock'), final ? { ...opts, timeoutMs: Math.min(opts.timeoutMs, FINAL_COMMIT_WAIT_MS) } : opts);
}

/** Bytes a SessionEnd step may read over all files. */
const finalReadBytes = (env) => intEnv(env.ADF_TELEMETRY_FINAL_READ_BYTES) || FINAL_READ_BYTES;

/** Seconds after the start of the process in which a further step of SessionEnd must be able to end. */
const readLimitS = (env) => intEnv(env.ADF_TELEMETRY_READ_LIMIT_S) ?? READ_LIMIT_S;

module.exports = { lockOpts, lockPath, commitLock, finalReadBytes, readLimitS };
