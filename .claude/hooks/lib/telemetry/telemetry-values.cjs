'use strict';

/**
 * telemetry-values.cjs - the small value rules every telemetry module shares: what a prompt id looks like, for how many
 * threads the current prompt is remembered, and what counts as a present string.
 * @module telemetry-values
 */

/** Ids the harness gives prompts: 1-64 word characters or dashes. Anything else is dropped, never sent. */
const PROMPT_ID = /^[\w-]{1,64}$/;

/**
 * Threads whose current prompt stays in the session state. A workflow run has at most 1,000 agents, and one that is dropped while
 * it still runs would take the prompt of its next tool result, which is the prompt of the moment and not the one that started it.
 */
const MAX_PROMPT_THREADS = 1024;

/** The value when it is a non-empty string, else null. */
const str = (value) => (typeof value === 'string' && value ? value : null);

module.exports = { MAX_PROMPT_THREADS, PROMPT_ID, str };
