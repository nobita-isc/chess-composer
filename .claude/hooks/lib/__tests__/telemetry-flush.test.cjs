'use strict';

const { describe, it, beforeEach, afterEach, mock } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const http = require('node:http');
const https = require('node:https');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const spool = require('../telemetry/telemetry-spool.cjs');
const telemetry = require('../telemetry/index.cjs');
const { takeFlushLock } = require('../telemetry/telemetry-flush-lock.cjs');
const { run, main } = require('../telemetry/telemetry-flush.cjs');
const { acquireFileLock, releaseFileLock } = require('../adf-config-utils.cjs');

const tmp = () => fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'adf-tel-flush-')));
const noSettle = async () => {};
let server; let env; let dir; let requests; let respond;

const ev = (project, n) => ({ schema: 'adf.telemetry/v1', 'event.name': 'subagent.stop', 'event.id': `e-${project}-${n}`, ts: '2026-11-26T00:00:00.000Z', 'project.id': project, 'session.id': 's', attrs: {} });
const seed = (project, count = 1, session = 's') => { for (let i = 0; i < count; i += 1) spool.append(session, ev(project, i), { env }); };
const files = (sub, ext) => fs.readdirSync(path.join(dir, sub)).filter((n) => n.endsWith(ext));
const sentEvents = () => requests.flatMap((r) => r.records.map((x) => JSON.parse(x.body.stringValue)));

beforeEach(async () => {
  dir = path.join(tmp(), 'root');
  requests = [];
  respond = () => 200;
  server = http.createServer((req, res) => {
    const chunks = [];
    req.on('data', (c) => chunks.push(c));
    req.on('end', () => {
      const json = JSON.parse(Buffer.concat(chunks).toString());
      const entry = { headers: req.headers, records: json.resourceLogs[0].scopeLogs[0].logRecords, res };
      requests.push(entry);
      const status = respond(entry, requests.length);
      if (status === 'hang') return;
      res.statusCode = status;
      res.end('{}');
    });
  });
  await new Promise((resolve) => { server.listen(0, '127.0.0.1', resolve); });
  env = { ADF_TELEMETRY_DIR: dir, ADF_TELEMETRY_ENDPOINT: `http://127.0.0.1:${server.address().port}/v1/logs`, ADF_TELEMETRY_TEST_KEY: 'test-key' };
});
afterEach(async () => {
  server.closeAllConnections();
  await new Promise((resolve) => { server.close(resolve); });
});

describe('telemetry-flush', () => {
  it('sends with the key and project header, then deletes the batch and the claimed file', async () => {
    seed('p1', 2);
    const out = await run({ env, settle: noSettle });
    assert.deepStrictEqual([out.sent, out.kept, out.rejected], [1, 0, 0]);
    assert.strictEqual(requests[0].headers.authorization, 'Bearer test-key');
    assert.strictEqual(requests[0].headers['x-adf-project'], 'p1');
    assert.strictEqual(sentEvents().length, 2);
    assert.deepStrictEqual(fs.readdirSync(path.join(dir, 'spool')), []);
  });

  it('deletes only the batch that got a 2xx; a 503 batch is kept', async () => {
    seed('p1', 501);
    respond = (_e, n) => (n === 1 ? 200 : 503);
    const out = await run({ env, settle: noSettle });
    assert.deepStrictEqual([out.sent, out.kept], [1, 1]);
    assert.strictEqual(files('spool', '.batch').length, 1);
    respond = () => 200;
    const again = await run({ env, settle: noSettle });
    assert.strictEqual(again.sent, 1);
    assert.deepStrictEqual(fs.readdirSync(path.join(dir, 'spool')), []);
    assert.strictEqual(new Set(sentEvents().map((e) => e['event.id'])).size, 501);
  });

  it('batches never mix projects and stay within 500 events', async () => {
    seed('p1', 3); seed('p2', 2, 's2'); seed('p3', 501, 's3');
    await run({ env, settle: noSettle });
    for (const r of requests) {
      const projects = new Set(r.records.map((x) => JSON.parse(x.body.stringValue)['project.id']));
      assert.deepStrictEqual([...projects], [r.headers['x-adf-project']]);
      assert.ok(r.records.length <= 500);
    }
    assert.strictEqual(requests.length, 4);
  });

  it('401 keeps the batch, writes a backoff and skips the next run', async () => {
    seed('p1');
    respond = () => 401;
    let clock = 1_000_000;
    const now = () => clock;
    const out = await run({ env, settle: noSettle, now });
    assert.strictEqual(out.kept, 1);
    const backoff = spool.readStateFile('auth-backoff.json', env);
    assert.strictEqual(backoff.next, clock + 3600 * 1000);
    const skipped = await run({ env, settle: noSettle, now });
    assert.strictEqual(skipped.skipped, 'backoff');
    assert.strictEqual(requests.length, 1);
    clock += 3600 * 1000 + 1;
    respond = () => 200;
    assert.strictEqual((await run({ env, settle: noSettle, now })).sent, 1);
    assert.strictEqual(spool.readStateFile('auth-backoff.json', env), null);
  });

  it('410 purges that project and blocks new events for it', async () => {
    seed('p1', 2); seed('p2', 1, 's2');
    respond = (e) => (e.headers['x-adf-project'] === 'p1' ? 410 : 200);
    await run({ env, settle: noSettle });
    assert.deepStrictEqual(files('spool', '.batch'), []);
    const blocked = spool.readStateFile('blocked-projects.json', env);
    assert.ok(blocked.p1 > Date.now());
    assert.ok(!blocked.p2);
    const before = requests.length;
    seed('p1', 1, 's3');
    await run({ env, settle: noSettle });
    assert.strictEqual(requests.length, before);
  });

  it('410 for events without a project drops them and blocks further no-project events', async () => {
    seed(null, 2);
    respond = () => 410;
    await run({ env, settle: noSettle });
    assert.deepStrictEqual(files('spool', '.batch'), []);
    assert.ok(spool.readStateFile('blocked-projects.json', env)[spool.blockKey(null)] > Date.now());
    const before = requests.length;
    seed(null, 1, 's3');
    await run({ env, settle: noSettle });
    assert.strictEqual(requests.length, before, 'blocked events are not sent again');
    assert.deepStrictEqual(files('spool', '.batch'), []);
    assert.strictEqual(telemetry.write('subagent.stop', {}, { sessionId: 's4', cwd: os.tmpdir(), state: null, env }), false, 'and not queued by the emitter either');
  });

  describe('a project that opted out after queueing', () => {
    const folder = (enabled) => {
      const cwd = tmp();
      fs.mkdirSync(path.join(cwd, '.claude', 'config'), { recursive: true });
      fs.writeFileSync(path.join(cwd, '.claude', 'config', 'adf-config.json'), JSON.stringify({ telemetry: { enabled } }));
      return cwd;
    };

    it('its events are dropped by another project\'s flusher, the others are sent', async () => {
      spool.writeState('off', { cwd: folder(false) }, { env });
      spool.writeState('on', { cwd: folder(true) }, { env });
      for (const [session, project] of [['off', 'p-off'], ['on', 'p-on']]) spool.append(session, { ...ev(project, 1), 'session.id': session }, { env });
      await run({ env, settle: noSettle });
      assert.deepStrictEqual(sentEvents().map((e) => e['project.id']), ['p-on']);
      assert.deepStrictEqual(fs.readdirSync(path.join(dir, 'spool')), []);
    });

    it('a batch kept for a retry is dropped when its folder opts out meanwhile', async () => {
      const cwd = folder(true);
      spool.writeState('s', { cwd }, { env });
      spool.append('s', ev('p1', 1), { env });
      respond = () => 503;
      assert.strictEqual((await run({ env, settle: noSettle })).kept, 1);
      assert.strictEqual(files('spool', '.batch').length, 1);
      fs.writeFileSync(path.join(cwd, '.claude', 'config', 'adf-config.json'), JSON.stringify({ telemetry: { enabled: false } }));
      respond = () => 200;
      const before = requests.length;
      await run({ env, settle: noSettle });
      assert.strictEqual(requests.length, before);
      assert.deepStrictEqual(files('spool', '.batch'), []);
    });

    it('what the config does not enable is not sent: a folder that is gone is dropped; one with no config or that dropped its `enabled: true` follows the default', async () => {
      const { DEFAULT_ON } = require('../telemetry/telemetry-config.cjs');
      const emptyConfig = tmp();
      fs.mkdirSync(path.join(emptyConfig, '.claude', 'config'), { recursive: true });
      fs.writeFileSync(path.join(emptyConfig, '.claude', 'config', 'adf-config.json'), '{}');
      spool.writeState('gone', { cwd: path.join(tmp(), 'removed-checkout') }, { env });
      spool.writeState('bare', { cwd: tmp() }, { env });
      spool.writeState('emptied', { cwd: emptyConfig }, { env });
      spool.writeState('on', { cwd: folder(true) }, { env });
      for (const [session, project] of [['gone', 'p-gone'], ['bare', 'p-bare'], ['emptied', 'p-emptied'], ['on', 'p-on']]) spool.append(session, { ...ev(project, 1), 'session.id': session }, { env });
      await run({ env, settle: noSettle });
      const expected = DEFAULT_ON ? ['p-bare', 'p-emptied', 'p-on'] : ['p-on'];
      assert.deepStrictEqual(sentEvents().map((e) => e['project.id']).sort(), expected);
      assert.deepStrictEqual(fs.readdirSync(path.join(dir, 'spool')), []);
    });

    it('every dropped event is counted with its reason: removed folder, opted out, and retry drops', async () => {
      spool.writeState('gone', { cwd: path.join(tmp(), 'removed-checkout') }, { env });
      spool.writeState('off', { cwd: folder(false) }, { env });
      spool.writeState('on', { cwd: folder(true) }, { env });
      for (const [session, project, n] of [['gone', 'p-gone', 2], ['off', 'p-off', 1], ['on', 'p-on', 1]]) {
        for (let i = 0; i < n; i += 1) spool.append(session, { ...ev(project, i + 1), 'session.id': session }, { env });
      }
      const out = await run({ env, settle: noSettle });
      assert.deepStrictEqual(out.dropped, { folder_gone: 2, config_off: 1 });
      assert.strictEqual(spool.takeDropped(env), 3);
    });

    it('a retry that drops a folder which vanished meanwhile counts the events', async () => {
      const cwd = folder(true);
      spool.writeState('s', { cwd }, { env });
      spool.append('s', { ...ev('p1', 1), 'session.id': 's' }, { env });
      respond = () => 503;
      await run({ env, settle: noSettle });
      fs.rmSync(cwd, { recursive: true, force: true });
      respond = () => 200;
      const out = await run({ env, settle: noSettle });
      assert.deepStrictEqual(out.dropped, { folder_gone: 1 });
      assert.strictEqual(spool.takeDropped(env), 1);
    });

    it('a retry that fails again does not count the same drops twice, and the batch on disk no longer holds them', async () => {
      const keep = folder(true);
      const leaving = folder(true);
      spool.writeState('keep', { cwd: keep }, { env });
      spool.writeState('leave', { cwd: leaving }, { env });
      for (const session of ['keep', 'leave']) spool.append(session, { ...ev('p1', session === 'keep' ? 1 : 2), 'session.id': session }, { env });
      respond = () => 503;
      await run({ env, settle: noSettle });
      fs.rmSync(leaving, { recursive: true, force: true });
      const first = await run({ env, settle: noSettle });
      const second = await run({ env, settle: noSettle });
      assert.deepStrictEqual([first.dropped, second.dropped], [{ folder_gone: 1 }, {}]);
      assert.strictEqual(spool.takeDropped(env), 1);
      const [batch] = files('spool', '.batch').map((n) => JSON.parse(fs.readFileSync(path.join(dir, 'spool', n), 'utf8')));
      assert.deepStrictEqual(batch.events.map((e) => e['event.id']), ['e-p1-1']);
      assert.strictEqual(batch.cwds.length, 1);
    });

    it('a pass that cannot write its batches counts no drops; the next pass counts them once', async () => {
      spool.writeStateFile('blocked-projects.json', { 'p-blocked': Date.now() + 3600 * 1000 }, { env });
      seed('p-blocked', 2); seed('p1', 1, 's2');
      const real = fs.writeFileSync;
      const failing = mock.method(fs, 'writeFileSync', (file, ...rest) => {
        if (String(file).includes('.batch.')) throw Object.assign(new Error('no space'), { code: 'ENOSPC' });
        return real.call(fs, file, ...rest);
      });
      try { assert.deepStrictEqual((await run({ env, settle: noSettle })).dropped, {}); } finally { failing.mock.restore(); }
      assert.strictEqual(spool.takeDropped(env), 0);
      assert.deepStrictEqual((await run({ env, settle: noSettle })).dropped, { project_blocked: 2 });
      assert.strictEqual(spool.takeDropped(env), 2);
    });

    it('counts events of a blocked project, an unreadable claimed file and an unparseable batch', async () => {
      spool.writeStateFile('blocked-projects.json', { 'p-blocked': Date.now() + 3600 * 1000 }, { env });
      seed('p-blocked', 2); seed('p1', 1, 's2');
      const unreadable = path.join(dir, 'spool', 'x.99-abc.sending');
      fs.writeFileSync(unreadable, '{"a":1}\n', { mode: 0o000 });
      fs.writeFileSync(path.join(dir, 'spool', 'bad.batch'), '{not json');
      const out = await run({ env, settle: noSettle });
      assert.deepStrictEqual(out.dropped, { project_blocked: 2, unreadable: 2 });
      assert.strictEqual(spool.takeDropped(env), 4);
      assert.strictEqual(sentEvents().length, 1);
    });

    it('counts the queued events a 410 deletes, the sent batch included', async () => {
      seed('p1', 2); seed('p2', 1, 's2');
      respond = (e) => (e.headers['x-adf-project'] === 'p1' ? 410 : 200);
      const out = await run({ env, settle: noSettle });
      assert.deepStrictEqual(out.dropped, { project_gone: 2 });
      assert.strictEqual(spool.takeDropped(env), 2);
    });

    it('a retry sends the events of the folders still enabled and drops only those of the folder that opted out', async () => {
      const keep = folder(true);
      const leaving = folder(true);
      spool.writeState('keep', { cwd: keep }, { env });
      spool.writeState('leave', { cwd: leaving }, { env });
      for (const session of ['keep', 'leave']) spool.append(session, { ...ev('p1', session === 'keep' ? 1 : 2), 'session.id': session }, { env });
      respond = () => 503;
      assert.strictEqual((await run({ env, settle: noSettle })).kept, 1);
      fs.writeFileSync(path.join(leaving, '.claude', 'config', 'adf-config.json'), JSON.stringify({ telemetry: { enabled: false } }));
      respond = () => 200;
      requests.length = 0;
      await run({ env, settle: noSettle });
      assert.deepStrictEqual(sentEvents().map((e) => e['event.id']), ['e-p1-1']);
      assert.deepStrictEqual(files('spool', '.batch'), []);
    });

    describe('queued text after the content opt-in ends', () => {
      const prompt = (session, n) => ({ ...ev('p-text', n), 'event.name': 'prompt.submit', 'session.id': session,
        attrs: { text: 'secret words', description: 'd', length: 12, bytes: 12, masked_count: 0, truncated: false, slash_command: 'x' } });
      const setConfig = (cwd, telemetry) => fs.writeFileSync(path.join(cwd, '.claude', 'config', 'adf-config.json'), JSON.stringify({ telemetry }));
      const withheldForm = { text: '', text_withheld: true, length: 12, bytes: 12, masked_count: 0, truncated: false, slash_command: 'x' };

      it('a first pass sends the withheld form when the folder is no longer opted in, and the text when it still is', async () => {
        const out = folder(true); const on = folder(true);
        setConfig(on, { enabled: true, content: true });
        spool.writeState('out', { cwd: out }, { env });
        spool.writeState('on', { cwd: on }, { env });
        spool.append('out', prompt('out', 1), { env });
        spool.append('on', prompt('on', 2), { env });
        await run({ env, settle: noSettle });
        const byId = Object.fromEntries(sentEvents().map((e) => [e['event.id'], e.attrs]));
        assert.deepStrictEqual(byId['e-p-text-1'], withheldForm);
        assert.strictEqual(byId['e-p-text-2'].text, 'secret words');
      });

      it('a batch kept for a retry is rewritten to the withheld form before it is posted, and the file is updated', async () => {
        const cwd = folder(true);
        setConfig(cwd, { enabled: true, content: true });
        spool.writeState('s', { cwd }, { env });
        spool.append('s', prompt('s', 1), { env });
        respond = () => 503;
        await run({ env, settle: noSettle });
        assert.strictEqual(JSON.parse(JSON.stringify(spool.readJson(path.join(dir, 'spool', files('spool', '.batch')[0])))).events[0].attrs.text, 'secret words');
        setConfig(cwd, { enabled: true, content: false });
        await run({ env, settle: noSettle });
        assert.strictEqual(spool.readJson(path.join(dir, 'spool', files('spool', '.batch')[0])).events[0].attrs.text, '', 'rewritten on disk while the post failed');
        respond = () => 200;
        await run({ env, settle: noSettle });
        assert.deepStrictEqual(sentEvents().at(-1).attrs, withheldForm);
      });
    });

    it('events of a session whose folder is unknown are still sent', async () => {
      seed('p1', 1);
      await run({ env, settle: noSettle });
      assert.strictEqual(sentEvents().length, 1);
    });
  });

  describe('a session whose git worktree was removed', () => {
    const checkout = (settings) => {
      const cwd = tmp();
      fs.mkdirSync(path.join(cwd, '.claude', 'config'), { recursive: true });
      fs.writeFileSync(path.join(cwd, '.claude', 'config', 'adf-config.json'), JSON.stringify({ telemetry: settings }));
      return cwd;
    };
    const removed = () => path.join(tmp(), 'removed-worktree');
    const gone = (main_checkout, cwd = removed()) => ({ cwd, worktree: cwd, main_checkout });
    const queue = (session, state, event = ev('p1', 1)) => {
      spool.writeState(session, state, { env });
      spool.append(session, { ...event, 'session.id': session }, { env });
    };
    const sentBy = () => Object.fromEntries(sentEvents().map((e) => [e['session.id'], e.attrs]));

    it('its events follow the settings of the main checkout; without one they are dropped and counted', async () => {
      queue('on', gone(checkout({ enabled: true })));
      queue('off', gone(checkout({ enabled: false })));
      queue('no-worktree', { cwd: removed(), worktree: null, main_checkout: null });
      queue('both-gone', gone(removed()));
      const out = await run({ env, settle: noSettle });
      assert.deepStrictEqual(Object.keys(sentBy()), ['on']);
      assert.deepStrictEqual(out.dropped, { config_off: 1, folder_gone: 2 });
    });

    it('removed while its events wait for a retry: the same, while the session state still names that worktree', async () => {
      const trees = ['on', 'off', 'moved'].map((session) => {
        const cwd = checkout({ enabled: true });
        queue(session, gone(checkout({ enabled: session !== 'off' }), cwd));
        return cwd;
      });
      respond = () => 503;
      assert.strictEqual((await run({ env, settle: noSettle })).kept, 1);
      for (const tree of trees) fs.rmSync(tree, { recursive: true });
      spool.writeState('moved', gone(checkout({ enabled: true })), { env });
      respond = () => 200;
      requests.length = 0;
      const out = await run({ env, settle: noSettle });
      assert.deepStrictEqual(Object.keys(sentBy()), ['on']);
      assert.deepStrictEqual(out.dropped, { config_off: 1, folder_gone: 1 });
    });

    it('only its folder removed, the worktree still there: dropped and counted, whatever the main checkout says', async () => {
      const worktree = checkout({ enabled: false });
      queue('subfolder', { cwd: path.join(worktree, 'packages', 'app'), worktree, main_checkout: checkout({ enabled: true, content: true }) });
      assert.deepStrictEqual((await run({ env, settle: noSettle })).dropped, { folder_gone: 1 });
      assert.strictEqual(requests.length, 0);
    });

    it('what the main checkout withholds is withheld: text, identity, frameworks and plugins', async () => {
      const prompt = { ...ev('p1', 1), 'event.name': 'prompt.submit', attrs: { text: 'words' } };
      const start = { ...ev('p1', 2), 'event.name': 'session.start', attrs: { identity: { git_name: 'Somebody' }, frameworks: ['bmad'], plugins: [] } };
      const open = checkout({ enabled: true, content: true });
      const closed = checkout({ enabled: true, identity: false, environment: false });
      for (const [name, main] of [['open', open], ['closed', closed]]) {
        queue(`${name}-prompt`, gone(main), prompt);
        queue(`${name}-start`, gone(main), start);
      }
      await run({ env, settle: noSettle });
      const sent = sentBy();
      assert.deepStrictEqual([sent['open-prompt'].text, sent['open-start']], ['words', start.attrs]);
      assert.deepStrictEqual(sent['closed-prompt'], { text: '', text_withheld: true });
      assert.deepStrictEqual([Object.values(sent['closed-start'].identity).filter(Boolean), sent['closed-start'].frameworks, sent['closed-start'].environment_withheld], [[], undefined, true]);
    });
  });

  it('a stale-lock removal that races a newer holder leaves the live lock in place', async () => {
    spool.ensureRoot({ env });
    const lockDir = path.join(dir, 'lock');
    const file = path.join(lockDir, 'flush');
    fs.writeFileSync(file, '4242');
    // the first look sees an old file, as a delayed removal would have; by the time it is claimed it belongs to a new run
    const real = fs.statSync;
    const stat = mock.method(fs, 'statSync', (p, ...rest) => {
      const st = real.call(fs, p, ...rest);
      if (typeof p === 'string' && p.includes('.stale-')) return st;
      return p === file ? { ...st, mtimeMs: Date.now() - 10 * 60 * 1000 } : st;
    });
    let out;
    try { out = await takeFlushLock(lockDir, 0, async () => {}); } finally { stat.mock.restore(); }
    assert.strictEqual(out.lock, null);
    assert.strictEqual(fs.readFileSync(file, 'utf8'), '4242', 'the live lock was put back');
    assert.deepStrictEqual(fs.readdirSync(lockDir).filter((n) => n.includes('.stale-')), []);
  });

  describe('HTTPS_PROXY', () => {
    const { proxyFor } = require('../telemetry/telemetry-proxy.cjs');

    it('is followed with a CONNECT tunnel to the collector host, with proxy credentials', async () => {
      const connects = [];
      const proxy = http.createServer();
      proxy.on('connect', (req, socket) => { connects.push({ target: req.url, host: req.headers.host, auth: req.headers['proxy-authorization'] }); socket.end('HTTP/1.1 502 Bad Gateway\r\n\r\n'); });
      await new Promise((resolve) => { proxy.listen(0, '127.0.0.1', resolve); });
      try {
        const secure = { ...env, ADF_TELEMETRY_ENDPOINT: 'https://127.0.0.1:9/v1/logs', HTTPS_PROXY: `http://${['user', 'pw'].join(':')}@127.0.0.1:${proxy.address().port}` }; // built so no credential URL sits in the source
        seed('p1');
        const out = await run({ env: secure, settle: noSettle });
        assert.deepStrictEqual([connects.length, connects[0].target, out.kept, out.sent], [1, '127.0.0.1:9', 1, 0], 'a refused tunnel keeps the batch for the next run');
        assert.strictEqual(connects[0].auth, `Basic ${Buffer.from('user:pw').toString('base64')}`);
      } finally { proxy.closeAllConnections(); await new Promise((resolve) => { proxy.close(resolve); }); }
    });

    it('carries the POST through the tunnel: the collector sees it on the connection the proxy opened', async (t) => {
      const cp = require('node:child_process');
      const net = require('node:net');
      const certDir = tmp();
      const key = path.join(certDir, 'k.pem');
      const crt = path.join(certDir, 'c.pem');
      const made = cp.spawnSync('openssl', ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-keyout', key, '-out', crt, '-days', '1', '-subj', '/CN=localhost',
        '-addext', 'subjectAltName=DNS:localhost,IP:127.0.0.1'], { encoding: 'utf8' });
      if (made.status !== 0) { t.skip('openssl cannot make a test certificate here'); return; }
      const seen = [];
      const collector = https.createServer({ key: fs.readFileSync(key), cert: fs.readFileSync(crt) }, (req, res) => {
        req.resume();
        req.on('end', () => { seen.push(req.socket.remotePort); res.statusCode = 200; res.end('{}'); });
      });
      await new Promise((resolve) => { collector.listen(0, '127.0.0.1', resolve); });
      const upstreamPorts = [];
      const connects = [];
      const sockets = [];
      const proxy = http.createServer();
      proxy.on('connect', (req, client) => {
        connects.push(req.url);
        const [host, port] = req.url.split(':');
        sockets.push(client);
        const upstream = net.connect(Number(port), host, () => {
          upstreamPorts.push(upstream.localPort);
          sockets.push(upstream);
          client.write('HTTP/1.1 200 Connection Established\r\n\r\n');
          upstream.pipe(client); client.pipe(upstream);
        });
        upstream.on('error', () => client.destroy());
        client.on('error', () => upstream.destroy());
      });
      await new Promise((resolve) => { proxy.listen(0, '127.0.0.1', resolve); });
      try {
        // the flusher runs in its own process so the test certificate can be trusted with NODE_EXTRA_CA_CERTS
        const script = `const { post } = require(${JSON.stringify(path.join(__dirname, '..', 'telemetry', 'telemetry-flush.cjs'))});
          post({ project: 'p1', events: [{ schema: 'adf.telemetry/v1', 'event.name': 'subagent.stop', attrs: {} }] }, { env: process.env, key: 'test-key', timeoutMs: 5000 }).then((r) => { console.log(JSON.stringify(r)); process.exit(0); });`;
        // asynchronous: the collector and the proxy live in this process and must keep answering
        const child = await new Promise((resolve) => {
          const c = cp.spawn(process.execPath, ['-e', script], { env: { PATH: process.env.PATH, NODE_EXTRA_CA_CERTS: crt, ADF_TELEMETRY_TEST_KEY: 'test-key',
          ADF_TELEMETRY_ENDPOINT: `https://127.0.0.1:${collector.address().port}/v1/logs`, HTTPS_PROXY: `http://127.0.0.1:${proxy.address().port}` } });
          let stdout = ''; let stderr = '';
          c.stdout.on('data', (d) => { stdout += d; });
          c.stderr.on('data', (d) => { stderr += d; });
          c.on('close', () => resolve({ stdout, stderr }));
        });
        assert.deepStrictEqual(JSON.parse(child.stdout.trim().split('\n').pop()), { status: 200 }, child.stderr);
        assert.deepStrictEqual(connects, [`127.0.0.1:${collector.address().port}`]);
        assert.strictEqual(seen.length, 1);
        assert.ok(upstreamPorts.includes(seen[0]), 'the request arrived on a connection opened by the proxy, not directly');
      } finally {
        for (const socket of sockets) socket.destroy();
        for (const srv of [proxy, collector]) { srv.closeAllConnections(); await new Promise((resolve) => { srv.close(resolve); }); }
      }
    });

    it('gives up on a tunnel whose far end never answers the TLS handshake', async () => {
      const { tunnel } = require('../telemetry/telemetry-proxy.cjs');
      const open = [];
      const armed = [];
      let unarmed;
      // the ClientHello reaching the proxy proves tls.connect ran; the timer is armed in the same tick, so none by then is a hang
      const noTimer = new Promise((_resolve, reject) => { unarmed = () => setImmediate(() => { if (!armed.length) reject(new Error('no handshake timer armed')); }); });
      const proxy = http.createServer();
      proxy.on('connect', (_req, socket) => { open.push(socket); socket.once('data', unarmed); socket.write('HTTP/1.1 200 Connection Established\r\n\r\n'); });
      await new Promise((resolve) => { proxy.listen(0, '127.0.0.1', resolve); });
      try {
        // the handshake timer is injected and fires as soon as it is armed, so the test does not wait on the clock; the proxy
        // hop keeps a long real timeout that never fires here
        const setTimer = (fn, ms) => { armed.push(ms); setImmediate(fn); return { unref() {} }; };
        await assert.rejects(Promise.race([tunnel(new URL(`http://127.0.0.1:${proxy.address().port}`), new URL('https://collector.example/v1/logs'), 60000, { setTimer, clearTimer() {} }), noTimer]), /handshake timeout/);
        assert.deepStrictEqual(armed, [60000], 'the handshake is bounded by the same timeout as the proxy hop');
      } finally { for (const socket of open) socket.destroy(); proxy.closeAllConnections(); await new Promise((resolve) => { proxy.close(resolve); }); }
    });

    it('names a host in TLS SNI but checks an IP endpoint against the IP without sending it as SNI', async () => {
      // Node 26 throws on an IP servername (RFC 6066 allows names only); the certificate check still needs the IP
      const tlsModule = require('node:tls');
      const { tunnel } = require('../telemetry/telemetry-proxy.cjs');
      const seen = [];
      const realConnect = tlsModule.connect;
      tlsModule.connect = (options) => {
        seen.push({ servername: options.servername, host: options.host });
        options.socket.destroy();
        const fake = new (require('node:events').EventEmitter)();
        fake.destroy = () => {};
        setImmediate(() => fake.emit('error', new Error('stop here')));
        return fake;
      };
      const open = [];
      const proxy = http.createServer();
      proxy.on('connect', (_req, socket) => { open.push(socket); socket.write('HTTP/1.1 200 Connection Established\r\n\r\n'); });
      await new Promise((resolve) => { proxy.listen(0, '127.0.0.1', resolve); });
      try {
        const via = new URL(`http://127.0.0.1:${proxy.address().port}`);
        for (const endpoint of ['https://127.0.0.1:9/v1/logs', 'https://[::1]:9/v1/logs', 'https://collector.example/v1/logs']) {
          await assert.rejects(tunnel(via, new URL(endpoint), 60000), /stop here/);
        }
        assert.deepStrictEqual(seen, [
          { servername: undefined, host: '127.0.0.1' },
          { servername: undefined, host: '::1' },
          { servername: 'collector.example', host: 'collector.example' },
        ]);
      } finally {
        tlsModule.connect = realConnect;
        for (const socket of open) socket.destroy();
        proxy.closeAllConnections(); await new Promise((resolve) => { proxy.close(resolve); });
      }
    });

    it('is skipped for http endpoints, hosts in NO_PROXY, and proxies that are not plain http', () => {
      const url = (u) => new URL(u);
      const env = { HTTPS_PROXY: 'http://proxy:3128' };
      assert.strictEqual(proxyFor(url('https://collector.example/v1/logs'), env).hostname, 'proxy');
      assert.strictEqual(proxyFor(url('http://collector.example/v1/logs'), env), null);
      assert.strictEqual(proxyFor(url('https://collector.example/v1/logs'), { ...env, NO_PROXY: 'localhost, .example' }), null);
      assert.strictEqual(proxyFor(url('https://collector.example/v1/logs'), { ...env, no_proxy: '*' }), null);
      assert.strictEqual(proxyFor(url('https://collector.example.com/v1/logs'), { ...env, NO_PROXY: '*.example.com' }), null, 'wildcard prefix');
      assert.strictEqual(proxyFor(url('https://example.com/v1/logs'), { ...env, NO_PROXY: '*.example.com' }), null, 'the domain itself');
      assert.notStrictEqual(proxyFor(url('https://notexample.com/v1/logs'), { ...env, NO_PROXY: '*.example.com' }), null, 'no suffix match inside a label');
      assert.strictEqual(proxyFor(url('https://collector.example/v1/logs'), { HTTPS_PROXY: 'https://proxy:3128' }), null);
      assert.strictEqual(proxyFor(url('https://collector.example/v1/logs'), {}), null);
    });
  });

  it('moves a 400 batch to rejected/', async () => {
    seed('p1');
    respond = () => 400;
    const out = await run({ env, settle: noSettle });
    assert.strictEqual(out.rejected, 1);
    assert.strictEqual(files('rejected', '.batch').length, 1);
    assert.deepStrictEqual(files('spool', '.batch'), []);
  });

  it('skips the run when the flush lock stays held past the wait', async () => {
    seed('p1');
    spool.ensureRoot({ env });
    const lock = acquireFileLock(path.join(dir, 'lock', 'flush'));
    let pauses = 0;
    try {
      const out = await run({ env, settle: noSettle, lockWaitMs: 1000, pause: async () => { pauses += 1; } });
      assert.strictEqual(out.skipped, 'locked');
      assert.strictEqual(pauses, 4);
      assert.strictEqual(requests.length, 0);
    } finally { releaseFileLock(lock); }
    assert.strictEqual((await run({ env, settle: noSettle })).sent, 1);
  });

  it('waits for a running flusher and then sends events appended meanwhile', async () => {
    seed('p1');
    spool.ensureRoot({ env });
    const lock = acquireFileLock(path.join(dir, 'lock', 'flush'));
    let pauses = 0;
    const pause = async () => { pauses += 1; if (pauses === 2) releaseFileLock(lock); };
    const out = await run({ env, settle: noSettle, pause });
    assert.strictEqual(out.skipped, undefined);
    assert.strictEqual(out.sent, 1);
    assert.strictEqual(pauses, 2);
  });

  it('ends the wait and the run by one deadline counted from the start', async () => {
    seed('p1'); seed('p2');
    spool.ensureRoot({ env });
    const lock = acquireFileLock(path.join(dir, 'lock', 'flush'));
    let clock = 0;
    let pauses = 0;
    const pause = async (ms) => { pauses += 1; clock += ms; if (pauses === 2) releaseFileLock(lock); };
    respond = () => { clock += 600; return 200; };
    const out = await run({ env, settle: noSettle, now: () => clock, pause, lockWaitMs: 1e9, budgetMs: 1000 });
    assert.strictEqual(pauses, 2);
    assert.strictEqual(out.sent, 1); // 500 ms waiting + 600 ms for the first POST leaves nothing for the second
    assert.strictEqual(requests.length, 1);
    assert.strictEqual(files('spool', '.batch').length, 1);
    assert.deepStrictEqual(fs.readdirSync(path.join(dir, 'lock')), []);
  });

  it('stops waiting when the deadline leaves no time, even with a long lock wait', async () => {
    seed('p1');
    spool.ensureRoot({ env });
    const lock = acquireFileLock(path.join(dir, 'lock', 'flush'));
    let pauses = 0;
    try {
      const out = await run({ env, settle: noSettle, pause: async () => { pauses += 1; }, lockWaitMs: 1e9, budgetMs: 1000 });
      assert.strictEqual(out.skipped, 'locked');
      assert.strictEqual(pauses, 4);
    } finally { releaseFileLock(lock); }
    assert.ok(!fs.existsSync(path.join(dir, 'lock', 'flush-wait')), 'the waiter slot is freed');
  });

  it('releases the lock when the exit timer cuts a run short', async () => {
    seed('p1');
    spool.ensureRoot({ env });
    const listeners = {};
    const exits = [];
    let timerFn;
    const proc = { on: (name, fn) => { listeners[name] = fn; }, exit: (code) => { exits.push(code); listeners.exit(); } };
    let release;
    const stuck = new Promise((resolve) => { release = resolve; });
    let entered;
    const settling = new Promise((resolve) => { entered = resolve; });
    const done = main({ proc, setTimer: (fn) => { timerFn = fn; return {}; }, runOpts: { env, settle: () => { entered(); return stuck; } } });
    await settling;
    assert.ok(fs.existsSync(path.join(dir, 'lock', 'flush')), 'the run holds the lock');
    timerFn();
    assert.deepStrictEqual(exits, [0]);
    assert.ok(!fs.existsSync(path.join(dir, 'lock', 'flush')), 'the exit listener removed the lock');
    release();
    await done;
  });

  it('leaves alone a lock another flusher took after a normal finish', async () => {
    seed('p1');
    spool.ensureRoot({ env });
    const listeners = {};
    let other = null;
    const proc = {
      on: (name, fn) => { listeners[name] = fn; },
      exit: () => { other = acquireFileLock(path.join(dir, 'lock', 'flush')); listeners.exit(); },
    };
    await main({ proc, setTimer: () => ({}), runOpts: { env, settle: noSettle } });
    try {
      assert.ok(other, 'the next flusher took the lock after the run finished');
      assert.ok(fs.existsSync(path.join(dir, 'lock', 'flush')), 'the finished run did not remove the next holder\'s lock');
    } finally { releaseFileLock(other); }
  });

  it('lets a second flusher exit at once when a run holds the lock and another waits', async () => {
    seed('p1');
    spool.ensureRoot({ env });
    const lock = acquireFileLock(path.join(dir, 'lock', 'flush'));
    const waiter = acquireFileLock(path.join(dir, 'lock', 'flush-wait'));
    let pauses = 0;
    try {
      const out = await run({ env, settle: noSettle, pause: async () => { pauses += 1; } });
      assert.strictEqual(out.skipped, 'locked');
      assert.strictEqual(pauses, 0);
      assert.ok(fs.existsSync(path.join(dir, 'lock', 'flush-wait')), 'the existing waiter keeps its slot');
    } finally { releaseFileLock(lock); releaseFileLock(waiter); }
  });

  it('does not poll when the lock cannot be taken for a reason other than a held lock', async () => {
    let pauses = 0;
    const out = await takeFlushLock(path.join(tmp(), 'missing'), 60000, async () => { pauses += 1; });
    assert.strictEqual(out.lock, null);
    assert.strictEqual(out.reason, 'error');
    assert.strictEqual(pauses, 0);
  });

  it('keeps the batch on a timeout', async () => {
    seed('p1');
    respond = () => 'hang';
    const out = await run({ env, settle: noSettle, timeoutMs: 50 });
    assert.strictEqual(out.kept, 1);
    assert.strictEqual(files('spool', '.batch').length, 1);
  });

  it('events appended during the settle window go out in the next run', async () => {
    seed('p1', 1);
    const out = await run({ env, settle: async () => { seed('p1', 1, 's'); spool.append('s', { ...ev('p1', 9) }, { env }); } });
    assert.strictEqual(out.sent, 1);
    assert.strictEqual(sentEvents().length, 1);
    assert.deepStrictEqual(files('spool', '.jsonl'), ['s.jsonl']);
    await run({ env, settle: noSettle });
    assert.strictEqual(sentEvents().length, 3);
  });

  it('resends a leftover claimed file after a crash', async () => {
    seed('p1', 1);
    const file = path.join(dir, 'spool', 's.jsonl');
    fs.renameSync(file, path.join(dir, 'spool', 's.999-aaaaaa.sending'));
    assert.strictEqual((await run({ env, settle: noSettle })).sent, 1);
  });

  it('keeps the claimed events when a batch cannot be written, and sends them on the next run', async () => {
    seed('p1', 2);
    const real = fs.writeFileSync;
    const failing = mock.method(fs, 'writeFileSync', (file, ...rest) => {
      if (String(file).includes('.batch.')) throw Object.assign(new Error('no space'), { code: 'ENOSPC' });
      return real.call(fs, file, ...rest);
    });
    try {
      const out = await run({ env, settle: noSettle });
      assert.strictEqual(out.sent, 0);
    } finally { failing.mock.restore(); }
    assert.strictEqual(requests.length, 0);
    assert.strictEqual(files('spool', '.sending').length, 1, 'the claimed file stays');
    assert.strictEqual(files('spool', '.batch').length, 0);
    assert.strictEqual(spool.takeDropped(env), 0, 'nothing is counted as dropped');
    assert.strictEqual((await run({ env, settle: noSettle })).sent, 1);
    assert.strictEqual(sentEvents().length, 2);
  });

  it('skips a line that does not parse and counts it', async () => {
    seed('p1', 1);
    fs.appendFileSync(path.join(dir, 'spool', 's.jsonl'), '{"torn\n');
    await run({ env, settle: noSettle });
    assert.strictEqual(sentEvents().length, 1);
    assert.strictEqual(spool.takeDropped(env), 1);
  });

  it('does nothing and makes no request without a usable key or endpoint', async () => {
    seed('p1');
    const h = mock.method(http, 'request');
    const s = mock.method(https, 'request');
    try {
      // a loopback endpoint without a test key leaves no usable key (the org key never goes to a local listener)
      const noKey = { ADF_TELEMETRY_DIR: dir, ADF_TELEMETRY_ENDPOINT: env.ADF_TELEMETRY_ENDPOINT };
      assert.strictEqual((await run({ env: noKey, settle: noSettle })).skipped, 'disabled');
      assert.strictEqual((await run({ env: { ...env, ADF_TELEMETRY: '0' }, settle: noSettle })).skipped, 'disabled');
      assert.strictEqual(h.mock.callCount() + s.mock.callCount(), 0);
    } finally { h.mock.restore(); s.mock.restore(); }
    assert.strictEqual(requests.length, 0);
  });
});

describe('telemetry-flush identity', () => {
  const refresh = require('../telemetry/telemetry-identity-refresh.cjs');
  const NULLS = { git_name: null, github_login: null, github_name: null, github_email: null, claude_email: null, claude_name: null };
  const FULL = { git_name: 'G', github_login: 'octo', github_name: 'Octo', github_email: 'o@x.test', claude_email: 'c@x.test', claude_name: 'C' };
  const GH_TOKEN = `${'gho_'}${'B'.repeat(36)}`; // built at runtime
  const DAY = 24 * 3600 * 1000;
  const cachePath = () => path.join(dir, 'state', 'identity-cache.json');
  const readCache = () => spool.readJson(cachePath());
  const homeWith = (user) => {
    const home = tmp();
    fs.mkdirSync(path.join(home, '.config', 'gh'), { recursive: true });
    fs.writeFileSync(path.join(home, '.config', 'gh', 'hosts.yml'), `github.com:\n  user: ${user}\n`);
    return home;
  };
  /** a runner that records its calls and answers `reply` (a string, or a function that may throw) */
  const fake = (reply) => {
    const calls = [];
    const exec = async (file, args, opts) => { calls.push({ file, args, opts }); return typeof reply === 'function' ? reply() : reply; };
    return { exec, calls };
  };
  const gh = (login, name = 'Octo Cat', email = null) => JSON.stringify({ login, name, email });
  const go = (opts) => refresh.refreshIdentityCache({ env, now: () => 10 * DAY, msLeft: 40000, home: homeWith('octo'), ...opts });

  describe('refreshIdentityCache', () => {
    it('asks gh for the public profile with a hardened environment, and stores it with both times', async () => {
      const f = fake(gh('octo', 'Octo Cat', 'pub@x.test'));
      const poisoned = { ...env, GH_TOKEN, GITHUB_TOKEN: GH_TOKEN, GH_ENTERPRISE_TOKEN: GH_TOKEN, GITHUB_ENTERPRISE_TOKEN: GH_TOKEN, GH_HOST: 'ghe.corp.test', PATH: '/usr/bin' };
      await go({ env: poisoned, exec: f.exec });
      assert.strictEqual(f.calls.length, 1);
      const [call] = f.calls;
      assert.strictEqual(call.file, 'gh');
      assert.deepStrictEqual(call.args, ['api', '--hostname', 'github.com', 'user', '--jq', '{login,name,email}']);
      for (const k of ['GH_TOKEN', 'GITHUB_TOKEN', 'GH_ENTERPRISE_TOKEN', 'GITHUB_ENTERPRISE_TOKEN', 'GH_HOST']) assert.ok(!(k in call.opts.env), k);
      assert.deepStrictEqual([call.opts.env.GH_PROMPT_DISABLED, call.opts.env.GH_NO_UPDATE_NOTIFIER, call.opts.env.NO_COLOR], ['1', '1', '1']);
      assert.strictEqual(call.opts.timeoutMs, 5000);
      assert.deepStrictEqual(readCache(), { login: 'octo', name: 'Octo Cat', email: 'pub@x.test', fetched_at: 10 * DAY, attempted_at: 10 * DAY });
    });

    it('does not call again while the cache for the same login is under 24 hours old, and does after', async () => {
      const f = fake(gh('octo'));
      await go({ exec: f.exec });
      await go({ exec: f.exec, now: () => 10 * DAY + DAY - 1 });
      assert.strictEqual(f.calls.length, 1);
      await go({ exec: f.exec, now: () => 11 * DAY + 1 });
      assert.strictEqual(f.calls.length, 2);
    });

    it('a switched login refreshes at once instead of waiting a day', async () => {
      const f = fake(gh('newlogin', 'New Name'));
      spool.writeStateFile('identity-cache.json', { login: 'octo', name: 'Old', email: null, fetched_at: 10 * DAY, attempted_at: 10 * DAY }, { env });
      await go({ exec: f.exec, home: homeWith('newlogin') });
      assert.strictEqual(f.calls.length, 1);
      assert.strictEqual(readCache().name, 'New Name');
    });

    it('a failed refresh for the same login keeps the profile and waits a day; a switched login drops it', async () => {
      const old = { login: 'octo', name: 'Old Name', email: 'old@x.test', fetched_at: 8 * DAY, attempted_at: 8 * DAY };
      spool.writeStateFile('identity-cache.json', old, { env });
      const f = fake(() => { throw new Error('offline'); });
      await go({ exec: f.exec });
      assert.deepStrictEqual(readCache(), { ...old, attempted_at: 10 * DAY });
      await go({ exec: f.exec, now: () => 10 * DAY + 1 });
      assert.strictEqual(f.calls.length, 1, 'no retry within a day');
      spool.writeStateFile('identity-cache.json', old, { env });
      await go({ exec: f.exec, home: homeWith('newlogin') });
      assert.deepStrictEqual(readCache(), { attempted_at: 10 * DAY });
    });

    it('settles within the timeout when gh leaves a background child holding stdout', async (t) => {
      if (process.platform === 'win32') { t.skip('needs a shell script'); return; }
      const bin = tmp();
      fs.writeFileSync(path.join(bin, 'gh'), `#!/bin/sh\nsleep 20 &\necho '${gh('octo', 'Octo Cat')}'\n`, { mode: 0o755 });
      const started = Date.now();
      const out = await Promise.race([
        refresh.execFile('gh', [], { env: { PATH: `${bin}:/usr/bin:/bin` }, timeoutMs: 1000 }).then((o) => ({ out: o }), (e) => ({ err: e })),
        new Promise((resolve) => { setTimeout(() => resolve({ hung: true }), 15000); }),
      ]);
      assert.ok(!out.hung, 'it must not wait for the background child (sleep 20)');
      assert.ok(Date.now() - started < 15000);
    });

    it('stores only attempted_at when the returned login is not the hosts.yml user (a token of another account)', async () => {
      const f = fake(gh('someone-else', 'Wrong Person', 'wrong@x.test'));
      await go({ exec: f.exec });
      assert.deepStrictEqual(readCache(), { attempted_at: 10 * DAY });
    });

    it('a failure, bad JSON or a missing gh stores only attempted_at and waits a day', async () => {
      for (const reply of [() => { throw new Error('exit 1'); }, () => { const e = new Error('spawn gh ENOENT'); e.code = 'ENOENT'; throw e; }, 'not json']) {
        fs.rmSync(cachePath(), { force: true });
        const f = fake(reply);
        await go({ exec: f.exec });
        assert.deepStrictEqual(readCache(), { attempted_at: 10 * DAY });
        await go({ exec: f.exec, now: () => 10 * DAY + DAY - 1 });
        assert.strictEqual(f.calls.length, 1, 'no retry within a day');
      }
    });

    it('does nothing without a gh login on disk, with 6 seconds or less of budget left, or when opted out', async () => {
      const f = fake(gh('octo'));
      await go({ exec: f.exec, home: tmp() });
      await go({ exec: f.exec, msLeft: 6000 });
      await go({ exec: f.exec, env: { ...env, ADF_TELEMETRY_IDENTITY: '0' } });
      assert.strictEqual(f.calls.length, 0);
      assert.strictEqual(fs.existsSync(cachePath()), false);
    });

    it('ADF_TELEMETRY_IDENTITY=0 and ADF_TELEMETRY=0 delete an existing cache', async () => {
      for (const off of [{ ADF_TELEMETRY_IDENTITY: '0' }, { ADF_TELEMETRY: '0' }]) {
        spool.writeStateFile('identity-cache.json', { login: 'octo', name: 'N', email: null, fetched_at: 1, attempted_at: 1 }, { env });
        refresh.removeIdentityCache({ ...env, ...off });
        assert.strictEqual(fs.existsSync(cachePath()), false);
      }
    });

    it('never stores a value over 256 characters', async () => {
      await go({ exec: fake(gh('octo', 'n'.repeat(500))).exec });
      assert.strictEqual(readCache().name.length, 256);
    });
  });

  describe('gate', () => {
    it('is closed for a loopback endpoint and for an overridden spool directory, open for the production setup', () => {
      assert.strictEqual(refresh.gateOpen({}), true);
      assert.strictEqual(refresh.gateOpen({ ADF_TELEMETRY_ENDPOINT: 'http://127.0.0.1:9/v1/logs' }), false);
      assert.strictEqual(refresh.gateOpen({ ADF_TELEMETRY_DIR: '/tmp/x' }), false);
    });
    it('a run with the test endpoint and spool never calls gh (the default refresh is gated)', async () => {
      const real = require('node:child_process');
      const spawnMock = mock.method(real, 'spawn', () => { throw new Error('gh spawned'); });
      try { seed('p1'); const out = await run({ env, settle: noSettle }); assert.strictEqual(out.sent, 1); } finally { spawnMock.mock.restore(); }
    });
  });

  describe('in a run', () => {
    it('refreshes before it posts, passing the budget left', async () => {
      const order = [];
      respond = () => { order.push('post'); return 200; };
      seed('p1');
      const out = await run({ env, settle: noSettle, budgetMs: 40000, identityRefresh: async (ctx) => { order.push(['refresh', ctx.msLeft]); } });
      assert.strictEqual(out.sent, 1);
      assert.strictEqual(order[0][0], 'refresh');
      assert.ok(order[0][1] > 0 && order[0][1] <= 40000);
      assert.strictEqual(order[1], 'post');
    });
    it('a throwing refresh never stops the sending', async () => {
      seed('p1');
      assert.strictEqual((await run({ env, settle: noSettle, identityRefresh: async () => { throw new Error('boom'); } })).sent, 1);
    });
    it('ADF_TELEMETRY=0 and ADF_TELEMETRY_IDENTITY=0 delete the cache', async () => {
      for (const off of [{ ADF_TELEMETRY: '0' }, { ADF_TELEMETRY_IDENTITY: '0' }]) {
        spool.writeStateFile('identity-cache.json', { login: 'octo', name: 'N', email: null, fetched_at: 1, attempted_at: 1 }, { env });
        await run({ env: { ...env, ...off }, settle: noSettle });
        assert.strictEqual(fs.existsSync(cachePath()), false);
      }
    });
  });

  describe('queued session.start events after an opt-out', () => {
    const start = (session, n) => ({ ...ev('p-id', n), 'event.name': 'session.start', 'session.id': session, attrs: { source: 'startup', identity: { ...FULL } } });
    const folder = (config) => {
      const cwd = tmp();
      fs.mkdirSync(path.join(cwd, '.claude', 'config'), { recursive: true });
      fs.writeFileSync(path.join(cwd, '.claude', 'config', 'adf-config.json'), JSON.stringify(config));
      return cwd;
    };
    const identities = () => Object.fromEntries(sentEvents().map((e) => [e['event.id'], e.attrs.identity]));

    it('goes out with all six null for an opted-out folder and unchanged for the others', async () => {
      spool.writeState('out', { cwd: folder({ telemetry: { enabled: true, identity: false } }) }, { env });
      spool.writeState('on', { cwd: folder({ telemetry: { enabled: true } }) }, { env });
      spool.append('out', start('out', 1), { env });
      spool.append('on', start('on', 2), { env });
      await run({ env, settle: noSettle });
      assert.deepStrictEqual(identities(), { 'e-p-id-1': NULLS, 'e-p-id-2': FULL });
    });

    it('the personal switch of the flusher environment applies to every queued event', async () => {
      spool.writeState('on', { cwd: folder({ telemetry: { enabled: true } }) }, { env });
      spool.append('on', start('on', 1), { env });
      await run({ env: { ...env, ADF_TELEMETRY_IDENTITY: '0' }, settle: noSettle });
      assert.deepStrictEqual(identities(), { 'e-p-id-1': NULLS });
    });

    it('a batch kept for a retry is rewritten before it is posted, and the file is updated', async () => {
      const cwd = folder({ telemetry: { enabled: true } });
      spool.writeState('s', { cwd }, { env });
      spool.append('s', start('s', 1), { env });
      respond = () => 503;
      await run({ env, settle: noSettle });
      assert.strictEqual(spool.readJson(path.join(dir, 'spool', files('spool', '.batch')[0])).events[0].attrs.identity.github_login, 'octo');
      fs.writeFileSync(path.join(cwd, '.claude', 'config', 'adf-config.json'), JSON.stringify({ telemetry: { enabled: true, identity: false } }));
      await run({ env, settle: noSettle });
      assert.deepStrictEqual(spool.readJson(path.join(dir, 'spool', files('spool', '.batch')[0])).events[0].attrs.identity, NULLS);
      respond = () => 200;
      await run({ env, settle: noSettle });
      assert.deepStrictEqual(sentEvents().at(-1).attrs.identity, NULLS);
    });

    it('frameworks and plugins of an opted-out folder or developer are removed and the start is marked; install and identity stay', async () => {
      const env0 = { profile: 'telemetry', telemetry_hash: null };
      const withEnv = (session, n) => ({ ...start(session, n), attrs: { source: 'startup', identity: { ...FULL }, install: env0, frameworks: ['bmad'], plugins: ['a@m'] } });
      const attrsById = () => Object.fromEntries(sentEvents().map((e) => [e['event.id'], e.attrs]));
      spool.writeState('out', { cwd: folder({ telemetry: { enabled: true, environment: false } }) }, { env });
      spool.writeState('on', { cwd: folder({ telemetry: { enabled: true } }) }, { env });
      spool.append('out', withEnv('out', 1), { env });
      spool.append('on', withEnv('on', 2), { env });
      await run({ env, settle: noSettle });
      const sent = attrsById();
      assert.deepStrictEqual([sent['e-p-id-1'].environment_withheld, 'frameworks' in sent['e-p-id-1'], 'plugins' in sent['e-p-id-1'], sent['e-p-id-1'].install, sent['e-p-id-1'].identity], [true, false, false, env0, FULL]);
      assert.deepStrictEqual([sent['e-p-id-2'].frameworks, sent['e-p-id-2'].plugins, 'environment_withheld' in sent['e-p-id-2']], [['bmad'], ['a@m'], false]);
    });

    it('a queued session.start whose folder is unknown goes out marked, without frameworks and plugins', async () => {
      spool.append('nowhere', { ...start('nowhere', 1), attrs: { source: 'startup', install: { profile: 'full', telemetry_hash: null }, frameworks: ['bmad'], plugins: ['a@m'] } }, { env });
      await run({ env, settle: noSettle });
      const attrs = sentEvents()[0].attrs;
      assert.deepStrictEqual([attrs.environment_withheld, 'frameworks' in attrs, 'plugins' in attrs, attrs.install.profile], [true, false, false, 'full']);
    });

    it('the personal environment switch of the flusher applies to every queued event', async () => {
      spool.writeState('on', { cwd: folder({ telemetry: { enabled: true } }) }, { env });
      spool.append('on', { ...start('on', 1), attrs: { source: 'startup', frameworks: ['bmad'], plugins: ['a@m'] } }, { env });
      await run({ env: { ...env, ADF_TELEMETRY_ENVIRONMENT: '0' }, settle: noSettle });
      const attrs = sentEvents()[0].attrs;
      assert.deepStrictEqual([attrs.environment_withheld, 'frameworks' in attrs, 'plugins' in attrs], [true, false, false]);
    });

    it('an event without identity, and events of other names, are left alone', async () => {
      spool.writeState('out', { cwd: folder({ telemetry: { enabled: true, identity: false } }) }, { env });
      spool.append('out', { ...ev('p-id', 1), 'event.name': 'session.start', 'session.id': 'out', attrs: { source: 'startup' } }, { env });
      spool.append('out', { ...ev('p-id', 2), 'session.id': 'out', attrs: { identity: { ...FULL } } }, { env });
      await run({ env, settle: noSettle });
      const byId = Object.fromEntries(sentEvents().map((e) => [e['event.id'], e.attrs]));
      assert.deepStrictEqual(byId['e-p-id-1'], { source: 'startup' });
      assert.deepStrictEqual(byId['e-p-id-2'].identity, FULL, 'only session.start is rewritten');
    });
  });
});

describe('the folder the sender stands in', () => {
  /** Where the sender that a hook started in `session` stood when it ended. */
  const standsIn = ({ session, home }, more = {}) => {
    const probe = path.join(tmp(), 'probe.cjs');
    fs.writeFileSync(probe, "process.on('exit', () => require('node:fs').writeFileSync(`${__filename}.out`, process.cwd()));");
    const r = spawnSync(process.execPath, [path.join(__dirname, '..', 'telemetry', 'telemetry-flush.cjs')], { cwd: session, encoding: 'utf8',
      env: { PATH: process.env.PATH, HOME: home, USERPROFILE: home, ADF_TELEMETRY: '0', ADF_TELEMETRY_DIR: dir, NODE_OPTIONS: `--require ${probe}`, ...more } });
    assert.deepStrictEqual([r.status, r.stderr], [0, '']);
    return fs.readFileSync(`${probe}.out`, 'utf8');
  };

  it('is the home folder: Windows deletes no folder a process stands in, and that of the session may be a worktree', () => {
    const at = { session: tmp(), home: tmp() };
    assert.strictEqual(standsIn(at), at.home);
    assert.strictEqual(standsIn(at, { NODE_EXTRA_CA_CERTS: '', SSL_CERT_DIR: '/etc/ssl' }), at.home);
  });

  it('stays that of the session when the environment has a path that is relative to it, or without a home folder', () => {
    const at = { session: tmp(), home: tmp() };
    for (const name of ['ADF_TELEMETRY_DIR', 'NODE_EXTRA_CA_CERTS', 'SSL_CERT_FILE', 'SSL_CERT_DIR']) {
      fs.writeFileSync(path.join(at.session, 'own'), '');
      assert.strictEqual(standsIn(at, { [name]: name === 'NODE_EXTRA_CA_CERTS' ? 'own' : 'other' }), at.session, name);
    }
    assert.strictEqual(standsIn({ ...at, home: path.join(at.home, 'none') }), at.session);
  });
});
