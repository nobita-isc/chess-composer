'use strict';

// How the cost of a function grows with its input, without a time budget: the CPU time of an input four times as long,
// divided by that of the input. Linear work gives about 4, quadratic about 16. CPU time leaves out the time other
// processes take, and both sizes are measured in turns with the best of each kept, so a busy machine slows both alike.

const LINEAR_BELOW = 8;
const ENOUGH_MS = 5;
const ROUNDS = 6;

function cpuMs(fn) {
  const before = process.cpuUsage();
  fn();
  const used = process.cpuUsage(before);
  return (used.user + used.system) / 1000;
}

/**
 * @param {(size: number) => () => void} prepare builds the input of a size and returns the work to measure
 * @param {{ start: number, max: number }} sizes the smaller input grows from `start` until it takes a few milliseconds
 * @returns {number} the ratio; 0 when even `max` takes no measurable time, which quadratic work of that size could not
 */
function growthRatio(prepare, { start, max }) {
  let size = start;
  prepare(size)(); // compile first
  while (cpuMs(prepare(size)) < ENOUGH_MS) {
    if (size >= max) return 0;
    size = Math.min(max, size * 2);
  }
  const small = prepare(size);
  const large = prepare(size * 4);
  let smallMs = Infinity;
  let largeMs = Infinity;
  for (let round = 1; round <= ROUNDS; round += 1) {
    smallMs = Math.min(smallMs, cpuMs(small));
    largeMs = Math.min(largeMs, cpuMs(large));
    smallMs = Math.min(smallMs, cpuMs(small));
    if (round >= 2 && largeMs < smallMs * LINEAR_BELOW) break;
  }
  return largeMs / smallMs;
}

module.exports = { growthRatio, LINEAR_BELOW };
