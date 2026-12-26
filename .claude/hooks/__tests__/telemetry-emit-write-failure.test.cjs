'use strict';

// A Stop whose events were not written must not move the transcript offsets: the next Stop reads the same lines again.

const { describe, it } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const { setup } = require('../lib/__tests__/fixtures/telemetry-transcripts/hook-harness.cjs');
const { transcriptStep } = require('../lib/telemetry/transcript-step.cjs');
const facts = require('../lib/telemetry/session-facts.cjs');
const spool = require('../lib/telemetry/telemetry-spool.cjs');

const FIXTURES = path.join(__dirname, '..', 'lib', '__tests__', 'fixtures', 'telemetry-transcripts');
const SID = '22222222-2222-4222-8222-222222222222';

function session() {
  const t = setup();
  const dir = path.join(t.root, 'claude-projects');
  fs.cpSync(FIXTURES, dir, { recursive: true });
  const transcript = path.join(dir, 'main.jsonl');
  const call = { type: 'assistant', uuid: 'u-task', sessionId: SID, message: { id: 'msg_task', role: 'assistant', model: 'm', usage: { input_tokens: 1, output_tokens: 1 },
    content: [{ type: 'tool_use', id: 'toolu_RETRY', name: 'Agent', input: { subagent_type: 'researcher', prompt: 'read the docs' } }] } };
  fs.appendFileSync(transcript, `${JSON.stringify(call)}\n`);
  const env = { ADF_TELEMETRY_DIR: t.dirs.spool };
  const p = { session_id: SID, cwd: t.project, transcript_path: transcript };
  const step = (recorder) => transcriptStep(p, recorder, facts, spool, env, { final: false });
  return { env, p, step, state: () => spool.readState(SID, env) };
}

/** A recorder that answers per event name (a list: one answer per event): 'ok' writes, 'held' is a project block, anything else fails. */
function recorder(answers) {
  const written = [];
  const seen = {};
  return {
    written,
    record(name, attrs, ctx) {
      seen[name] = (seen[name] || 0) + 1;
      const answer = (Array.isArray(answers[name]) ? answers[name][seen[name] - 1] : answers[name]) || 'ok';
      if (answer === 'ok') { written.push({ name, attrs, at: ctx.at }); return true; }
      if (answer === 'held') ctx.outcome.held = true;
      return false;
    },
  };
}

describe('a step with more rows than one event may carry', () => {
  const P = '00000000-0000-4000-8000-0000000000a1';
  const reply = (id, tools) => ({ type: 'assistant', sessionId: SID, message: { id: `msg_${id}`, role: 'assistant', model: 'm', usage: { input_tokens: 1, output_tokens: 1 },
    content: tools.map((name, n) => ({ type: 'tool_use', id: `toolu_${id}_${n}`, name, input: name === 'Skill' ? { skill: 'adf-docs' } : {} })) } });
  const typed = { type: 'user', sessionId: SID, promptId: P, origin: { kind: 'human' }, message: { role: 'user', content: 'go' } };
  const interrupt = { type: 'user', sessionId: SID, promptId: P, message: { role: 'user', content: [{ type: 'text', text: '[Request interrupted by user]' }] } };

  function large(entries) {
    const t = setup();
    const transcript = path.join(t.root, 'large.jsonl');
    fs.writeFileSync(transcript, entries.map((e) => `${JSON.stringify(e)}\n`).join(''));
    const env = { ADF_TELEMETRY_DIR: t.dirs.spool };
    const p = { session_id: SID, cwd: t.project, transcript_path: transcript };
    return { t, p, env, step: (rec, final = false) => { transcriptStep(p, rec, facts, spool, env, { final }); return rec.written.filter((e) => e.name === 'turn.stop'); }, offsets: () => spool.readState(SID, env).offsets };
  }
  const requests = (n) => [typed, ...Array.from({ length: n }, (_, i) => reply(i, [i === 0 ? 'Skill' : 'Read'])), interrupt];
  const ids = (events, list, key) => events.flatMap((e) => e.attrs[list].map((row) => row[key]));

  it('is recorded as several events of one time that hold every row once', () => {
    const s = large(requests(2300));
    const before = Date.now();
    const turns = s.step(recorder({}));
    const after = Date.now();
    assert.deepStrictEqual(turns.map((e) => [e.attrs.usage.length, e.attrs.tools.length]), [[1000, 1000], [1000, 1000], [300, 300]]);
    assert.strictEqual(new Set(ids(turns, 'usage', 'message_id')).size, 2300);
    assert.strictEqual(new Set(ids(turns, 'tools', 'tool_use_id')).size, 2300);
    assert.ok(turns[0].at >= before && turns[0].at <= after, 'the time of the step');
    assert.ok(turns.every((e) => e.at === turns[0].at), 'one time');
    assert.ok(turns.every((e) => e.attrs.tokens_status === 'ok' && e.attrs.final === false));
    assert.deepStrictEqual(turns.map((e) => (e.attrs.skill_starts || []).length), [1, 0, 0]);
    assert.deepStrictEqual(turns.map((e) => (e.attrs.prompt_contexts || []).length), [1, 0, 0]);
    // interrupts have no id, so the server adds them up: they go with the last event, after every other one was written
    assert.deepStrictEqual(turns.map((e) => e.attrs.prompt_signals), [[], [], [{ prompt_id: P, interrupts: 1 }]]);
  });

  it('1,000 rows are one event with its own time; 1,001 tool calls of one request are two', () => {
    const one = large(requests(1000)).step(recorder({}));
    assert.deepStrictEqual(one.map((e) => [e.attrs.usage.length, e.attrs.tools.length, e.attrs.prompt_signals.length, e.at]), [[1000, 1000, 1, undefined]]);
    const two = large([typed, reply('many', Array(1001).fill('Read'))]).step(recorder({}));
    assert.deepStrictEqual(two.map((e) => [e.attrs.usage.length, e.attrs.tools.length]), [[1, 1000], [0, 1]]);
  });

  it('a Stop ends at the first event that cannot be written and keeps the offsets; the next Stop sends everything', () => {
    const s = large(requests(2300));
    const turns = s.step(recorder({ 'turn.stop': ['ok', 'fail', 'ok'] }));
    assert.deepStrictEqual([turns.length, turns[0].attrs.prompt_signals], [1, []]);
    assert.deepStrictEqual(s.offsets(), {});
    const again = s.step(recorder({}));
    assert.strictEqual(new Set(ids(again, 'usage', 'message_id')).size, 2300);
    assert.ok(s.offsets().main > 0);
  });

  it('a SessionEnd tries every event: no later step would', () => {
    const turns = large(requests(2300)).step(recorder({ 'turn.stop': ['ok', 'fail', 'ok'] }), true);
    assert.deepStrictEqual(turns.map((e) => [e.attrs.usage.length, e.attrs.final, e.attrs.prompt_signals.length]), [[1000, true, 0], [300, true, 1]]);
  });

  it('events held by a project block are all counted and the offsets move', () => {
    const s = large(requests(2300));
    assert.deepStrictEqual(s.step(recorder({ 'turn.stop': 'held' })), []);
    assert.strictEqual(spool.takeDropped(s.env), 3);
    assert.ok(s.offsets().main > 0);
  });

  it('through the hook, the events of one Stop carry the same time', () => {
    const { t, p } = large(requests(1500));
    const run = t.run('telemetry-emit.cjs', { ...p, hook_event_name: 'Stop' });
    assert.strictEqual(run.status, 0, run.stderr);
    const turns = t.events().filter((e) => e['event.name'] === 'turn.stop');
    assert.deepStrictEqual(turns.map((e) => e.attrs.usage.length), [1000, 500]);
    assert.strictEqual(turns[0].ts, turns[1].ts);
    assert.notStrictEqual(turns[0]['event.id'], turns[1]['event.id']);
  });
});

describe('transcript step when an event is not written', () => {
  it('a failed append keeps the offsets, so the next Stop records the same usage', () => {
    const s = session();
    s.step(recorder({ 'turn.stop': 'fail', 'agent.task': 'fail' }));
    assert.deepStrictEqual(s.state().offsets, {}, 'offsets stay where they were');
    const retry = recorder({});
    s.step(retry);
    const turn = retry.written.find((e) => e.name === 'turn.stop');
    assert.ok(turn && turn.attrs.usage.length > 0, 'the usage of the failed Stop is sent by the next one');
    assert.ok(Object.keys(s.state().offsets).length > 0, 'offsets move once the write worked');
  });

  it('a task written before the failing turn.stop is remembered and not sent again', () => {
    const s = session();
    s.step(recorder({ 'turn.stop': 'fail' }));
    assert.ok(s.state().skill_state.sent.includes('toolu_RETRY'));
    const retry = recorder({});
    s.step(retry);
    assert.deepStrictEqual(retry.written.filter((e) => e.name === 'agent.task'), []);
    assert.ok(retry.written.some((e) => e.name === 'turn.stop'));
  });

  it('a task whose write failed is sent again', () => {
    const s = session();
    s.step(recorder({ 'agent.task': 'fail' }));
    assert.deepStrictEqual((s.state().skill_state || {}).sent || [], []);
    const retry = recorder({});
    s.step(retry);
    assert.strictEqual(retry.written.filter((e) => e.name === 'agent.task').length, 2, 'both tasks of the fixture');
  });

  it('events held by a project block are an intended drop: offsets move and each is counted', () => {
    // two tasks and one turn.stop
    const s = session();
    s.step(recorder({ 'agent.task': 'held', 'turn.stop': 'held' }));
    assert.ok(Object.keys(s.state().offsets).length > 0);
    assert.strictEqual(spool.takeDropped(s.env), 3);
    const next = recorder({});
    s.step(next);
    assert.deepStrictEqual(next.written.map((e) => e.name).filter((n) => n === 'agent.task'), [], 'a held task is not retried');
  });

  it('a failed task keeps its turn.stop back, so the retry sends the usage rows once', () => {
    const s = session();
    const first = recorder({ 'agent.task': 'fail' });
    s.step(first);
    assert.deepStrictEqual(first.written.filter((e) => e.name === 'turn.stop'), [], 'the turn.stop waits for the step that moves the offsets');
    const retry = recorder({});
    s.step(retry);
    assert.strictEqual(retry.written.filter((e) => e.name === 'turn.stop').length, 1);
    const again = recorder({});
    s.step(again);
    assert.deepStrictEqual(again.written.filter((e) => e.name === 'turn.stop').flatMap((e) => e.attrs.usage), [], 'the usage is not read a third time');
  });

  it('SessionEnd still records the turn.stop after a failed task: no later step would', () => {
    const t = session();
    const rec = recorder({ 'agent.task': 'fail' });
    const p = { session_id: SID, cwd: t.p.cwd, transcript_path: t.p.transcript_path };
    transcriptStep(p, rec, facts, spool, t.env, { final: true });
    assert.strictEqual(rec.written.filter((e) => e.name === 'turn.stop').length, 1);
  });

  it('held events of one step are counted in one counter file', () => {
    const s = session();
    s.step(recorder({ 'agent.task': 'held', 'turn.stop': 'held' }));
    const files = fs.readdirSync(path.join(s.env.ADF_TELEMETRY_DIR, 'state')).filter((n) => n.startsWith('dropped.'));
    assert.strictEqual(files.length, 1);
    assert.strictEqual(spool.takeDropped(s.env), 3);
  });
});
