'use strict';

/**
 * session-last-report.cjs - what a session has done so far, kept on this computer. The session itself sends it once a day while it runs; a
 * later session sends it when this one was killed. A segment is one session id plus the `started_at` of its state (a resume starts a new one).
 * Files in the state folder:
 * - `<session>.<started_at>.report.json`    report, written by each Stop, and by a SessionEnd that could not send
 * - `<session>.<started_at>.last.json`      report of a version before 1.58.0, which counted commits by other rules; never written here
 * - `<session>.<started_at>.ended.json`     the segment sent its own end
 * - `<session>.<started_at>.recovered.json` marker: the segment was reported up to `recovered_at`, by a daily part or a later session
 * A report covers the time since the last one that was sent for its segment. Reports are sent under one lock per computer account, so each
 * commit counts once (commit-ledger.cjs). Fail soft: nothing here throws into a hook.
 * @module session-last-report
 */

const fs = require('node:fs');
const path = require('node:path');
const { releaseFileLock } = require('../adf-config-utils.cjs');
const spool = require('./telemetry-spool.cjs');
const cfg = require('./telemetry-config.cjs');
const identity = require('./telemetry-identity.cjs');
const ledger = require('./commit-ledger.cjs');
const { commitLock } = require('./session-lock.cjs');

const DAY_MS = 24 * 3600 * 1000;
const LOST_AFTER_MS = DAY_MS;
const SCAN_EVERY_MS = 3600 * 1000;
const MAX_PER_SCAN = 20;
const SCAN_MARKER = 'last-recover-scan';
const REPORT = /\.(?:report|last)\.json$/;

const fileName = (sessionId, startedAt, kind) => `${spool.safeName(sessionId)}.${startedAt}.${kind}.json`;
const nameOf = (seg, kind) => fileName(seg.session_id, seg.started_at, kind);
const inState = (name, env) => path.join(spool.sub('state', env), name);
const readOf = (seg, kind, env) => spool.readStateFile(nameOf(seg, kind), env);
const segmentOf = (sessionId, state) => ({ session_id: String(sessionId), started_at: state.started_at });
const isTime = (value) => Number.isSafeInteger(value) && value > 0;
const utcDay = (ms) => Math.floor(ms / DAY_MS);

/**
 * Where the figures of this segment start: where the last report sent for it stopped, else at its own start or the last switch-off.
 * @returns {{ from: number, sent: string[], again: boolean }}
 */
function baseOf(seg, env) {
  const recovered = readOf(seg, 'recovered', env);
  if (recovered && isTime(recovered.recovered_at)) return { from: recovered.recovered_at, sent: Array.isArray(recovered.pr_links) ? recovered.pr_links : [], again: true };
  return { from: Math.max(seg.started_at, spool.purgedAt(env)), sent: [], again: false };
}

/**
 * Seconds from the base to `at`. After another report it is one second short: the server derives the start from the duration, which is
 * rounded, and two parts that touch would count as sessions side by side.
 */
const durationOf = (base, at) => Math.max(0, Math.round((at - base.from) / 100) / 10 - (base.again ? 1 : 0));

/**
 * Where a run starts to count commits, worked out once and before anything is sent: at the start of the segment, or later when something
 * has counted before. A segment that nothing of this version knows was counted by an older version until now, so the count starts now.
 */
function sinceOf(sessionId, state, env, nowMs = Date.now()) {
  const seg = segmentOf(sessionId, state);
  const report = readOf(seg, 'report', env) || {};
  const marker = readOf(seg, 'recovered', env) || {};
  const known = [state.commits_since, report.since, marker.since].filter(isTime);
  // a marker without `since` belongs to a report of an older version, which counted up to `recovered_at`
  if (known.length && !isTime(marker.since) && isTime(marker.recovered_at)) known.push(marker.recovered_at + 1000);
  return Math.max(seg.started_at, nowMs - ledger.READ_BACK_MS, spool.purgedAt(env), ...(known.length ? known : [nowMs]));
}

/**
 * The first step of Stop and SessionEnd: from where the commits of the segment count, and which git shows now. Whatever takes long is done here,
 * before anything is sent: git, which never runs under a lock, and the first event of a process, which loads and compiles the masking rules.
 * A hook can be killed at any moment, and after this step a sent part, the ledger, the next event and the next report follow each other at once.
 * @param {{ now?: () => number, run?: Function, final?: boolean, unread?: boolean }} [opts] `final`: SessionEnd; `unread`: part of the
 *   transcript was not read
 * @returns {{ seg: object, since: number, found: object|null }} for sendDue, save and end; `found` is null when it is unknown
 */
function look(sessionId, state, cwd, env, { now = Date.now, run, final = false, unread = false } = {}) {
  try { require('./telemetry-envelope.cjs').buildEvent('session.end', { pr_links: ['x'] }, { project: {} }); } catch { /* shows with the event itself */ }
  const seg = segmentOf(sessionId, { started_at: isTime(state.started_at) ? state.started_at : now() });
  const since = sinceOf(sessionId, { ...state, ...seg }, env, now());
  // a session in which the model was never asked takes no commits: they are the work of one next to it. A file of a Stop, also of an older version, says it was
  const idle = final && !unread && !(state.worked_at >= seg.started_at) && !['report', 'recovered', 'last'].some((kind) => readOf(seg, kind, env));
  return { seg, since, found: idle ? {} : ledger.readCommits(cwd, state.actor && state.actor.email, since, { now, run }) };
}

/** The commits of the segment: what `look` found and what its report holds already. */
const seenBy = ({ seg, since, found }, env, nowMs) => ledger.mergeSeen((readOf(seg, 'report', env) || {}).seen, found, nowMs, since);

/** Where the folder of a report belongs. While its worktree is being removed that cannot be read any more: then what the state noted counts. */
function placeOf(cwd, state) {
  const leaving = cwd === state.cwd && state.worktree && !fs.existsSync(path.join(state.worktree, '.git'));
  return leaving ? { worktree: state.worktree, main_checkout: state.main_checkout } : identity.linkedWorktree(cwd);
}

/** @returns {boolean} written */
const writeReport = (seg, state, cwd, env, { since, at, seen }) => spool.writeStateFile(nameOf(seg, 'report'), {
  ...seg, since, at, seen, pr_links: state.pr_links || [], cwd, ...placeOf(cwd, state), actor: state.actor || null,
  local_project_id: state.local_project_id || null, harness_version: state.harness_version || null, adf_version: identity.adfVersion(),
}, { env });

/** Stop: write down what the segment has done so far. `looked` is the result of `look`. @returns {boolean} written */
function save(state, cwd, env, looked, { now = Date.now } = {}) {
  try {
    if (!isTime(state.started_at)) return false;
    const { seg, since } = looked;
    if (readOf(seg, 'ended', env)) return false;
    // the age sweep must not take them from a session that is still running: what was sent would count again
    for (const name of [nameOf(seg, 'recovered'), ledger.LEDGER]) try { fs.utimesSync(inState(name, env), now() / 1000, now() / 1000); } catch { /* none */ }
    return writeReport(seg, state, cwd, env, { since, at: now(), seen: seenBy(looked, env, now()) });
  } catch {
    return false;
  }
}

const isValid = (r, older) => Boolean(r) && typeof r.session_id === 'string' && isTime(r.started_at) && isTime(r.at)
  && isTime(older ? r.from : r.since) && typeof r.cwd === 'string' && Boolean(r.cwd);

const isOlder = (name) => name.endsWith('.last.json');

/** Whether a report that an older version wrote before `since` still waits: a later one would pass it, and it would be lost. */
const olderWaits = (seg, since, env) => { const last = readOf(seg, 'last', env); return Boolean(last) && last.at < since; };

/**
 * Send one report as a `session.end` of its session, under the commit lock. The report is claimed by a rename and only the claimed content
 * counts: a Stop may have replaced it since the folder was listed. What cannot be sent now goes back.
 * @param {string} name file name of the report
 * @param {{ now: () => number, record: Function, flags: object, mayGo?: (report: object) => boolean, since?: number, final?: boolean }} opts
 *   `flags` go into the event; `since` is where the running segment counts from; `final` waits for the lock like SessionEnd
 * @returns {boolean|null} whether there was one to send (it was sent, or dropped and counted); null when the lock is not free
 */
function send(name, env, { now, record, flags, mayGo = () => true, since, final = false }) {
  const lock = commitLock(spool, env, final);
  if (!lock) return null;
  const file = inState(name, env);
  const claim = `${file}.claim-${process.pid}-${Math.random().toString(36).slice(2, 8)}`;
  // never replaces a newer report; exclusive copy where the file system has no hard links
  const putBack = () => {
    try { fs.linkSync(claim, file); } catch (error) {
      if (!error || error.code !== 'EEXIST') try { fs.copyFileSync(claim, file, fs.constants.COPYFILE_EXCL); } catch { /* a newer report is there */ }
    }
    return false;
  };
  try {
    try { fs.renameSync(file, claim); } catch { return false; } // another hook took it
    const older = isOlder(name);
    const report = spool.readJson(claim);
    if (!isValid(report, older) || readOf(report, 'ended', env)) return false; // a late Stop wrote it after the end
    if (!mayGo(report)) return putBack();
    if (older) {
      const counted = since || (readOf(report, 'report', env) || {}).since;
      if (isTime(counted) && counted <= report.at) return false; // written after this version took over: the new count covers it
    } else if (olderWaits(report, report.since, env)) return putBack();
    const base = baseOf(report, env);
    if (base.again && (older ? report.from < base.from : report.at <= base.from)) return false; // all of it was in the last one that was sent
    const cwd = cfg.answeringFolder(report.cwd, report, env);
    if (!cfg.decide(cwd, env).send) { spool.addDropped(1, { env }); return true; }
    const links = Array.isArray(report.pr_links) ? report.pr_links : [];
    const attrs = { duration_s: durationOf(base, report.at), pr_links: links.filter((link) => !base.sent.includes(link)), events_dropped: 0, ...flags };
    // the end of an older version takes no lock and may arrive until this point: it wins
    if (readOf(report, 'ended', env)) return false;
    let taken = null;
    if (older) {
      if (Number.isSafeInteger(report.commits)) attrs.commits = report.commits;
    } else if (report.seen) {
      taken = ledger.take(report.seen, name, env, now);
      if (!taken) return putBack();
      attrs.new_commits = taken.count;
    }
    const markerName = nameOf(report, 'recovered');
    const before = spool.readStateFile(markerName, env);
    const undo = () => {
      if (taken) taken.restore();
      if (before) spool.writeStateFile(markerName, before, { env }); else spool.unlink(inState(markerName, env));
      return putBack();
    };
    // without the marker a session that goes on would report this part again
    if (!spool.writeStateFile(markerName, { recovered_at: report.at, pr_links: [...new Set([...base.sent, ...links])], since: older ? since : report.since }, { env })) return undo();
    const outcome = {};
    const written = record('session.end', attrs, {
      sessionId: report.session_id, cwd, env, outcome, at: report.at, now, adfVersion: report.adf_version,
      state: { actor: report.actor, local_project_id: report.local_project_id, harness_version: report.harness_version },
    });
    if (!written && !outcome.held) return undo();
    if (!written) spool.addDropped(1, { env });
    return true;
  } finally {
    spool.unlink(claim);
    releaseFileLock(lock);
  }
}

/**
 * Stop and SessionEnd, before the new report is made: send what is due of the running segment as a part. First what an older version left
 * (also of the same day, because the new count starts now), then the segment's own report once its UTC day is over.
 */
function sendDue(sessionId, state, env, { now = Date.now, record = require('./index.cjs').record, since, final = false } = {}) {
  try {
    if (!state || !isTime(state.started_at)) return;
    const seg = segmentOf(sessionId, state);
    const opts = { now, record, final, flags: { part: true } };
    const older = readOf(seg, 'last', env) && send(nameOf(seg, 'last'), env, { ...opts, since: since || sinceOf(sessionId, state, env, now()) });
    if (older === null && readOf(seg, 'last', env)) return; // the lock is busy: do not wait for it twice
    const isDue = (report) => utcDay(report.at) < utcDay(now());
    const report = readOf(seg, 'report', env);
    if (report && isDue(report)) send(nameOf(seg, 'report'), env, { ...opts, mayGo: isDue });
  } catch { /* the next hook tries again */ }
}

/**
 * SessionEnd: work out the figures and hand them to `emit`, which writes the event and tells whether the end is done with (written, or held
 * by a project block). An end that cannot be sent now leaves its report, and a later session sends it like that of a killed one.
 * @param {{ seg: object, since: number, found: object|null }} looked the result of `look`
 * @param {(figures: { duration_s: number, pr_links: string[], new_commits?: number }) => boolean} emit
 */
function end(state, cwd, env, looked, emit, { now = Date.now } = {}) {
  const { seg, since } = looked;
  const figures = (base) => ({ duration_s: durationOf(base, now()), pr_links: (state.pr_links || []).filter((link) => !base.sent.includes(link)) });
  // without the folder nothing can be kept or counted: the event is tried as it is
  if (!spool.ensureRoot({ env })) { emit(figures(baseOf(seg, env))); return; }
  const seen = seenBy(looked, env, now());
  const later = () => { writeReport(seg, state, cwd, env, { since, at: now(), seen }); };
  const lock = commitLock(spool, env, true);
  if (!lock) { later(); return; }
  try {
    if (olderWaits(seg, since, env)) { later(); return; }
    const taken = seen && ledger.take(seen, nameOf(seg, 'report'), env, now);
    if (seen && !taken) { later(); return; }
    if (!emit({ ...figures(baseOf(seg, env)), ...(taken ? { new_commits: taken.count } : {}) })) {
      if (taken) taken.restore();
      later();
      return;
    }
    // the segment is reported, whatever a late Stop still writes
    spool.writeStateFile(nameOf(seg, 'ended'), { ended: true }, { env });
    for (const kind of ['report', 'last']) spool.unlink(inState(nameOf(seg, kind), env));
  } finally {
    releaseFileLock(lock);
  }
}

/** Lost: silent for a day, or an earlier segment of the session that starts now. That session's own segment is alive. */
const isLost = (report, current, nowMs) => (report.session_id === current.session_id
  ? report.started_at !== current.started_at : nowMs - report.at >= LOST_AFTER_MS);

/** Whether the scan of the whole folder is due; marks it as done. */
function scanDue(env, nowMs) {
  const marker = inState(SCAN_MARKER, env);
  try { if (nowMs - fs.statSync(marker).mtimeMs < SCAN_EVERY_MS) return false; } catch { /* never scanned */ }
  try {
    fs.writeFileSync(marker, '', { mode: 0o600 });
    fs.utimesSync(marker, nowMs / 1000, nowMs / 1000);
  } catch { return false; }
  return true;
}

/**
 * SessionStart: send the end of sessions that never sent one. Earlier segments of this session at every start; those of other
 * sessions at most once an hour, the oldest first and a bounded number. File reads only, no git.
 * @param {string} sessionId the session that starts
 * @param {{ started_at: number }} state the state it settled on
 * @param {NodeJS.ProcessEnv} env
 * @param {{ now?: () => number, record?: Function }} [hooks] injected for tests
 * @returns {number} reports taken care of
 */
function recover(sessionId, state, env, { now = Date.now, record = require('./index.cjs').record } = {}) {
  let done = 0;
  try {
    const nowMs = now();
    const current = segmentOf(sessionId, state);
    const own = `${spool.safeName(sessionId)}.`;
    const mayGo = (report) => isLost(report, current, nowMs);
    const names = fs.readdirSync(spool.sub('state', env)).filter((name) => REPORT.test(name));
    /** @returns {boolean} false when the lock was not free: the reports wait for the next scan */
    const sendAll = (some, max = Infinity) => {
      const lost = some.map((name) => ({ name, report: spool.readStateFile(name, env) }))
        .filter(({ name, report }) => isValid(report, isOlder(name)) && mayGo(report))
        .sort((a, b) => a.report.at - b.report.at).slice(0, max);
      for (const { name } of lost) {
        const result = send(name, env, { now, record, mayGo, flags: { recovered: true } });
        if (result === null) return false;
        if (result) done += 1;
      }
      return true;
    };
    if (sendAll(names.filter((name) => name.startsWith(own))) && scanDue(env, nowMs)) sendAll(names.filter((name) => !name.startsWith(own)), MAX_PER_SCAN);
  } catch { /* no state folder, or it cannot be read */ }
  return done;
}

module.exports = { look, save, end, sendDue, sinceOf, recover, fileName, LOST_AFTER_MS, SCAN_EVERY_MS, MAX_PER_SCAN };
