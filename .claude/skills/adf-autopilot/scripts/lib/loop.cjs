'use strict';

/** Which session runs the check, when the daily summary is due, whether the job must be renewed, and what autopilot made. */

const { files, readJson, update } = require('./store.cjs');

const DAY_MS = 24 * 3600 * 1000;
const RENEW_MS = 6 * DAY_MS; // Claude Code ends a recurring job after 7 days in older versions, 30 in newer ones
const MAX_IDLE_FOLLOWUPS = 2;
const KINDS = ['branch', 'pr', 'worktree', 'issue'];
const iso = (ms) => new Date(ms).toISOString();
const dayOf = (ms) => { const d = new Date(ms); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };

const readLoop = (root) => readJson(files(root).loop, {});
const change = (root, fn) => update(root, 'loop', {}, fn);

/** The day whose summary is current: that of the last `dailyHour` that has passed. So a summary missed in the evening is still due later. */
function periodOf(now, dailyHour) {
  const d = new Date(now);
  if (d.getHours() < dailyHour) d.setDate(d.getDate() - 1);
  return dayOf(d.getTime());
}

const isDailyDue = (loop, config, now) => config.dailyHour !== null && loop.daily_day !== periodOf(now, config.dailyHour);

/** How long a silent session keeps the check: a long task sends no sign of life while it works. */
const holdMs = (config) => Math.max(2 * config.everyMinutes * 60 * 1000, 2 * 3600 * 1000);

/** Does another session hold the check? */
function isHeldByOther(loop, config, session, now) {
  const age = now - Date.parse(loop.at);
  return Boolean(loop.session) && loop.session !== session && age >= 0 && age < holdMs(config);
}

/** @returns {{ other: true } | { other: false, daily: boolean, renew: boolean }} */
function tick(root, { config, session, now }) {
  if (!session) throw new Error('no session id: run this inside Claude Code');
  return change(root, (loop) => {
    if (isHeldByOther(loop, config, session, now)) return { other: true };
    Object.assign(loop, { session, at: iso(now) });
    const job = Date.parse(loop.jobs?.[session]);
    return { other: false, daily: isDailyDue(loop, config, now), renew: !(now - job < RENEW_MS) };
  });
}

/**
 * Every command of the session that runs the check keeps the check its own.
 * @returns {boolean} false when another session holds it, for example because this one was silent too long
 */
const touch = (root, { config, session, now }) => change(root, (loop) => {
  if (session && loop.session === session) loop.at = iso(now);
  return !isHeldByOther(loop, config, session, now);
});

/** A result (a question, an answer, a pushed branch, ...) allows follow-up checks again. */
const recordProgress = (root) => change(root, (loop) => { delete loop.followups; });

/** Counts a follow-up check; false once two in a row brought no result, so checks cannot follow each other for ever. */
const takeFollowUp = (root) => change(root, (loop) => {
  if ((loop.followups || 0) >= MAX_IDLE_FOLLOWUPS) return false;
  loop.followups = (loop.followups || 0) + 1;
  return true;
});

function recordDaily(root, config, now) {
  if (config.dailyHour !== null) change(root, (loop) => { loop.daily_day = periodOf(now, config.dailyHour); });
}

/** Records this session's job and drops records too old for any job to still exist. */
function recordJob(root, session, now) {
  if (!session) throw new Error('no session id: run this inside Claude Code');
  change(root, (loop) => {
    const live = Object.entries(loop.jobs || {}).filter(([, at]) => now - Date.parse(at) < 31 * DAY_MS);
    loop.jobs = { ...Object.fromEntries(live), [session]: iso(now) };
  });
}

/** This session's job ends and another session may take over at once. */
const forgetSession = (root, session) => change(root, (loop) => {
  if (loop.jobs) delete loop.jobs[session];
  if (loop.session === session) { delete loop.session; delete loop.at; }
});

function checkKind(kind, id) {
  if (!KINDS.includes(kind) || !id) throw new Error(`usage: created ${KINDS.join('|')} <id>`);
}

/**
 * @param {string} repo the repository, because members of a workspace share these records and their pull request numbers overlap
 * @param {string} tip the branch's commit now (branches.cjs has checked whose commits it holds)
 */
function recordCreated(root, kind, id, { repo, tip = '', now }) {
  checkKind(kind, id);
  change(root, (loop) => {
    const known = (loop.created || []).some((c) => c.kind === kind && c.id === id && c.repo === repo && (c.tip || '') === tip);
    if (!known) delete loop.followups; // the same thing recorded again is no result
    loop.created = (loop.created || []).filter((c) => c.kind !== kind || c.id !== id || c.repo !== repo);
    loop.created.push({ kind, id, repo, at: iso(now), ...(tip && { tip }) });
  });
}

/** The record of something autopilot made, or undefined. */
function findCreated(root, kind, id, repo) {
  checkKind(kind, id);
  return (readLoop(root).created || []).find((c) => c.kind === kind && c.id === id && c.repo === repo);
}

module.exports = { readLoop, tick, touch, recordProgress, takeFollowUp, recordDaily, recordJob, forgetSession, recordCreated, findCreated };
