'use strict';

// The sessions of one computer for the telemetry tests: the handlers of the emitter run in this process against a real spool and real
// repositories, on a clock the test sets. Every commit gets a subject and an author second of its own, so a test can follow each one: a sum
// hides a commit that was counted twice next to one that was lost.

const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { setup, HOOKS } = require('./hook-harness.cjs');
const { HANDLERS, enabledEmitter } = require(path.join(HOOKS, 'telemetry-emit.cjs'));
const lib = (name) => require(path.join(HOOKS, 'lib', 'telemetry', name));
const telemetry = lib('index.cjs');
const spool = lib('telemetry-spool.cjs');
const facts = lib('session-facts.cjs');
const last = lib('session-last-report.cjs');
const ledger = lib('commit-ledger.cjs');

const HOUR = 3600 * 1000;
const DAY = 24 * HOUR;
const [A, B, C] = [1, 2, 3].map((n) => `${String(n).repeat(8)}-1111-4111-8111-111111111111`);
const LINK = (n) => `https://github.com/example-org/example-repo/pull/${n}`;

const realNow = Date.now;
let offset = 0;
Date.now = () => realNow() + offset;
const DAY_ONE = (Math.floor(realNow() / DAY) + 1) * DAY; // a UTC midnight that does not pass while the tests run
const clock = {
  /** @param {number} day 1 is the first day @param {number} hour UTC, 8.5 is 08:30 */
  at(day, hour) { offset = DAY_ONE + (day - 1) * DAY + hour * HOUR - realNow(); },
  go(ms) { offset += ms; },
  /** `ms` before the real time: for what a hook in its own process should find */
  ago(ms) { offset = -ms; },
};
const dayOf = (ts) => Math.floor((Date.parse(ts) - DAY_ONE) / DAY) + 1;

/** Every call of `take` that counted something: the author seconds it counted; `live` until it is given back. */
const takes = [];
const realTake = ledger.take;
ledger.take = (seen, name, env, ...rest) => {
  const before = spool.readStateFile(ledger.LEDGER, env) || {};
  const taken = realTake(seen, name, env, ...rest);
  if (!taken) return taken;
  const after = spool.readStateFile(ledger.LEDGER, env) || {};
  const row = { root: env.ADF_TELEMETRY_DIR, live: true, seconds: Object.keys(after).flatMap((at) => Array(Math.max(0, after[at] - (before[at] || 0))).fill(Number(at))) };
  takes.push(row);
  return { ...taken, restore: () => { row.live = false; taken.restore(); } };
};

function world() {
  const t = setup();
  const env = { ADF_TELEMETRY_DIR: t.dirs.spool, ADF_HOOK_LOG_DIR: t.dirs.log, ADF_TELEMETRY_ENDPOINT: 'http://127.0.0.1:9/v1/logs', ADF_TELEMETRY_TEST_KEY: 'k' };
  const stateDir = path.join(t.dirs.spool, 'state');
  const spoolDir = path.join(t.dirs.spool, 'spool');
  const commits = []; // the author second of commit 1, 2, 3, ...
  const olderCounts = new Map(); // event time of a report of an older version -> the author seconds behind its number
  const flushed = [];
  const read = (name) => JSON.parse(fs.readFileSync(path.join(stateDir, name), 'utf8'));
  const git = (cwd, args, more = {}) => {
    const date = `@${Math.floor(Date.now() / 1000)} +0000`;
    const run = spawnSync('git', ['-C', cwd, '-c', 'user.name=T', '-c', 'user.email=test@example.com', ...args], { encoding: 'utf8', env: { ...process.env, GIT_AUTHOR_DATE: date, GIT_COMMITTER_DATE: date, ...more } });
    assert.strictEqual(run.status, 0, `git ${args.join(' ')}: ${run.stderr}`);
    return run.stdout.trim();
  };
  const w = {
    t, env, stateDir, commits, git, read,
    /** Run one hook event. `opts.emitter` replaces the emitter; a session that was asked something hands over its transcript. */
    run(event, session, extra = {}, opts = {}) {
      const transcript = path.join(t.root, `${session}.jsonl`);
      const emitter = opts.emitter || { ...enabledEmitter(telemetry), spawnFlush: () => false };
      HANDLERS[event]({ session_id: session, cwd: t.project, ...(fs.existsSync(transcript) ? { transcript_path: transcript } : {}), ...extra }, emitter, facts, spool, env);
    },
    start: (session, source = 'startup', extra = {}) => w.run('SessionStart', session, { source, ...extra }),
    stop: (session, extra) => w.run('Stop', session, extra),
    end: (session, extra) => w.run('SessionEnd', session, extra),
    /** The model answers once in this session. */
    ask(session) {
      const id = `msg_${session.slice(0, 2)}_${Math.random().toString(36).slice(2)}`;
      fs.appendFileSync(path.join(t.root, `${session}.jsonl`), `${JSON.stringify({ type: 'assistant', sessionId: session, message: { id, role: 'assistant', model: 'claude-haiku-5-5', content: [{ type: 'text', text: 'ok' }], usage: { input_tokens: 1, output_tokens: 1 } } })}\n`);
    },
    /** `n` commits, a second apart, by the person of the sessions. */
    commit(n = 1, cwd = t.project, more = {}) {
      for (let i = 0; i < n; i += 1) {
        clock.go(1000);
        commits.push(Math.floor(Date.now() / 1000));
        git(cwd, ['commit', '-q', '--allow-empty', '-m', `work ${commits.length}`], more);
      }
      clock.go(1000);
    },
    /** Another folder with its own repository, or a worktree or a clone of the project. */
    repository(name) { const dir = path.join(t.root, name); git(t.root, ['init', '-q', '-b', 'main', dir]); git(dir, ['config', 'user.email', 'test@example.com']); return dir; },
    worktree(name) { const dir = path.join(t.root, name); git(t.project, ['worktree', 'add', '-q', '-b', name, dir]); return dir; },
    clone(name) { const dir = path.join(t.root, name); git(t.root, ['clone', '-q', t.project, dir]); git(dir, ['config', 'user.email', 'test@example.com']); return dir; },
    files: (kind) => { try { return fs.readdirSync(stateDir).filter((n) => n.endsWith(`.${kind}.json`)); } catch { return []; } },
    edit(file, change) { fs.writeFileSync(path.join(stateDir, file), JSON.stringify(change(read(file)))); },
    link(session, ...links) { w.edit(`${session}.json`, (s) => ({ ...s, pr_links: links })); },
    scanAgain() { fs.rmSync(path.join(stateDir, 'last-recover-scan'), { force: true }); },
    /** Runs `fn` while another process holds the commit lock, or the lock of `session`. */
    whileLocked(fn, session = 'commits') {
      const file = path.join(t.dirs.spool, 'lock', `${session}.lock`);
      fs.writeFileSync(file, String(process.pid));
      fs.utimesSync(file, Date.now() / 1000, Date.now() / 1000);
      env.ADF_TELEMETRY_LOCK_TIMEOUT_MS = '1';
      try { fn(); } finally { fs.unlinkSync(file); delete env.ADF_TELEMETRY_LOCK_TIMEOUT_MS; }
    },
    /** Runs `fn` while no `session.end` can be written; with `n`, only the first `n` of them fail. */
    whileEndsFail(fn, n = Infinity) {
      const { record, write } = telemetry;
      let left = n;
      const failing = (real) => (name, ...rest) => (name === 'session.end' && (left -= 1) >= 0 ? false : real(name, ...rest));
      Object.assign(telemetry, { record: failing(record), write: failing(write) });
      try { fn(); } finally { Object.assign(telemetry, { record, write }); }
    },
    /** The flusher sent what is in the spool. */
    flush() { flushed.push(...t.events()); for (const name of fs.readdirSync(spoolDir)) fs.unlinkSync(path.join(spoolDir, name)); },
    all: (name, session) => [...flushed, ...t.events()].filter((e) => e['event.name'] === name && (!session || e['session.id'] === session)).sort((x, y) => (x.ts < y.ts ? -1 : 1)),
    ends: (session) => w.all('session.end', session),
    /** The ends of a session by their time, such as `day 1 part 2`: kind and number of commits, `?` when unknown, `(older)` in the field of an older version. */
    told: (session) => w.ends(session).map(({ ts, attrs }) => `day ${dayOf(ts)} ${attrs.part ? 'part' : attrs.recovered ? 'recovered' : 'end'} ${attrs.new_commits ?? attrs.commits ?? '?'}${attrs.commits === undefined ? '' : ' (older)'}`),
    /**
     * Every commit was counted by exactly one event, but for the numbers given; the windows of a session do not overlap; a link is sent once.
     */
    check({ lost = [], twice = [] } = {}) {
      const counted = [
        ...takes.filter((row) => row.live && row.root === env.ADF_TELEMETRY_DIR).flatMap((row) => row.seconds),
        ...w.ends().flatMap((e) => (e.attrs.commits === undefined ? [] : olderCounts.get(e.ts) || [])),
      ];
      const times = commits.map((second) => counted.filter((at) => at === second).length);
      const numbers = (wanted) => times.flatMap((n, i) => (wanted(n) ? [i + 1] : []));
      assert.deepStrictEqual({ lost: numbers((n) => n === 0), twice: numbers((n) => n > 1) }, { lost, twice });
      assert.strictEqual(w.ends().reduce((sum, e) => sum + (e.attrs.new_commits ?? e.attrs.commits ?? 0), 0), counted.length, 'the events carry what was counted');
      for (const session of new Set(w.ends().map((e) => e['session.id']))) {
        const ends = w.ends(session);
        ends.forEach((e, i) => { if (i > 0) assert.ok(Date.parse(e.ts) - e.attrs.duration_s * 1000 >= Date.parse(ends[i - 1].ts), `the window of end ${i + 1} starts after end ${i}`); });
        const links = ends.flatMap((e) => e.attrs.pr_links);
        assert.deepStrictEqual(links, [...new Set(links)], 'a link is sent once');
      }
    },
  };

  /** What ADF 1.57.0 does with the files of a session: it counts `<start HEAD>..HEAD` and knows none of the newer files and fields. */
  const forget = (session) => w.edit(`${session}.json`, ({ commits_since, worked_at, ...state }) => state);
  const olderFigures = (session, cwd) => {
    const state = read(`${session}.json`);
    const marker = spool.readStateFile(last.fileName(session, state.started_at, 'recovered'), env);
    const from = marker ? marker.recovered_at : state.started_at;
    const seconds = git(cwd, ['rev-list', '--format=%at', `${state.start_head}..HEAD`, '--fixed-strings', '--author=<test@example.com>'])
      .split('\n').filter((line) => /^\d+$/.test(line) && Number(line) >= Math.floor((marker ? from + 1000 : from) / 1000)).map(Number);
    const at = Date.now();
    olderCounts.set(new Date(at).toISOString(), seconds);
    return { state, from, at, seconds, marker };
  };
  const nameOf = (session, kind) => last.fileName(session, read(`${session}.json`).started_at, kind);
  w.older = {
    start(session, source = 'startup', extra) {
      const before = source === 'compact' ? w.files('report').concat(w.files('recovered')) : [];
      w.start(session, source, extra);
      forget(session);
      assert.deepStrictEqual(source === 'compact' ? w.files('report').concat(w.files('recovered')) : [], before);
    },
    stop(session, { cwd = t.project } = {}) {
      const { state, from, at, seconds } = olderFigures(session, cwd);
      spool.writeStateFile(nameOf(session, 'last'), { session_id: session, started_at: state.started_at, from, at, commits: seconds.length, pr_links: state.pr_links || [], cwd, actor: state.actor, local_project_id: null, harness_version: null, adf_version: '1.57.0' }, { env });
    },
    end(session, { cwd = t.project } = {}) {
      const { state, from, at, seconds, marker } = olderFigures(session, cwd);
      const sent = marker ? marker.pr_links : [];
      telemetry.record('session.end', { duration_s: Math.max(0, (at - from) / 1000 - (marker ? 1 : 0)), pr_links: (state.pr_links || []).filter((l) => !sent.includes(l)), commits: seconds.length, events_dropped: 0 }, { sessionId: session, cwd, state, env, at });
      spool.writeStateFile(nameOf(session, 'ended'), { ended: true }, { env });
      spool.unlink(path.join(stateDir, nameOf(session, 'last')));
    },
    /** A session of an older ADF starts somewhere on the computer and finds the `.last.json` of a session that was silent for a day. */
    recover(session) {
      const name = nameOf(session, 'last');
      const report = read(name);
      const marker = spool.readStateFile(nameOf(session, 'recovered'), env);
      telemetry.record('session.end', { duration_s: Math.max(0, (report.at - report.from) / 1000 - (marker ? 1 : 0)), pr_links: report.pr_links, commits: report.commits, events_dropped: 0, recovered: true }, { sessionId: session, cwd: report.cwd, state: { actor: report.actor }, env, at: report.at });
      spool.writeStateFile(nameOf(session, 'recovered'), { recovered_at: report.at, pr_links: report.pr_links }, { env });
      spool.unlink(path.join(stateDir, name));
    },
  };
  return w;
}

module.exports = { world, clock, last, spool, facts, telemetry, ledger, A, B, C, LINK, HOUR, DAY };
