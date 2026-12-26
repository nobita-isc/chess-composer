'use strict';

const { describe, it } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const telemetry = require('../telemetry/index.cjs');
const spool = require('../telemetry/telemetry-spool.cjs');
const { purgeFolder } = require('../telemetry/telemetry-purge.cjs');

const tmp = () => fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'adf-tel-purge-')));
const HOUR = 3600 * 1000;

/** A project directory with a fake git config naming `remote`, opted in or out of telemetry. */
function project(base, name, { remote, enabled = true }) {
  const dir = path.join(base, name);
  fs.mkdirSync(path.join(dir, '.claude', 'config'), { recursive: true });
  fs.mkdirSync(path.join(dir, '.git'));
  fs.writeFileSync(path.join(dir, '.git', 'config'), `[remote "origin"]\n\turl = ${remote}\n`);
  fs.writeFileSync(path.join(dir, '.claude', 'config', 'adf-config.json'), JSON.stringify({ telemetry: { enabled } }));
  return dir;
}

const optOut = (dir) => fs.writeFileSync(path.join(dir, '.claude', 'config', 'adf-config.json'), JSON.stringify({ telemetry: { enabled: false } }));

function twoProjects() {
  const base = tmp();
  const env = { ADF_TELEMETRY_DIR: path.join(base, 'root'), ADF_TELEMETRY_ENDPOINT: 'http://127.0.0.1:1/v1/logs', ADF_TELEMETRY_TEST_KEY: 'k' };
  const a = project(base, 'a', { remote: 'https://github.com/example-org/project-a.git' });
  const b = project(base, 'b', { remote: 'https://github.com/example-org/project-b.git' });
  return { env, a, b, spoolDir: path.join(base, 'root', 'spool'), stateDir: path.join(base, 'root', 'state'), base };
}

/** Two checkouts of one remote: `a` opted in, `b` opted out. */
function twoWorktrees() {
  const base = tmp();
  const env = { ADF_TELEMETRY_DIR: path.join(base, 'root'), ADF_TELEMETRY_ENDPOINT: 'http://127.0.0.1:1/v1/logs', ADF_TELEMETRY_TEST_KEY: 'k' };
  const remote = 'https://github.com/example-org/shared.git';
  const a = project(base, 'a', { remote });
  const b = project(base, 'b', { remote });
  optOut(b);
  spool.ensureRoot({ env });
  return { env, a, b, spoolDir: path.join(base, 'root', 'spool'), stateDir: path.join(base, 'root', 'state') };
}

const queue = (env, sessionId, cwd, project = 'https://github.com/example-org/shared') => {
  spool.writeState(sessionId, { cwd }, { env });
  spool.append(sessionId, { 'project.id': project, 'session.id': sessionId }, { env });
};

describe('folder opt-out purge', () => {
  it("one folder's opt-out leaves another project's queue and state intact", () => {
    const { env, a, b, spoolDir, stateDir } = twoProjects();
    queue(env, 'sa', a, 'pa');
    queue(env, 'sb', b, 'pb');
    optOut(b);

    telemetry.sweep({ cwd: b, sessionId: 'sb', env });

    assert.deepStrictEqual(fs.readdirSync(spoolDir), ['sa.jsonl'], 'only the opted-out folder queue is gone');
    assert.ok(fs.existsSync(path.join(stateDir, 'sa.json')));
    assert.ok(!fs.existsSync(path.join(stateDir, 'sb.json')));
    assert.ok(fs.existsSync(path.join(stateDir, 'last-sweep')), 'the sweep marker still lets the cap sweep run');
  });

  it('an opted-out worktree leaves the queued events, batches and state of an enabled worktree of the same remote', () => {
    const { env, a, b, spoolDir, stateDir } = twoWorktrees();
    queue(env, 'sa', a);
    queue(env, 'sb', b);
    spool.writeStateFile('sa.segment.json', { started_at: 5 }, { env });
    spool.writeStateFile('sb.segment.json', { started_at: 5 }, { env });
    const project = 'https://github.com/example-org/shared';
    spool.writeJson(path.join(spoolDir, 'mix.batch'), { project, events: [{ n: 'a' }, { n: 'b' }], cwds: [a, b] });
    spool.writeJson(path.join(spoolDir, 'only-b.batch'), { project, events: [{ n: 'b' }], cwds: [b] });
    spool.writeJson(path.join(spoolDir, 'only-a.batch'), { project, events: [{ n: 'a' }], cwds: [a] });

    telemetry.sweep({ cwd: b, sessionId: 'sb', env });

    assert.deepStrictEqual(fs.readdirSync(spoolDir).sort(), ['mix.batch', 'only-a.batch', 'sa.jsonl']);
    assert.deepStrictEqual(spool.readJson(path.join(spoolDir, 'mix.batch')).events, [{ n: 'a' }]);
    assert.deepStrictEqual(spool.readJson(path.join(spoolDir, 'mix.batch')).cwds, [a]);
    assert.ok(fs.existsSync(path.join(stateDir, 'sa.json')) && fs.existsSync(path.join(stateDir, 'sa.segment.json')));
    assert.ok(!fs.existsSync(path.join(stateDir, 'sb.json')) && !fs.existsSync(path.join(stateDir, 'sb.segment.json')));
  });

  it('a worktree without config follows the default: its queue stays', () => {
    const { env, b, spoolDir } = twoWorktrees();
    fs.rmSync(path.join(b, '.claude'), { recursive: true });
    queue(env, 'sb', b);
    telemetry.sweep({ cwd: b, sessionId: 'sb', env });
    assert.deepStrictEqual(fs.readdirSync(spoolDir), ['sb.jsonl']);
  });

  it('a folder that no longer exists has switched nothing off, also with a file in its place: the waiting events and the state stay', () => {
    const { env, b, spoolDir, stateDir } = twoWorktrees();
    queue(env, 'sb', b);
    fs.rmSync(b, { recursive: true });
    for (const place of [() => {}, () => fs.writeFileSync(b, '')]) {
      place();
      telemetry.sweep({ cwd: b, sessionId: 'sb', env });
      assert.deepStrictEqual([purgeFolder(b, { env, sessionId: 'sb' }).skipped, fs.readdirSync(spoolDir)], [true, ['sb.jsonl']]);
      assert.ok(fs.existsSync(path.join(stateDir, 'sb.json')));
    }
  });

  it('a run that could not find out whether telemetry is on deletes nothing of a folder that did not switch it off', () => {
    const { env, a, b, spoolDir } = twoWorktrees();
    queue(env, 'sa', a);
    queue(env, 'sb', b);
    for (const [cwd, sessionId] of [[a, 'sa'], [b, 'sb']]) telemetry.sweep({ cwd, sessionId, env, enabled: false });
    assert.deepStrictEqual(fs.readdirSync(spoolDir), ['sa.jsonl']);
  });

  it('a main checkout that switched telemetry off takes what its removed worktrees left, and only that', () => {
    const { env, a, b, spoolDir, stateDir } = twoWorktrees(); // b is off
    const removed = path.join(path.dirname(b), 'removed');
    const batch = path.join(spoolDir, 'waiting.batch');
    const states = { gone: { cwd: path.join(removed, 'app'), worktree: removed }, there: { cwd: a, worktree: a }, moved: { cwd: a, worktree: a } };
    for (const [id, state] of Object.entries(states)) {
      spool.writeState(id, { ...state, main_checkout: b }, { env });
      if (id !== 'moved') spool.append(id, { 'session.id': id }, { env });
    }
    const event = (id) => ({ 'session.id': id });
    // the last one was queued in the removed worktree too, but its session went on in another folder: nothing is known about the old one any more
    spool.writeJson(batch, { project: null, events: [event('gone'), event('there'), event('moved')], cwds: [states.gone.cwd, a, states.gone.cwd] });
    for (const [id, state] of Object.entries(states)) spool.writeStateFile(`${id}.1700000000000.last.json`, { ...state, main_checkout: b }, { env });
    telemetry.sweep({ cwd: b, env });
    assert.deepStrictEqual(fs.readdirSync(spoolDir).sort(), ['there.jsonl', 'waiting.batch']);
    assert.deepStrictEqual(spool.readJson(batch).events, [event('there'), event('moved')]);
    assert.deepStrictEqual(fs.readdirSync(stateDir).filter((name) => /^(gone|there|moved)\./.test(name)).sort(), ['moved.1700000000000.last.json', 'moved.json', 'there.1700000000000.last.json', 'there.json']);
  });

  it('purges every session whose state names the folder, not only the calling one', () => {
    const { env, a, b, spoolDir } = twoWorktrees();
    queue(env, 'old-b', b);
    queue(env, 'live-a', a);
    telemetry.sweep({ cwd: b, sessionId: 'now-b', env });
    assert.deepStrictEqual(fs.readdirSync(spoolDir), ['live-a.jsonl']);
  });

  it('leaves events of a session with no known folder, and files naming the project but queued by another folder', () => {
    const { env, a, b, spoolDir } = twoWorktrees();
    spool.append('no-state', { 'project.id': 'https://github.com/example-org/shared' }, { env });
    queue(env, 'sa', a);
    spool.writeJson(path.join(spoolDir, 'no-cwds.batch'), { project: 'https://github.com/example-org/shared', events: [{}] });
    telemetry.sweep({ cwd: b, sessionId: 'sb', env });
    assert.deepStrictEqual(fs.readdirSync(spoolDir).sort(), ['no-cwds.batch', 'no-state.jsonl', 'sa.jsonl']);
  });

  it('removes a whole file of the folder session even when its lines name several projects', () => {
    const { env, b, spoolDir } = twoWorktrees();
    spool.writeState('mixed', { cwd: b }, { env });
    spool.append('mixed', { 'project.id': 'pb' }, { env });
    spool.append('mixed', { 'project.id': 'pa' }, { env });
    telemetry.sweep({ cwd: b, env });
    assert.deepStrictEqual(fs.readdirSync(spoolDir), []);
  });

  it('does not read the spool when no session state names the folder', () => {
    const { env, b, spoolDir } = twoWorktrees();
    spool.append('other', { 'project.id': 'p' }, { env });
    const reads = [];
    const real = fs.readFileSync;
    const spy = (f, ...rest) => { reads.push(String(f)); return real(f, ...rest); };
    fs.readFileSync = spy;
    try { require('../telemetry/telemetry-purge.cjs').purgeFolder(b, { env }); } finally { fs.readFileSync = real; }
    assert.ok(!reads.some((f) => f.startsWith(spoolDir)), 'no spool file was read');
    assert.deepStrictEqual(fs.readdirSync(spoolDir), ['other.jsonl']);
  });

  it('purges at most once an hour per folder, and a mark of another folder does not block', () => {
    const { env, a, b, spoolDir } = twoWorktrees();
    const { MARKER } = require('../telemetry/telemetry-purge.cjs');
    queue(env, 's1', b);
    const now = Date.now();
    telemetry.sweep({ cwd: b, env, now });
    queue(env, 's2', b);
    telemetry.sweep({ cwd: b, env, now: now + 60 * 1000 });
    assert.deepStrictEqual(fs.readdirSync(spoolDir), ['s2.jsonl']);
    queue(env, 's3', a);
    telemetry.sweep({ cwd: a, env: { ...env }, now: now + 2 * HOUR });
    telemetry.sweep({ cwd: b, env, now: now + 2 * HOUR });
    assert.deepStrictEqual(fs.readdirSync(spoolDir), ['s3.jsonl']);
    assert.ok(Object.keys(spool.readStateFile(MARKER, env)).every((k) => path.isAbsolute(k)), 'marks are keyed by folder');
  });

  it('the machine-wide switch still purges every project', () => {
    const { env, a, spoolDir } = twoProjects();
    telemetry.record('subagent.stop', {}, { sessionId: 'sa', cwd: a, state: {}, env });
    telemetry.sweep({ cwd: a, env: { ...env, ADF_TELEMETRY: '0' } });
    assert.deepStrictEqual(fs.readdirSync(spoolDir), []);
  });
});
