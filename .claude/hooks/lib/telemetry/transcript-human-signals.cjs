'use strict';

/**
 * transcript-human-signals.cjs - what a person did to a tool call or a prompt, read from transcript lines:
 * a refused permission prompt (or an Esc while the tool ran) and an interrupt of a request.
 * Only booleans and counts leave this module: the result text and the interrupt text are tested, never kept.
 * Stateless across reads: interrupt counts are per delta.
 * @module transcript-human-signals
 */

const { PROMPT_ID } = require('./telemetry-values.cjs');

// Claude Code writes the refusal with a straight apostrophe (checked on 2.1.346); the curly one is tolerated.
// The prefixes are internal strings: keep them in this one place. The last one is the text a tool_result holds when the
// user pressed Esc while the tool ran.
const REJECTION = /^(?:The user doesn['’]t want to (?:proceed with this tool use|take this action right now)|\[Request interrupted by user for tool use\])/;
const INTERRUPT = '[Request interrupted by user';
// Feedback a person typed into a refusal follows the prefix, so only the head of the text is ever read.
const MAX_REJECTION_CHARS = 200;
const MAX_PROMPT_SIGNALS = 50;

/** First text of a tool_result content (a string, or the first text block of a list); '' when there is none. */
function firstText(content) {
  if (typeof content === 'string') return content;
  if (!Array.isArray(content)) return '';
  const block = content.find((c) => c && c.type === 'text' && typeof c.text === 'string');
  return block ? block.text : '';
}

/** True when the result of a tool call is a refusal (or an Esc during the call). Reads at most MAX_REJECTION_CHARS; never throws. */
function isRejection(content) {
  try { return REJECTION.test(firstText(content).slice(0, MAX_REJECTION_CHARS)); } catch { return false; }
}

/** True for a `user` line that records an interrupt: no tool result, first text starts with the interrupt marker. Never throws. */
function isInterrupt(entry) {
  try {
    if (!entry || entry.type !== 'user' || !entry.message) return false;
    const content = entry.message.content;
    if (Array.isArray(content) && content.some((b) => b && b.type === 'tool_result')) return false;
    return firstText(content).startsWith(INTERRUPT);
  } catch { return false; }
}

/** Interrupt counts per prompt id for one read. Ids that do not look like prompt ids are ignored. */
function createInterruptCounter() {
  const counts = new Map();
  return {
    add(promptId) {
      if (typeof promptId !== 'string' || !PROMPT_ID.test(promptId)) return;
      counts.set(promptId, (counts.get(promptId) || 0) + 1);
    },
    /** @returns {Array<{ prompt_id: string, interrupts: number }>} first-seen order, at most MAX_PROMPT_SIGNALS */
    entries() {
      return [...counts].slice(0, MAX_PROMPT_SIGNALS).map(([prompt_id, interrupts]) => ({ prompt_id, interrupts }));
    },
  };
}

module.exports = { isRejection, isInterrupt, createInterruptCounter, MAX_REJECTION_CHARS, MAX_PROMPT_SIGNALS };
