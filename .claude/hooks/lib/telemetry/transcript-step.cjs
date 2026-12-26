'use strict';

/**
 * transcript-step.cjs - the transcript read of Stop (one step) and SessionEnd (steps to the end), under the per-session lock.
 * Records `turn.stop`, then saves offsets and PR links only when every event was written or held on purpose. The lock and read model is the one
 * of session-start.cjs and session-segment.cjs: only the lock holder changes an existing state.
 * @module transcript-step
 */

const { str } = require('./telemetry-values.cjs');
const { acquireFileLock, releaseFileLock } = require('../adf-config-utils.cjs');
const { readTranscriptDelta } = require('./transcript-delta.cjs');
const { markSent } = require('./transcript-agent-tasks.cjs');
const { linkedWorktree } = require('./telemetry-identity.cjs');
const segment = require('./session-segment.cjs');
const { lockOpts, lockPath, finalReadBytes, readLimitS } = require('./session-lock.cjs');

const MAX_PR_LINKS = 50;
// The server refuses a request over 2 MB, and a refused event is lost whole. 1,000 requests with 1,000 tool calls are about 0.6 MB.
const MAX_EVENT_ROWS = 1000;

/**
 * The `turn.stop` attributes of one step: one entry, or several when the step holds more rows than one event may carry.
 * Rows have ids, so the server counts them once however they are split. Interrupts have none and are added up there: they go
 * with the last event, so a step that stops halfway and is read again does not send them twice.
 */
function turnEvents(delta, final) {
  const parts = Math.max(1, Math.ceil(Math.max(delta.usage.length, delta.tools.length) / MAX_EVENT_ROWS));
  return Array.from({ length: parts }, (_, i) => {
    const slice = (rows) => rows.slice(i * MAX_EVENT_ROWS, (i + 1) * MAX_EVENT_ROWS);
    const attrs = { usage: slice(delta.usage), tools: slice(delta.tools), tokens_status: delta.status, final, prompt_signals: i === parts - 1 ? delta.promptSignals : [] };
    if (i === 0 && delta.skillStarts.length) attrs.skill_starts = delta.skillStarts;
    if (i === 0 && delta.promptContexts.length) attrs.prompt_contexts = delta.promptContexts;
    return attrs;
  });
}

/**
 * Read the transcript delta under the per-session lock, record `turn.stop`, then save offsets and PR links.
 * The event is appended before the offsets are saved: a crash in between repeats ids (deduped by key), never loses them.
 * Only the holder changes an existing state; a missing one is created first, without the lock (git runs there, never under it).
 * @param {{ final: boolean }} mode `final` is the SessionEnd step: shorter lock wait, one byte budget over all files
 * @param {{ unread?: boolean, again?: boolean, at?: number }} [info] filled for the caller: `unread` when bytes of the transcript stayed
 *   unread, `again` when a further step would read on, `at` the time of this step's events. One object serves all steps of a SessionEnd
 * @returns {object} the state after the step
 */
function transcriptStep(p, t, facts, spool, env, { final }, info = {}) {
  info.again = false;
  // nothing is read without the spool root or the lock: SessionEnd reports the transcript as unread
  const skipped = () => { if (str(p.transcript_path)) info.unread = true; };
  if (!spool.ensureRoot({ env })) { skipped(); return facts.ensureState(p.session_id, p.cwd, env); }
  // a missing state is created before the lock (git runs there, never under it); an existing one is read once, under the lock
  if (!facts.hasState(p.session_id, env)) facts.ensureState(p.session_id, p.cwd, env);
  const lock = acquireFileLock(lockPath(p.session_id, spool, env), lockOpts(env, final));
  // Without the lock nothing is read and nothing recorded (an empty 'unavailable' turn would count as missing tokens);
  // the next Stop or SessionEnd picks the lines up
  // (a segment still pending is shown in the returned state for the session summary, not written)
  if (!lock) {
    skipped();
    return segment.withSegment(spool.readState(p.session_id, env) || facts.ensureState(p.session_id, p.cwd, env), segment.readPending(p.session_id, env));
  }
  try {
    const stored = spool.readState(p.session_id, env) || facts.ensureState(p.session_id, p.cwd, env);
    const pending = segment.readPending(p.session_id, env);
    const state = segment.withSegment(stored, pending);
    const before = state.offsets || {}; // kept: the state gets the new offsets below
    const delta = readTranscriptDelta(str(p.transcript_path), state.offsets, {
      skillState: state.skill_state, contextState: state.context_state, requestState: state.request_state, toolState: state.tool_state, projectDir: p.cwd,
      ...(final ? { maxTotalBytes: finalReadBytes(env) } : {}),
    });
    info.unread = delta.more === true;
    const harnessVersion = delta.version || state.harness_version || null;
    const ctx = { sessionId: p.session_id, cwd: p.cwd, state, harnessVersion, env };
    // each event is written, held by a project block (an intended drop, counted) or failed (nothing written)
    let failed = false;
    let held = 0;
    const record = (name, attrs, more = {}) => {
      const outcome = {};
      if (t.record(name, attrs, { ...ctx, ...more, outcome })) return true;
      if (!outcome.held) { failed = true; return false; }
      held += 1;
      return true;
    };
    // the task text a model gave to each subagent: content tier only (the collector routes agent.task there)
    const taskIds = delta.agentTasks.filter((task) => record('agent.task', task)).map((task) => task.agent_tool_use_id);
    const empty = delta.usage.length === 0 && delta.tools.length === 0 && delta.skillStarts.length === 0 && delta.promptContexts.length === 0 && delta.promptSignals.length === 0;
    // A task whose write failed keeps the offsets back, so the next Stop reads the whole delta again: its turn.stop waits for that
    // step (sent now it would be sent twice). SessionEnd makes no further step after a failed write, so it records the turn.stop anyway.
    if ((!final || !empty) && (final || !failed)) {
      const events = turnEvents(delta, final);
      // One time for all events of a step: the server tells by it that they are one turn. A further step of a SessionEnd is later: it can
      // report a request or tool call again with fewer facts, and the server keeps the first report by time.
      info.at = Math.max(Date.now(), (info.at || 0) + 1);
      const at = events.length > 1 || final ? { at: info.at } : {};
      for (const attrs of events) if (!record('turn.stop', attrs, at) && !final) break;
    }
    // one counter file per step, not per event
    spool.addDropped(held, { env });
    if (failed) {
      // nothing advances, so the next Stop reads the same lines again; the tasks already written are remembered so they are not sent twice
      const known = stored.skill_state && Array.isArray(stored.skill_state.sent) ? stored.skill_state.sent : [];
      const sent = known.filter((id) => typeof id === 'string');
      for (const id of taskIds) if (!sent.includes(id)) markSent(sent, id);
      if (taskIds.length) spool.writeState(p.session_id, { ...stored, skill_state: { ...(stored.skill_state || {}), sent } }, { env });
    } else if (delta.offsets) {
      const links = [...new Set([...(state.pr_links || []), ...delta.prLinks])].slice(-MAX_PR_LINKS);
      Object.assign(state, { offsets: delta.offsets, skill_state: delta.skillState, context_state: delta.contextState, request_state: delta.requestState, tool_state: delta.toolState, pr_links: links, harness_version: harnessVersion });
      if (delta.usage.length > 0) state.worked_at = Date.now(); // the model was asked in this segment
      // a state written before 1.58.0 does not say which worktree its folder lies in: found out while that is still there
      if (state.worktree === undefined) Object.assign(state, linkedWorktree(state.cwd));
      // the pending file goes only once the state that holds its segment is saved, and only the segment this step merged
      const saved = spool.writeState(p.session_id, state, { env });
      if (saved && pending) segment.clearPending(p.session_id, env, pending);
      // without a saved state or a moved offset a further step would read, and send, the same lines again
      info.again = saved && info.unread && Object.keys(delta.offsets).some((file) => delta.offsets[file] !== before[file]);
    }
    return state;
  } finally {
    releaseFileLock(lock);
  }
}

/**
 * The read of SessionEnd: no later Stop reads on, so the step is repeated until everything is read or the time is up. Each step sends
 * and saves what it read before the next one starts, so a hook that is stopped halfway loses only the rest.
 * A further step starts only when it ends in time if it takes as long as the last one: on a very slow disk one step can take seconds.
 * @param {object} [info] as for transcriptStep; `unread` tells whether something is left after the last step
 * @returns {object} the state after the last step
 */
function readToEnd(p, t, facts, spool, env, info = {}) {
  let state;
  let began;
  do {
    began = process.uptime();
    state = transcriptStep(p, t, facts, spool, env, { final: true }, info);
  } while (info.again && 2 * process.uptime() - began < readLimitS(env));
  return state;
}

module.exports = { transcriptStep, readToEnd };
