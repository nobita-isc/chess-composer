'use strict';

const { describe, it } = require('node:test');
const assert = require('node:assert');
const { newState } = require('../telemetry/session-facts.cjs');
const { withSegment } = require('../telemetry/session-segment.cjs');

describe('session-facts newState', () => {
  it('says that this version counts the commits of the session, from its start on', () => {
    const state = newState(__dirname, { now: 5000, run: () => { throw new Error('no git'); } });
    assert.deepStrictEqual([state.started_at, state.commits_since, 'worked_at' in state], [5000, 5000, false]);
  });

  it('a segment that begins later counts from its own start, whoever began the session', () => {
    for (const state of [{ started_at: 1000, commits_since: 1000 }, { started_at: 1000 }]) assert.strictEqual(withSegment(state, { started_at: 7000, start_head: null }).commits_since, 7000);
    const older = { started_at: 1000 };
    assert.strictEqual(withSegment(older, { started_at: 1000, start_head: null }), older, 'one that is in the state already changes nothing');
  });
});
