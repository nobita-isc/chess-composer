'use strict';

// SessionEnd reads what the Stops of its session left behind: it does not wait for a Stop that is dead, and it repeats its bounded
// step until everything is read or the time is up.

const { describe, it, after } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const { setup } = require('../lib/__tests__/fixtures/telemetry-transcripts/hook-harness.cjs');
const { readToEnd } = require('../lib/telemetry/transcript-step.cjs');
const facts = require('../lib/telemetry/session-facts.cjs');
const spool = require('../lib/telemetry/telemetry-spool.cjs');

const HOOK = 'telemetry-emit.cjs';
const SID = '33333333-3333-4333-8333-333333333333';
const PROMPT = '00000000-0000-4000-8000-0000000000b1';
const NO_SUCH_PROCESS = '2147483646';
// the time limit is stated, so no result depends on how fast the computer is
const NO_LIMIT = { ADF_TELEMETRY_READ_LIMIT_S: '3600' };
const ONE_STEP = { ADF_TELEMETRY_READ_LIMIT_S: '0' };
const readAtMost = (bytes) => ({ ADF_TELEMETRY_FINAL_READ_BYTES: String(bytes) });

const typed = { type: 'user', sessionId: SID, promptId: PROMPT, origin: { kind: 'human' }, message: { role: 'user', content: 'go' } };
const request = (id) => ({ type: 'api-request', sessionId: SID, id, querySource: 'repl_main_thread' });
const reply = (id, content = [{ type: 'text', text: 'ok' }], more = {}) => ({ type: 'assistant', sessionId: SID, ...more,
  message: { id: `msg_${id}`, role: 'assistant', model: 'm', usage: { input_tokens: 1, output_tokens: 1 }, content } });
const replies = (n, prefix = 'r') => Array.from({ length: n }, (_, i) => reply(`${prefix}${i}`));
const note = (chars) => ({ type: 'x-note', sessionId: SID, text: 'x'.repeat(chars) });
const text = (entries) => entries.map((e) => `${JSON.stringify(e)}\n`).join('');
const roots = [];
after(() => { for (const root of roots) fs.rmSync(root, { recursive: true, force: true, maxRetries: 3 }); });

/** A project with the transcript of one session, and with the agent files given by name. */
function session(entries, agents = {}) {
  const t = setup();
  roots.push(t.root);
  const transcript = path.join(t.root, 'projects', `${SID}.jsonl`);
  const agentFile = (name) => path.join(t.root, 'projects', SID, 'subagents', name);
  fs.mkdirSync(path.join(t.root, 'projects', SID, 'subagents'), { recursive: true });
  fs.writeFileSync(transcript, text(entries));
  for (const [name, list] of Object.entries(agents)) fs.writeFileSync(agentFile(name), text(list));
  const byName = (name) => t.events().filter((e) => e['event.name'] === name);
  return {
    ...t, transcript, agentFile, byName,
    lock: path.join(t.dirs.spool, 'lock', `${SID}.lock`),
    hook: (event, env = {}) => t.run(HOOK, { session_id: SID, hook_event_name: event, transcript_path: transcript, ...(event === 'SessionEnd' ? { reason: 'other' } : {}) }, env),
    requests: () => new Set(byName('turn.stop').flatMap((e) => e.attrs.usage.map((u) => u.message_id))),
    times: () => [...new Set(byName('turn.stop').map((e) => e.ts))],
    unread: () => byName('session.end').at(-1).attrs.transcript_unread,
    /** The reports of one request or tool call, the earliest first. */
    reports: (list, key, id) => byName('turn.stop').flatMap((e) => e.attrs[list].filter((row) => row[key] === id).map((row) => ({ ts: Date.parse(e.ts), row }))).sort((a, b) => a.ts - b.ts),
  };
}

describe('SessionEnd after a Stop that is dead', () => {
  it('takes the lock of the dead Stop at once and reads the whole session', () => {
    const s = session([typed, ...replies(3)]);
    fs.mkdirSync(path.dirname(s.lock), { recursive: true });
    fs.writeFileSync(s.lock, NO_SUCH_PROCESS);
    s.hook('SessionEnd');
    assert.strictEqual(s.requests().size, 3);
    assert.strictEqual(s.unread(), undefined);
    assert.strictEqual(fs.existsSync(s.lock), false, 'and frees it');
  });
});

describe('SessionEnd with more to read than one step may', () => {
  it('reads the main transcript and the agent files to their end', () => {
    const s = session([typed, ...replies(30)], { 'agent-a1.jsonl': replies(4, 'a') });
    s.hook('SessionEnd', { ...NO_LIMIT, ...readAtMost(1000) });
    assert.strictEqual(s.requests().size, 34);
    assert.strictEqual(s.unread(), undefined);
    assert.deepStrictEqual(s.state(SID).offsets, { main: fs.statSync(s.transcript).size, 'agent-a1.jsonl': fs.statSync(s.agentFile('agent-a1.jsonl')).size });
    assert.ok(s.times().length > 2, 'in several steps');
  });

  it('stops when the time is up and says that part of it stayed unread; the next Stop reads on', () => {
    const s = session([typed, ...replies(30)]);
    s.hook('SessionEnd', { ...ONE_STEP, ...readAtMost(1000) });
    assert.strictEqual(s.times().length, 1);
    assert.ok(s.requests().size > 0 && s.requests().size < 30);
    assert.strictEqual(s.unread(), true);
    s.hook('Stop');
    assert.strictEqual(s.requests().size, 30);
  });

  it('ends at an agent file that exists but cannot be opened', { skip: process.platform === 'win32' || (process.getuid && process.getuid() === 0) }, () => {
    const s = session([typed, ...replies(30)], { 'agent-a1.jsonl': replies(4, 'a') });
    fs.chmodSync(s.agentFile('agent-a1.jsonl'), 0o000);
    try { s.hook('SessionEnd', { ...NO_LIMIT, ...readAtMost(1000) }); } finally { fs.chmodSync(s.agentFile('agent-a1.jsonl'), 0o600); }
    assert.strictEqual(s.requests().size, 30);
    assert.strictEqual(s.unread(), true);
  });

  it('records nothing for a step that finds no request, tool call or prompt', () => {
    const s = session([typed, ...replies(3), note(3000), note(3000)]);
    s.hook('SessionEnd', { ...NO_LIMIT, ...readAtMost(1000) });
    assert.strictEqual(s.requests().size, 3);
    assert.strictEqual(s.times().length, 1);
    assert.strictEqual(s.unread(), undefined);
  });
});

describe('a request or tool call that two steps report', () => {
  const firstStep = (entries, count) => ({ ...NO_LIMIT, ...readAtMost(Buffer.byteLength(text(entries.slice(0, count))) + 5) });

  it('has all its facts in the earliest report when the first step ends inside the message', () => {
    const entries = [typed, request('q1'), reply('split', [{ type: 'text', text: 'one' }], { requestRef: 'q1' }), reply('split', [{ type: 'text', text: 'two' }], { requestRef: 'q1' }), ...replies(2)];
    const s = session(entries);
    s.hook('SessionEnd', firstStep(entries, 3));
    const [first, second] = s.reports('usage', 'message_id', 'msg_split');
    assert.strictEqual(first.row.query_source, 'repl_main_thread');
    assert.ok(second.ts > first.ts, 'the server keeps the first one by time');
  });

  it('has all its facts in the earliest report when the first step ends before the failed result', () => {
    const call = reply('call', [{ type: 'tool_use', id: 'toolu_split', name: 'Agent', input: { subagent_type: 'researcher', prompt: 'look' } }]);
    const failed = { type: 'user', sessionId: SID, promptId: PROMPT, message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: 'toolu_split', is_error: true, content: 'no' }] } };
    const entries = [typed, call, failed, ...replies(2)];
    const s = session(entries);
    s.hook('SessionEnd', firstStep(entries, 2));
    const [first, second] = s.reports('tools', 'tool_use_id', 'toolu_split');
    assert.deepStrictEqual([first.row.prompt_id, first.row.subagent_type], [PROMPT, 'researcher']);
    assert.strictEqual(second.row.is_error, true);
    assert.ok(second.ts > first.ts, 'the server keeps the first one by time');
  });
});

describe('the reading loop itself', () => {
  /** Runs it with a recorder that answers `ok` or not, and gives up when a broken rule would go on for ever. */
  function run(s, { ok = true, env = {}, ...replaced } = {}) {
    const turns = [];
    const info = {};
    const recorder = { record(name, attrs, ctx) {
      if (name !== 'turn.stop') return true;
      turns.push({ attrs, at: ctx.at });
      if (turns.length > 40) throw new Error('still reading');
      return ok;
    } };
    const p = { session_id: SID, cwd: s.project, transcript_path: s.transcript };
    readToEnd(p, recorder, facts, { ...spool, ...replaced }, { ADF_TELEMETRY_DIR: s.dirs.spool, ...NO_LIMIT, ...env }, info);
    return { turns, unread: info.unread };
  }

  it('ends after a step whose event was not written, and after one whose state was not saved', () => {
    const small = readAtMost(1000);
    const failed = run(session([typed, ...replies(30)]), { ok: false, env: small });
    assert.deepStrictEqual([failed.turns.length, failed.unread], [1, true]);
    const unsaved = run(session([typed, ...replies(30)]), { writeState: () => false, env: small });
    assert.deepStrictEqual([unsaved.turns.length, unsaved.unread], [1, true]);
  });

  it('starts a further step only when one as long as the last ends within 4 seconds', (t) => {
    const read = (secondsPerStep) => {
      const s = session([typed, ...replies(30)]);
      let clock = 0.5;
      const uptime = t.mock.method(process, 'uptime', () => clock);
      const ensureRoot = () => { clock += secondsPerStep; return true; };
      const { turns, unread } = run(s, { ensureRoot, env: { ...readAtMost(1000), ADF_TELEMETRY_READ_LIMIT_S: '' } });
      uptime.mock.restore();
      return { steps: turns.length, unread };
    };
    assert.deepStrictEqual(read(2), { steps: 1, unread: true });
    assert.deepStrictEqual(read(1), { steps: 3, unread: true });
    assert.strictEqual(read(0).unread, false);
  });

  it('ends without the lock and says that the transcript stayed unread', () => {
    const s = session([typed, ...replies(3)]);
    fs.mkdirSync(path.dirname(s.lock), { recursive: true });
    fs.writeFileSync(s.lock, String(process.pid));
    const held = run(s, { env: { ADF_TELEMETRY_LOCK_TIMEOUT_MS: '0' } });
    assert.deepStrictEqual([held.turns.length, held.unread], [0, true]);
  });

  it('makes no further step when the first one read everything', () => {
    let steps = 0;
    const ensureRoot = () => { steps += 1; return true; };
    const { turns } = run(session([typed, ...replies(3)]), { ensureRoot });
    assert.deepStrictEqual([steps, turns.length], [1, 1]);
  });

  it('ends after a further step that could not start', () => {
    let steps = 0;
    const ensureRoot = () => {
      steps += 1;
      if (steps > 40) throw new Error('still reading');
      return steps === 1;
    };
    const { turns, unread } = run(session([typed, ...replies(30)]), { ensureRoot, env: readAtMost(1000) });
    assert.deepStrictEqual([steps, turns.length, unread], [2, 1, true]);
  });

  it('gives all events of one step one time, and the next step a later one even within one millisecond', (t) => {
    const one = run(session([typed, ...replies(2300)]));
    assert.deepStrictEqual([one.turns.length, new Set(one.turns.map((e) => e.at)).size], [3, 1]);
    const s = session([typed, ...replies(30)]);
    const now = Date.now();
    t.mock.method(Date, 'now', () => now);
    const several = run(s, { env: readAtMost(1000) }).turns.map((e) => e.at);
    assert.ok(several.length > 2);
    assert.deepStrictEqual(several, several.map((_, i) => now + i));
  });
});

describe('Stop', () => {
  it('reads one bounded step, however much is left', () => {
    const s = session([typed, reply('early'), ...Array.from({ length: 17 }, () => note(1024 * 1024)), reply('late')]);
    s.hook('Stop', NO_LIMIT);
    assert.deepStrictEqual([...s.requests()], ['msg_early']);
    s.hook('Stop', NO_LIMIT);
    assert.deepStrictEqual([...s.requests()], ['msg_early', 'msg_late']);
  });
});
