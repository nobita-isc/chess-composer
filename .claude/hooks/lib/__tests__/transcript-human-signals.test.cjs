'use strict';

const { describe, it } = require('node:test');
const assert = require('node:assert');
const { isRejection, isInterrupt, createInterruptCounter, MAX_REJECTION_CHARS, MAX_PROMPT_SIGNALS } = require('../telemetry/transcript-human-signals.cjs');

const PLAIN = "The user doesn't want to proceed with this tool use. The tool use was rejected (eg. if it was a file edit, the new_string was NOT written to the file).";
const asBlocks = (text) => [{ type: 'text', text }];

describe('isRejection', () => {
  it('detects the plain refusal in string and block content', () => {
    assert.strictEqual(isRejection(PLAIN), true);
    assert.strictEqual(isRejection(asBlocks(PLAIN)), true);
  });

  it('detects the forms that carry feedback and the "right now" form', () => {
    assert.strictEqual(isRejection("The user doesn't want to proceed with this tool use. To tell you how to proceed, the user said:\nuse another way"), true);
    assert.strictEqual(isRejection("The user doesn't want to take this action right now. STOP what you are doing."), true);
  });

  it('detects the interrupt marker a tool_result holds when Esc is pressed while the tool runs', () => {
    assert.strictEqual(isRejection('[Request interrupted by user for tool use]'), true);
    assert.strictEqual(isRejection(asBlocks('[Request interrupted by user for tool use]')), true);
    assert.strictEqual(isRejection('[Request interrupted by user]'), false, 'the plain interrupt of a request is not a tool refusal');
    assert.strictEqual(isRejection(' [Request interrupted by user for tool use]'), false, 'anchored at the start');
  });

  it('tolerates a curly apostrophe', () => {
    assert.strictEqual(isRejection('The user doesn’t want to proceed with this tool use.'), true);
  });

  it('is false for ordinary error text and for other shapes, without throwing', () => {
    assert.strictEqual(isRejection('Error: file not found'), false);
    assert.strictEqual(isRejection(''), false);
    for (const odd of [null, undefined, 7, {}, [], [null], [{ type: 'image' }], [{ type: 'text', text: 3 }]]) assert.strictEqual(isRejection(odd), false);
  });

  it('reads only the head of the text', () => {
    assert.strictEqual(isRejection(`${'x'.repeat(MAX_REJECTION_CHARS)}${PLAIN}`), false);
    assert.strictEqual(isRejection(` ${PLAIN}`), false, 'the prefix is anchored at the start');
    assert.strictEqual(isRejection(`${PLAIN}${'y'.repeat(5000)}`), true);
  });

  it('tests the first text block only', () => {
    assert.strictEqual(isRejection([{ type: 'text', text: 'something else' }, { type: 'text', text: PLAIN }]), false);
  });
});

describe('isInterrupt', () => {
  const line = (content, type = 'user') => ({ type, message: { role: type, content } });

  it('detects the interrupt marker in string and block content, with the tool-use form', () => {
    assert.strictEqual(isInterrupt(line('[Request interrupted by user]')), true);
    assert.strictEqual(isInterrupt(line(asBlocks('[Request interrupted by user]'))), true);
    assert.strictEqual(isInterrupt(line(asBlocks('[Request interrupted by user for tool use]'))), true);
  });

  it('is false for a tool result, an assistant line, other text and broken input', () => {
    assert.strictEqual(isInterrupt(line([{ type: 'tool_result', tool_use_id: 't', content: '[Request interrupted by user]' }])), false);
    assert.strictEqual(isInterrupt(line(asBlocks('[Request interrupted by user]'), 'assistant')), false);
    assert.strictEqual(isInterrupt(line('please stop')), false);
    for (const odd of [null, undefined, 3, {}, { type: 'user' }, line(null)]) assert.strictEqual(isInterrupt(odd), false);
  });
});

describe('createInterruptCounter', () => {
  it('ignores ids that are not prompt ids', () => {
    const c = createInterruptCounter();
    for (const bad of [null, undefined, '', 'has space', 'x'.repeat(65), 5]) c.add(bad);
    assert.deepStrictEqual(c.entries(), []);
  });

  it('sums repeated ids and keeps first-seen order', () => {
    const c = createInterruptCounter();
    for (const id of ['p2', 'p1', 'p2']) c.add(id);
    assert.deepStrictEqual(c.entries(), [{ prompt_id: 'p2', interrupts: 2 }, { prompt_id: 'p1', interrupts: 1 }]);
  });

  it('keeps at most 50 prompts', () => {
    const c = createInterruptCounter();
    for (let i = 0; i < MAX_PROMPT_SIGNALS + 1; i += 1) c.add(`p${i}`);
    const out = c.entries();
    assert.strictEqual(out.length, MAX_PROMPT_SIGNALS);
    assert.strictEqual(out[0].prompt_id, 'p0');
  });
});
