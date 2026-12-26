'use strict';

// What one transcript read costs and what it leaves behind: the bytes read for a long line, bytes left unread when a file
// cannot be opened, and tool calls whose result arrives in a later read.

const { describe, it, mock, after } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { readLines } = require('../telemetry/transcript-read-lines.cjs');
const { readTranscriptDelta } = require('../telemetry/transcript-delta.cjs');

const tempRoots = [];
const tmp = () => { const d = fs.mkdtempSync(path.join(os.tmpdir(), 'adf-delta-bounds-')); tempRoots.push(d); return d; };
after(() => { for (const d of tempRoots) fs.rmSync(d, { recursive: true, force: true }); });

describe('readLines on a line longer than the budget', () => {
  const LINE = 200000; // bytes of the long line, its newline included
  const body = `{"pad":"${'x'.repeat(LINE - 11)}"}\n`;
  const file = path.join(tmp(), 'long.jsonl');
  // short lines follow, more than three times the long line, so an over-read is not cut off by the end of the file
  fs.writeFileSync(file, body + '{"a":1}\n'.repeat(4 * LINE / 8));
  assert.strictEqual(Buffer.byteLength(body), LINE);

  /** Bytes the reads return, counted at fs.readSync. */
  function counted(budget) {
    const real = fs.readSync;
    let total = 0;
    const spy = mock.method(fs, 'readSync', (...args) => { const n = real(...args); total += n; return n; });
    try { return { got: readLines(file, 0, budget), total }; } finally { spy.mock.restore(); }
  }

  for (const budget of [LINE - 1, LINE, LINE + 1]) {
    it(`budget ${budget === LINE ? 'L' : budget < LINE ? 'L-1' : 'L+1'}: whole line read, total below twice the line, offset after a newline`, () => {
      const { got, total } = counted(budget);
      assert.ok(total < 2 * LINE, `read ${total} bytes for a line of ${LINE}`);
      assert.ok(got.lines.length >= 1 && got.lines[0].length === LINE - 1, 'the long line comes back whole');
      assert.strictEqual(fs.readFileSync(file).subarray(got.offset - 1, got.offset).toString(), '\n', 'the offset is after a newline');
      assert.strictEqual(got.bytes, total, 'the bytes counted for the step are the bytes read');
    });
  }

  it('a budget of one byte reads the line in doubling chunks, once', () => {
    const { got, total } = counted(1);
    assert.ok(total < 2 * LINE);
    assert.strictEqual(got.lines[0].length, LINE - 1);
  });
});

describe('a file that exists but cannot be opened leaves its bytes unread', () => {
  const canChmod = process.platform !== 'win32' && !(process.getuid && process.getuid() === 0);
  const line = `${JSON.stringify({ type: 'user', sessionId: 's', message: { role: 'user', content: 'x' } })}\n`;

  it('the main transcript: more is set, status unavailable; a missing file sets nothing', { skip: !canChmod }, () => {
    const dir = tmp();
    const file = path.join(dir, 'main.jsonl');
    fs.writeFileSync(file, line);
    fs.chmodSync(file, 0o000);
    try {
      const r = readTranscriptDelta(file);
      assert.deepStrictEqual([r.status, r.more], ['unavailable', true]);
    } finally { fs.chmodSync(file, 0o600); }
    const gone = readTranscriptDelta(path.join(dir, 'none.jsonl'));
    assert.deepStrictEqual([gone.status, gone.more], ['unavailable', false]);
  });

  it('an agent file: partial, more is set', { skip: !canChmod }, () => {
    const dir = tmp();
    const file = path.join(dir, 'main.jsonl');
    fs.writeFileSync(file, line);
    const sub = path.join(dir, 'main', 'subagents', 'agent-a.jsonl');
    fs.mkdirSync(path.dirname(sub), { recursive: true });
    fs.writeFileSync(sub, line);
    fs.chmodSync(sub, 0o000);
    try {
      const r = readTranscriptDelta(file);
      assert.deepStrictEqual([r.status, r.more], ['partial', true]);
    } finally { fs.chmodSync(sub, 0o600); }
  });
});

describe('the offsets of agent files', () => {
  const canChmod = process.platform !== 'win32' && !(process.getuid && process.getuid() === 0);
  const line = (id) => `${JSON.stringify({ type: 'assistant', sessionId: 's', message: { id, role: 'assistant', model: 'm', content: [], usage: { input_tokens: 1, output_tokens: 1 } } })}\n`;

  it('stay while the folder of a workflow run cannot be entered, and go when the run is deleted', { skip: !canChmod }, () => {
    const dir = tmp();
    const file = path.join(dir, 'main.jsonl');
    const run = path.join(dir, 'main', 'subagents', 'workflows', 'wf_1');
    fs.mkdirSync(run, { recursive: true });
    fs.writeFileSync(file, line('msg_main'));
    fs.writeFileSync(path.join(run, 'agent-a.jsonl'), line('msg_a'));
    const first = readTranscriptDelta(file);
    fs.chmodSync(run, 0o000);
    let locked;
    try { locked = readTranscriptDelta(file, first.offsets); } finally { fs.chmodSync(run, 0o700); }
    assert.deepStrictEqual(locked.offsets, first.offsets);
    assert.deepStrictEqual(readTranscriptDelta(file, locked.offsets).usage, [], 'nothing is read twice');
    fs.rmSync(run, { recursive: true });
    assert.deepStrictEqual(Object.keys(readTranscriptDelta(file, locked.offsets).offsets), ['main']);
  });
});

describe('a tool result that arrives in a later read', () => {
  const call = (id, name, input = {}) => ({ type: 'assistant', sessionId: 's', message: { id: `msg_${id}`, role: 'assistant', model: 'm', content: [{ type: 'tool_use', id, name, input }], usage: { input_tokens: 1, output_tokens: 1 } } });
  const result = (id, text, isError) => ({ type: 'user', sessionId: 's', message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: id, content: text, ...(isError ? { is_error: true } : {}) }] } });
  const lines = (list) => list.map((e) => `${JSON.stringify(e)}\n`).join('');
  const PR = 'https://github.com/o/r/pull/12';

  function twoReads(first, second) {
    const file = path.join(tmp(), 'main.jsonl');
    fs.writeFileSync(file, lines(first));
    const a = readTranscriptDelta(file);
    fs.appendFileSync(file, lines(second));
    const b = readTranscriptDelta(file, a.offsets, { toolState: a.toolState });
    return { a, b };
  }

  it('its error and its pull request link are not lost', () => {
    const { a, b } = twoReads([call('toolu_1', 'Bash', { command: 'gh pr create --fill' }), call('toolu_2', 'Read'), call('toolu_3', 'Bash')],
      [result('toolu_1', `opened ${PR}`), result('toolu_2', 'denied', true)]);
    assert.deepStrictEqual(a.tools.map((t) => t.is_error), [false, false, false]);
    assert.deepStrictEqual(Object.keys(a.toolState), ['toolu_1', 'toolu_2', 'toolu_3']);
    assert.deepStrictEqual(a.toolState.toolu_1, { tool: 'Bash', pr: 1 }, 'the mark lives in the saved state');
    assert.strictEqual(a.toolState.toolu_3, 'Bash', 'an ordinary call stays a plain name');
    assert.deepStrictEqual(b.tools, [{ tool_use_id: 'toolu_2', tool: 'Read', is_error: true }], 'only an error needs a second row');
    assert.deepStrictEqual(b.prLinks, [PR]);
    assert.deepStrictEqual(b.toolState, { toolu_3: 'Bash' }, 'answered calls leave the state');
  });

  it('a call answered in the same read is not kept', () => {
    const { a } = twoReads([call('toolu_1', 'Bash'), result('toolu_1', 'ok')], []);
    assert.deepStrictEqual(a.toolState, {});
  });

  it('the saved map is bounded, oldest first, and ignores values that are not names', () => {
    const calls = Array.from({ length: 260 }, (_, i) => call(`toolu_${i}`, 'Bash'));
    const { a } = twoReads(calls, []);
    const ids = Object.keys(a.toolState);
    assert.strictEqual(ids.length, 200);
    assert.strictEqual(ids[0], 'toolu_60');
    const file = path.join(tmp(), 'main.jsonl');
    fs.writeFileSync(file, '');
    const b = readTranscriptDelta(file, {}, { toolState: { ok: 'Bash', marked: { tool: 'Bash', pr: 1 }, bad: 5, worse: { x: 1 }, noTool: { pr: 1 }, badMark: { tool: 'Bash', pr: 2 }, emptyName: { tool: '', pr: 1 } } });
    assert.deepStrictEqual(b.toolState, { ok: 'Bash', marked: { tool: 'Bash', pr: 1 } });
  });

  const prCall = (id, command) => call(id, 'Bash', { command });
  const links = (list) => readTranscriptDelta((() => { const f = path.join(tmp(), 'main.jsonl'); fs.writeFileSync(f, lines(list)); return f; })());

  it('keeps a link printed by a command that creates a pull request', () => {
    assert.deepStrictEqual(links([prCall('t1', 'gh pr create --fill'), result('t1', PR)]).prLinks, [PR]);
    assert.deepStrictEqual(links([prCall('t1', 'cd x && glab mr create -f'), result('t1', PR)]).prLinks, [PR]);
    assert.deepStrictEqual(links([prCall('t1', 'hub pull-request -m x'), result('t1', PR)]).prLinks, [PR]);
    assert.deepStrictEqual(links([prCall('t1', 'gh pr new --fill'), result('t1', PR)]).prLinks, [PR]);
    assert.deepStrictEqual(links([prCall('t1', 'glab mr new -f'), result('t1', PR)]).prLinks, [PR]);
  });

  it('drops links printed by commands that only list or view pull requests', () => {
    const three = ['https://github.com/o/r/pull/1', 'https://github.com/o/r/pull/2', 'https://github.com/o/r/pull/3'].join('\n');
    assert.deepStrictEqual(links([prCall('t1', 'gh pr list'), result('t1', three)]).prLinks, []);
    assert.deepStrictEqual(links([prCall('t1', 'gh pr view 12'), result('t1', PR)]).prLinks, []);
    assert.deepStrictEqual(links([call('t1', 'Bash'), result('t1', PR)]).prLinks, []);
  });

  it('keeps the link of a created pull request whose result lands in a later read', () => {
    const { a, b } = twoReads([prCall('t1', 'gh pr create'), prCall('t2', 'gh pr list')], [result('t1', PR), result('t2', 'https://github.com/o/r/pull/99')]);
    assert.deepStrictEqual([a.prLinks, b.prLinks], [[], [PR]]);
  });

  it('loads state saved before the mark existed as unmarked', () => {
    const file = path.join(tmp(), 'main.jsonl');
    fs.writeFileSync(file, lines([result('old', PR)]));
    assert.deepStrictEqual(readTranscriptDelta(file, {}, { toolState: { old: 'Bash' } }).prLinks, []);
  });

  it('the emitted tool rows carry no mark', () => {
    const r = links([prCall('t1', 'gh pr create'), result('t1', PR)]);
    assert.deepStrictEqual(r.tools, [{ tool_use_id: 't1', tool: 'Bash', is_error: false }]);
    const { b } = twoReads([prCall('t1', 'gh pr create')], [result('t1', 'denied', true)]);
    assert.deepStrictEqual(b.tools, [{ tool_use_id: 't1', tool: 'Bash', is_error: true }]);
  });
});
