'use strict';

const { describe, it } = require('node:test');
const assert = require('node:assert');
const { growthRatio, LINEAR_BELOW } = require('./fixtures/growth-ratio.cjs');

let sink = 0;
const steps = (count) => () => { for (let i = 0; i < count; i += 1) sink = (sink * 31 + i) | 0; };

describe('growthRatio', () => {
  it('is below the limit for linear work and above it for quadratic work', () => {
    const linear = growthRatio((n) => steps(n * 1000), { start: 1000, max: 1 << 20 });
    const quadratic = growthRatio((n) => steps(n * n), { start: 1000, max: 1 << 20 });
    assert.ok(linear > 0 && linear < LINEAR_BELOW, `linear ${linear}`);
    assert.ok(quadratic > LINEAR_BELOW, `quadratic ${quadratic}`);
  });

  it('is 0 for work too small to measure', () => {
    assert.strictEqual(growthRatio(() => () => {}, { start: 1, max: 64 }), 0);
  });
});
