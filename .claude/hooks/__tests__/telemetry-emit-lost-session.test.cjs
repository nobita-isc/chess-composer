'use strict';

// A session that is killed never sends session.end. Its last figures stay on the computer and a later session sends them.
// Handlers run in this process against the real spool; the time a report was written is moved back instead of waiting.

const { describe, it } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { setup } = require('../lib/__tests__/fixtures/telemetry-transcripts/hook-harness.cjs');
const { HANDLERS, enabledEmitter } = require('../telemetry-emit.cjs');
const telemetry = require('../lib/telemetry/index.cjs');
const spool = require('../lib/telemetry/telemetry-spool.cjs');
const facts = require('../lib/telemetry/session-facts.cjs');
const last = require('../lib/telemetry/session-last-report.cjs');
const identity = require('../lib/telemetry/telemetry-identity.cjs');
const { purgeFolder } = require('../lib/telemetry/telemetry-purge.cjs');

const DAY = 24 * 3600 * 1000;
const A = '11111111-1111-4111-8111-111111111111';
const B = '22222222-2222-4222-8222-222222222222';
const LINK = (n) => `https://github.com/example-org/example-repo/pull/${n}`;

function world() {
  const t = setup();
  const env = { ADF_TELEMETRY_DIR: t.dirs.spool, ADF_HOOK_LOG_DIR: t.dirs.log, ADF_TELEMETRY_ENDPOINT: 'http://127.0.0.1:9/v1/logs', ADF_TELEMETRY_TEST_KEY: 'k' };
  const stateDir = path.join(t.dirs.spool, 'state');
  let commits = 0;
  const w = {
    t, env, stateDir,
    run(event, session, extra = {}, opts = {}) {
      const emitter = { ...enabledEmitter(telemetry), spawnFlush: () => false };
      HANDLERS[event]({ session_id: session, cwd: t.project, ...extra }, opts.emitter || emitter, facts, spool, env);
    },
    start: (session, source = 'startup', extra = {}) => w.run('SessionStart', session, { source, ...extra }),
    stop: (session, extra) => w.run('Stop', session, extra),
    end: (session, extra) => w.run('SessionEnd', session, extra),
    /** The model answers once in this session. @returns {object} what its next hook gets to read it */
    ask(session) {
      const file = path.join(t.root, `${session}.jsonl`);
      const message = { id: `msg_${Date.now()}`, role: 'assistant', model: 'claude-haiku-5-5', content: [{ type: 'text', text: 'ok' }], usage: { input_tokens: 1, output_tokens: 1 } };
      fs.appendFileSync(file, `${JSON.stringify({ type: 'assistant', sessionId: session, message })}\n`);
      return { transcript_path: file };
    },
    /** Each commit has a subject of its own: two of one second with the same one count as one that was rewritten. */
    commit(n = 1, ago = 0, cwd = t.project) {
      const date = `@${Math.floor((Date.now() - ago) / 1000)} +0000`;
      const gitEnv = { ...process.env, GIT_AUTHOR_DATE: date, GIT_COMMITTER_DATE: date };
      for (let i = 0; i < n; i += 1) assert.strictEqual(spawnSync('git', ['-C', cwd, '-c', 'user.name=T', '-c', 'user.email=test@example.com', 'commit', '-q', '--allow-empty', '-m', `work ${commits += 1}`], { env: gitEnv }).status, 0);
    },
    files: (kind) => fs.readdirSync(stateDir).filter((n) => n.endsWith(`.${kind}.json`)),
    edit(file, change) { const f = path.join(stateDir, file); fs.writeFileSync(f, JSON.stringify(change(JSON.parse(fs.readFileSync(f, 'utf8'))))); },
    link(session, ...links) { w.edit(`${session}.json`, (s) => ({ ...s, pr_links: links })); },
    /** Everything the session did happened `ms` earlier: its state, its reports and their names, and the last scan. */
    age(session, ms) {
      const scan = path.join(stateDir, 'last-recover-scan');
      if (fs.existsSync(scan)) { const at = (fs.statSync(scan).mtimeMs - ms) / 1000; fs.utimesSync(scan, at, at); }
      const shift = (o, keys) => { for (const k of keys) if (Number.isFinite(o[k])) o[k] -= ms; return o; };
      w.edit(`${session}.json`, (s) => shift(s, ['started_at', 'commits_since', 'worked_at']));
      for (const name of fs.readdirSync(stateDir)) {
        const m = /^(.+)\.(\d+)\.(report|ended|recovered)\.json$/.exec(name);
        if (!m || m[1] !== session) continue;
        w.edit(name, (r) => shift(r, ['started_at', 'since', 'at', 'recovered_at']));
        fs.renameSync(path.join(stateDir, name), path.join(stateDir, `${m[1]}.${m[2] - ms}.${m[3]}.json`));
      }
    },
    /** The session started two days ago, committed twice and went silent a minute later. */
    silentForTwoDays(session, ...links) {
      w.start(session);
      w.age(session, 2 * DAY);
      w.commit(2, 2 * DAY - 10000);
      if (links.length) w.link(session, ...links);
      w.stop(session);
      w.edit(w.files('report')[0], (r) => ({ ...r, at: r.started_at + 60000 }));
    },
    scanAgain() { fs.rmSync(path.join(stateDir, 'last-recover-scan'), { force: true }); },
    ends: (session) => t.events().filter((e) => e['event.name'] === 'session.end' && (!session || e['session.id'] === session)),
    counts: (session) => w.ends(session).map((e) => e.attrs.new_commits),
    /** Runs `fn` with another `git`, that of the next calls. */
    withGit(run, fn) { const { runGit } = identity; identity.runGit = run(runGit); try { fn(); } finally { identity.runGit = runGit; } },
  };
  return w;
}

describe('the end of a killed session is sent by a later one', () => {
  it('after a day of silence: one session.end with its own time, figures, project, actor and version', () => {
    const w = world();
    w.start(A);
    w.age(A, DAY + 60000);
    w.commit(2);
    w.link(A, LINK(1));
    w.stop(A);
    const [name] = w.files('report');
    w.edit(name, (r) => ({ ...r, at: r.started_at + 60000, adf_version: '1.40.0', harness_version: '2.0.0', actor: { ...r.actor, host: 'killed-host' } }));
    const report = JSON.parse(fs.readFileSync(path.join(w.stateDir, name), 'utf8'));
    w.start(B);
    const [end, more] = w.ends();
    assert.strictEqual(more, undefined);
    assert.deepStrictEqual(end.attrs, { duration_s: 60, pr_links: [LINK(1)], events_dropped: 0, recovered: true, new_commits: 2 });
    assert.deepStrictEqual([end['session.id'], end.ts, end['adf.version'], end['harness.version'], end.actor.host, end['project.id']],
      [A, new Date(report.at).toISOString(), '1.40.0', '2.0.0', 'killed-host', 'https://github.com/example-org/example-repo']);
    w.scanAgain();
    w.start('33333333-3333-4333-8333-333333333333');
    assert.strictEqual(w.ends().length, 1, 'sent once');
    assert.deepStrictEqual(w.files('report'), []);
  });

  it('not before a day of silence, and the folder is scanned at most once an hour', () => {
    const w = world();
    w.start(A);
    w.stop(A);
    w.age(A, DAY - 60000);
    w.start(B);
    assert.strictEqual(w.ends().length, 0);
    w.age(A, 120000);
    w.start(B, 'compact');
    assert.strictEqual(w.ends().length, 0, 'the scan is not due');
    w.scanAgain();
    w.start(B, 'compact');
    assert.strictEqual(w.ends(A).length, 1);
  });

  it('from another project: the project of the killed session, not of the one that sends', () => {
    const w = world();
    const other = path.join(w.t.root, 'other');
    spawnSync('git', ['init', '-q', '-b', 'main', other]);
    spawnSync('git', ['-C', other, 'remote', 'add', 'origin', 'https://github.com/example-org/other-repo.git']);
    w.start(A);
    w.stop(A);
    w.age(A, 2 * DAY);
    w.start(B, 'startup', { cwd: other });
    assert.strictEqual(w.ends(A)[0]['project.id'], 'https://github.com/example-org/example-repo');
    assert.strictEqual(w.t.events().filter((e) => e['session.id'] === B)[0]['project.id'], 'https://github.com/example-org/other-repo');
  });

  for (const [title, change] of [
    ['switched telemetry off since', (dir) => fs.writeFileSync(path.join(dir, '.claude', 'config', 'adf-config.json'), JSON.stringify({ telemetry: { enabled: false } }))],
    ['is gone', (dir) => fs.rmSync(dir, { recursive: true })],
  ]) {
    it(`a report whose folder ${title} is dropped and counted`, () => {
      const w = world();
      const other = path.join(w.t.root, 'other');
      fs.mkdirSync(path.join(other, '.claude', 'config'), { recursive: true });
      spawnSync('git', ['init', '-q', '-b', 'main', other]);
      w.start(A, 'startup', { cwd: other });
      w.stop(A, { cwd: other });
      w.age(A, 2 * DAY);
      change(other);
      w.start(B);
      assert.deepStrictEqual([w.ends().length, w.files('report').length, spool.takeDropped(w.env)], [0, 0, 1]);
    });
  }

  it('an end that runs in the main checkout, its worktree removed, tells the commits made there: from their branch, or from the last report when that is deleted too', () => {
    for (const branch of ['kept', 'deleted']) {
      const w = world();
      const tree = path.join(w.t.root, 'tree');
      w.commit(3, DAY); // the work of yesterday in the main checkout
      w.t.git('worktree', 'add', '-q', '-b', 'work', tree);
      w.start(A, 'startup', { cwd: tree });
      w.commit(2, 0, tree);
      w.stop(A, { cwd: tree });
      if (branch === 'kept') w.edit(w.files('report')[0], (r) => ({ ...r, seen: null }));
      w.t.git('worktree', 'remove', '--force', tree);
      if (branch === 'deleted') assert.strictEqual(w.t.git('branch', '-D', 'work').status, 0);
      w.end(A);
      assert.deepStrictEqual(w.counts(), [2], branch);
    }
  });

  it('a session that goes on in the main checkout after its worktree is gone tells all its commits, those merged before and those that were not', () => {
    for (const startedIn of ['tree', 'main']) {
      for (const merged of [true, false]) {
        const w = world();
        const tree = path.join(w.t.root, 'tree');
        w.t.git('worktree', 'add', '-q', '-b', 'work', tree);
        w.start(A, 'startup', startedIn === 'tree' ? { cwd: tree } : {});
        w.age(A, 60000);
        w.commit(2, 30000, tree); // of another second than those in the main checkout: a commit is known by its second
        w.stop(A, { cwd: tree });
        if (merged) assert.strictEqual(w.t.git('merge', '-q', '--ff-only', 'work').status, 0);
        w.t.git('worktree', 'remove', '--force', tree);
        assert.strictEqual(w.t.git('branch', '-D', 'work').status, 0);
        w.commit(3);
        w.stop(A);
        w.end(A);
        assert.deepStrictEqual(w.counts(), [5], `started in ${startedIn}, merged: ${merged}`);
      }
    }
  });

  it('a Stop that runs while the worktree is being removed keeps where it belongs', () => {
    const w = world();
    const tree = path.join(w.t.root, 'tree');
    w.t.git('worktree', 'add', '-q', '--detach', tree);
    w.start(A, 'startup', { cwd: tree });
    fs.unlinkSync(path.join(tree, '.git'));
    w.stop(A, { cwd: tree });
    fs.rmSync(tree, { recursive: true });
    w.age(A, 2 * DAY);
    w.start(B);
    assert.deepStrictEqual(w.ends().map((e) => [e['session.id'], e['project.id']]), [[A, 'https://github.com/example-org/example-repo']]);
  });

  for (const startedIn of ['the worktree', 'the main checkout']) {
    it(`from a removed worktree, started in ${startedIn}: sent with the project of the repository, or dropped when its main checkout switched telemetry off`, () => {
      for (const enabled of [true, false]) {
        const w = world();
        const tree = path.join(w.t.root, 'tree');
        const other = path.join(w.t.root, 'other');
        w.t.git('worktree', 'add', '-q', '--detach', tree);
        fs.mkdirSync(other);
        w.start(A, 'startup', startedIn === 'the worktree' ? { cwd: tree } : {});
        w.stop(A, { cwd: tree });
        w.age(A, 2 * DAY);
        fs.rmSync(tree, { recursive: true });
        fs.writeFileSync(path.join(w.t.project, '.claude', 'config', 'adf-config.json'), JSON.stringify({ telemetry: { enabled } }));
        w.start(B, 'startup', { cwd: other });
        assert.deepStrictEqual(w.ends().map((e) => [e['session.id'], e['project.id']]), enabled ? [[A, 'https://github.com/example-org/example-repo']] : []);
        assert.deepStrictEqual([w.files('report').length, spool.takeDropped(w.env)], [0, enabled ? 0 : 1]);
      }
    });
  }

  it('at most 20 of them per scan, the oldest first', () => {
    const w = world();
    const id = (n) => `44444444-4444-4444-8444-4444444444${String(n).padStart(2, '0')}`;
    w.start(A);
    w.stop(A);
    w.scanAgain();
    const report = JSON.parse(fs.readFileSync(path.join(w.stateDir, w.files('report')[0]), 'utf8'));
    for (let n = 0; n < 22; n += 1) {
      const at = Date.now() - 2 * DAY + n * 1000;
      spool.writeStateFile(last.fileName(id(n), at - 5000, 'report'), { ...report, session_id: id(n), started_at: at - 5000, since: at - 5000, at }, { env: w.env });
    }
    w.start(B);
    assert.deepStrictEqual(w.ends().map((e) => e['session.id']).sort(), Array.from({ length: 20 }, (_, n) => id(n)));
  });

  it('two starts at once send it once', async () => {
    const w = world();
    w.start(A);
    w.stop(A);
    w.age(A, 2 * DAY);
    const statuses = await Promise.all([B, '33333333-3333-4333-8333-333333333333'].map((s) => w.t.start('telemetry-emit.cjs', { hook_event_name: 'SessionStart', session_id: s, source: 'startup' })));
    assert.deepStrictEqual(statuses, [0, 0]);
    assert.strictEqual(w.ends(A).length, 1);
  });

  it('a write that fails keeps the report for the next start', () => {
    const w = world();
    w.start(A);
    w.commit();
    w.stop(A);
    w.age(A, 2 * DAY);
    const recover = (record) => last.recover(B, { started_at: Date.now() }, w.env, { record });
    recover(() => false);
    assert.deepStrictEqual([w.files('report').length, w.files('recovered').length], [1, 0]);
    w.scanAgain();
    const sent = [];
    recover((_name, attrs) => { sent.push(attrs.new_commits); return true; });
    assert.deepStrictEqual(sent, [1]);
  });

  it('a project block that has run out no longer holds it, although the session was silent while it was active', () => {
    const w = world();
    w.start(A);
    w.stop(A);
    w.age(A, 2 * DAY);
    spool.writeStateFile('blocked-projects.json', { 'https://github.com/example-org/example-repo': Date.now() - 3600000 }, { env: w.env });
    w.start(B);
    assert.strictEqual(w.ends(A).length, 1);
  });

  it('a file system without hard links: a report that could not be sent still goes back', () => {
    const w = world();
    w.start(A);
    w.stop(A);
    w.age(A, 2 * DAY);
    const link = fs.linkSync;
    fs.linkSync = () => { throw Object.assign(new Error('no links'), { code: 'EPERM' }); };
    try { last.recover(B, { started_at: Date.now() }, w.env, { record: () => false }); } finally { fs.linkSync = link; }
    assert.strictEqual(w.files('report').length, 1);
  });

  it('an event a project block holds is dropped and counted', () => {
    const w = world();
    w.start(A);
    w.stop(A);
    w.age(A, 2 * DAY);
    last.recover(B, { started_at: Date.now() }, w.env, { record: (_n, _a, ctx) => { ctx.outcome.held = true; return false; } });
    assert.deepStrictEqual([w.files('report').length, spool.takeDropped(w.env)], [0, 1]);
  });
});

describe('a resumed session', () => {
  it('killed, resumed, ended: both parts report their own commits, at once', () => {
    const w = world();
    w.start(A);
    w.commit(2);
    w.stop(A);
    w.age(A, 60000);
    last.recover(B, { started_at: Date.now() }, w.env); // the scan of this hour is done: a resume does not wait for it
    w.start(A, 'resume');
    assert.deepStrictEqual(w.counts(A), [2]);
    w.commit(1);
    w.stop(A);
    w.end(A);
    assert.deepStrictEqual(w.counts(A), [2, 1]);
    w.age(A, 2 * DAY);
    w.scanAgain();
    w.start(B);
    assert.strictEqual(w.ends(A).length, 2);
  });

  it('killed, resumed, killed: both parts are sent', () => {
    const w = world();
    w.start(A);
    w.commit(2);
    w.stop(A);
    w.age(A, 60000);
    w.start(A, 'resume');
    w.commit(3);
    w.stop(A);
    w.age(A, 2 * DAY);
    w.start(B);
    assert.deepStrictEqual(w.counts(A), [2, 3]);
  });

  it('killed, recovered, resumed, ended: the first part is not sent again', () => {
    const w = world();
    w.start(A);
    w.commit(2);
    w.stop(A);
    w.age(A, 2 * DAY);
    w.start(B);
    w.start(A, 'resume');
    w.commit(1);
    w.end(A, w.ask(A));
    assert.deepStrictEqual(w.counts(A), [2, 1]);
  });

  it('compact is the same segment: nothing is sent early', () => {
    const w = world();
    w.start(A);
    w.stop(A);
    w.age(A, 2 * DAY);
    w.start(A, 'compact');
    assert.strictEqual(w.ends().length, 0);
  });

  it('clear ends the session and starts another: one end each', () => {
    const w = world();
    w.start(A);
    w.commit();
    w.stop(A);
    w.end(A, { reason: 'clear' });
    w.start(B, 'clear');
    w.stop(B);
    w.age(A, 2 * DAY);
    w.start(B, 'compact');
    assert.deepStrictEqual([w.counts(A), w.ends(B).length], [[1], 0]);
  });
});

describe('a session that was only silent', () => {
  it('reports the rest at its end: each commit and link once, and the two parts do not touch', () => {
    const w = world();
    w.silentForTwoDays(A, LINK(1));
    w.start(B);
    w.commit(1);
    w.link(A, LINK(1), LINK(2));
    w.stop(A);
    w.end(A);
    const [first, second] = w.ends(A);
    assert.deepStrictEqual([first.attrs.new_commits, second.attrs.new_commits], [2, 1]);
    assert.deepStrictEqual([first.attrs.pr_links, second.attrs.pr_links], [[LINK(1)], [LINK(2)]]);
    const start = Date.parse(second.ts) / 1000 - second.attrs.duration_s;
    const gap = start - Date.parse(first.ts) / 1000;
    assert.ok(gap > 0.9 && gap < 1.1, `the derived start is one second after the first end, whatever the rounding (${gap})`);
    assert.strictEqual(second.attrs.recovered, undefined);
  });

  it('killed later on: the rest is recovered too, and its marker and the list of commits sent stay young while it works', () => {
    const w = world();
    w.silentForTwoDays(A, LINK(1));
    w.start(B);
    w.link(A, LINK(1), LINK(2));
    const kept = [w.files('recovered')[0], spool.SENT_COMMITS].map((name) => path.join(w.stateDir, name));
    for (const file of kept) fs.utimesSync(file, 1, 1);
    w.commit(1);
    w.stop(A);
    for (const file of kept) assert.ok(Date.now() - fs.statSync(file).mtimeMs < 60000, `renewed by the Stop: ${file}`);
    w.age(A, 2 * DAY);
    w.start(B, 'compact');
    assert.deepStrictEqual(w.counts(A), [2, 1]);
    assert.deepStrictEqual(w.ends(A).map((e) => e.attrs.pr_links), [[LINK(1)], [LINK(2)]]);
  });

  it('a commit in the very second of the recovered end is counted in the next part, but not when an older version recovered it: that one may have had it', () => {
    for (const older of [false, true]) {
      const w = world();
      w.silentForTwoDays(A);
      const { at } = JSON.parse(fs.readFileSync(path.join(w.stateDir, w.files('report')[0]), 'utf8'));
      w.start(B);
      if (older) w.edit(w.files('recovered')[0], ({ since, ...marker }) => marker);
      w.commit(1, Date.now() - at);
      w.commit(1);
      w.end(A);
      assert.deepStrictEqual(w.counts(A), [2, older ? 1 : 2]);
    }
  });

  it('a Stop that comes back after the folder was listed keeps its report', () => {
    const w = world();
    const C = '33333333-3333-4333-8333-333333333333';
    for (const id of [A, C]) { w.start(id); w.stop(id); }
    for (const id of [A, C]) w.age(id, 2 * DAY);
    w.edit(w.files('report').find((n) => n.startsWith(A)), (r) => ({ ...r, at: r.at - 1000 })); // A is sent first
    const sent = [];
    last.recover(B, { started_at: Date.now() }, w.env, { record: (_n, _a, ctx) => { sent.push(ctx.sessionId); w.env.ADF_TELEMETRY_LOCK_TIMEOUT_MS = '1'; if (ctx.sessionId === A) w.stop(C); return true; } });
    assert.deepStrictEqual(sent, [A]);
    assert.deepStrictEqual(w.files('report').map((n) => n.slice(0, 36)), [C]);
  });

  it('a report counted before the recovery is not sent on top of it', () => {
    const w = world();
    w.start(A);
    w.commit(2);
    w.stop(A);
    w.age(A, 2 * DAY);
    const [name] = w.files('report');
    const old = fs.readFileSync(path.join(w.stateDir, name));
    w.start(B);
    fs.writeFileSync(path.join(w.stateDir, name), old);
    w.scanAgain();
    w.start(B, 'compact');
    assert.deepStrictEqual(w.counts(A), [2]);
  });
});

describe('a session that ends', () => {
  it('leaves nothing to recover, also when a Stop finishes after its end', () => {
    const w = world();
    w.start(A);
    w.commit();
    // the Stop passed its check of the marker, then SessionEnd ran before the report was written
    const { writeStateFile } = spool;
    spool.writeStateFile = (name, ...rest) => { if (name.endsWith('.report.json')) { spool.writeStateFile = writeStateFile; w.end(A); } return writeStateFile(name, ...rest); };
    try { w.stop(A, w.ask(A)); } finally { spool.writeStateFile = writeStateFile; }
    assert.strictEqual(w.files('report').length, 1, 'the late Stop wrote its report');
    w.age(A, 2 * DAY);
    w.start(B);
    assert.deepStrictEqual([w.counts(A), w.files('report'), spool.takeDropped(w.env)], [[1], [], 0]);
  });

  it('a late report of an ended session is no dropped event when its folder is gone', () => {
    const w = world();
    w.start(A);
    w.end(A);
    const { started_at } = w.t.state(A);
    spool.writeStateFile(last.fileName(A, started_at, 'report'), { session_id: A, started_at, since: started_at, at: started_at + 1, cwd: '/gone', pr_links: [] }, { env: w.env });
    w.age(A, 2 * DAY);
    w.start(B);
    assert.deepStrictEqual([w.files('report'), spool.takeDropped(w.env)], [[], 0]);
  });

  it('a Stop after the end writes no report', () => {
    const w = world();
    w.start(A);
    w.end(A);
    w.stop(A);
    assert.deepStrictEqual(w.files('report'), []);
  });

  /** `end` runs while the scan of another start is at the report of A. */
  const endDuringScan = (w, end) => {
    const config = require('../lib/telemetry/telemetry-config.cjs');
    const { decide } = config;
    config.decide = (...args) => { config.decide = decide; end(); return decide(...args); };
    try { last.recover(B, { started_at: Date.now() }, w.env); } finally { config.decide = decide; }
  };

  it('while another start recovers it: the end waits for the next one, and each commit counts once', () => {
    const w = world();
    w.start(A);
    w.commit();
    w.stop(A, w.ask(A));
    w.age(A, 2 * DAY);
    w.commit();
    w.env.ADF_TELEMETRY_LOCK_TIMEOUT_MS = '1';
    endDuringScan(w, () => w.end(A));
    assert.deepStrictEqual([w.counts(A), w.files('ended'), w.files('report').length], [[1], [], 1]);
    w.age(A, 2 * DAY);
    w.start(B);
    assert.deepStrictEqual([w.counts(A), w.files('report')], [[1, 1], []]);
  });

  it('while another start recovers it: the end of an older version, which takes no lock, wins', () => {
    const w = world();
    w.start(A);
    w.commit();
    w.stop(A);
    w.age(A, 2 * DAY);
    const { started_at } = w.t.state(A);
    endDuringScan(w, () => spool.writeStateFile(last.fileName(A, started_at, 'ended'), { ended: true }, { env: w.env }));
    assert.deepStrictEqual([w.ends(A), w.files('report'), fs.existsSync(path.join(w.stateDir, spool.SENT_COMMITS))], [[], [], false]);
  });

  it('an end that could not be written leaves the report, so a later session sends it', () => {
    const w = world();
    w.start(A);
    w.commit(2);
    w.stop(A);
    w.run('SessionEnd', A, {}, { emitter: { record: () => false, spawnFlush: () => false } });
    w.age(A, 2 * DAY);
    w.start(B);
    assert.deepStrictEqual(w.counts(A), [2]);
  });
});

describe('the report', () => {
  it('keeps the commits it knows when git fails, and leaves an unknown count out', () => {
    const w = world();
    const failingStop = () => w.withGit(() => () => { throw new Error('git failed'); }, () => w.stop(A));
    w.start(A);
    failingStop();
    const read = () => { const { seen } = JSON.parse(fs.readFileSync(path.join(w.stateDir, w.files('report')[0]), 'utf8')); return seen && Object.values(seen).reduce((sum, [n]) => sum + n, 0); };
    assert.strictEqual(read(), null);
    w.commit(2);
    w.stop(A);
    failingStop();
    assert.strictEqual(read(), 2);
    w.edit(w.files('report')[0], (r) => ({ ...r, seen: null }));
    w.age(A, 2 * DAY);
    w.start(B);
    assert.deepStrictEqual(['new_commits' in w.ends(A)[0].attrs, 'commits' in w.ends(A)[0].attrs], [false, false]);
  });

  it('counts the commits of the folder the Stop ran in', () => {
    const w = world();
    const other = path.join(w.t.root, 'other');
    spawnSync('git', ['init', '-q', '-b', 'main', other]);
    w.start(A);
    w.stop(A, { cwd: other });
    assert.strictEqual(JSON.parse(fs.readFileSync(path.join(w.stateDir, w.files('report')[0]), 'utf8')).cwd, other);
  });

  it('is removed with everything else when telemetry is switched off, for the computer or for the folder', () => {
    const files = (w) => fs.readdirSync(w.stateDir).filter((n) => spool.SEGMENT_FILE.test(n));
    const make = () => {
      const w = world();
      w.start(A);
      w.stop(A);
      w.start(B);
      w.end(B);
      for (const kind of ['last', 'report']) fs.writeFileSync(path.join(w.stateDir, `${A}.5.${kind}.json.claim-1-ab`), JSON.stringify({ cwd: w.t.project }));
      assert.strictEqual(files(w).length, 4);
      return w;
    };
    const machine = make();
    spool.purge(machine.env);
    assert.deepStrictEqual(files(machine), []);
    const folder = make();
    const elsewhere = ['last', 'report'].map((kind) => `${'c'.repeat(8)}.7.${kind}.json`);
    for (const name of elsewhere) spool.writeStateFile(name, { cwd: '/elsewhere' }, { env: folder.env });
    purgeFolder(folder.t.project, { env: folder.env });
    assert.deepStrictEqual(files(folder).sort(), elsewhere);
  });
});
