#!/usr/bin/env node
/**
 * telemetry-emit.cjs - one hook for SessionStart, UserPromptSubmit, SubagentStop, Stop and SessionEnd: writes
 * usage events to the local spool (lib/telemetry) and starts the detached flusher at Stop and SessionEnd.
 * Registered async for every event but SessionEnd, so it never blocks a turn; SessionEnd is synchronous (Claude Code
 * does not promise to wait for an async hook at exit) with a 10 s timeout, and its work is bounded to fit under it.
 * Never fails a turn: any error is logged and ignored.
 * Off with `telemetry.enabled: false` or `hooks.telemetry-emit: false` in adf-config.json, or ADF_TELEMETRY=0.
 * What is collected: .claude/hooks/docs/telemetry.md
 */

'use strict';

const fs = require('node:fs');
const path = require('node:path');

const SLASH = /^\s*(\/[A-Za-z][\w:.-]*)(?=\s|$)/;
const { PROMPT_ID, str } = require('./lib/telemetry/telemetry-values.cjs');

// The session lock, the SessionStart state rules and the transcript step live in lib/telemetry (session-lock, session-start,
// transcript-step); they load only for the events that need them.
const onSessionStart = (...args) => require('./lib/telemetry/session-start.cjs').onSessionStart(...args);
const lastReport = () => require('./lib/telemetry/session-last-report.cjs');
const reader = () => require('./lib/telemetry/transcript-step.cjs');

function onPrompt(p, t, facts, spool, env) {
  const state = spool.readState(p.session_id, env) || facts.ensureState(p.session_id, p.cwd, env);
  const text = typeof p.prompt === 'string' ? p.prompt : '';
  // Claude Code runs this hook for its own reports too; a boolean only, judged on the raw text before it is withheld or cut
  const attrs = { text, harness_written: require('./lib/telemetry/transcript-prompt-line.cjs').isHarnessWritten(text) };
  // SessionStart input carries no permission mode; the prompt input does
  if (str(p.permission_mode)) attrs.permission_mode = p.permission_mode;
  const slash = SLASH.exec(text);
  if (slash) attrs.slash_command = slash[1];
  // the same id the transcript gives its user lines as `promptId`: it joins a skill start to the prompt behind it
  if (typeof p.prompt_id === 'string' && PROMPT_ID.test(p.prompt_id)) attrs.prompt_id = p.prompt_id;
  t.record('prompt.submit', attrs, { sessionId: p.session_id, cwd: p.cwd, state, env });
}

function onSubagentStop(p, t, facts, spool, env) {
  const state = facts.ensureState(p.session_id, p.cwd, env);
  // An empty agent_type is the compaction request
  t.record('subagent.stop', { agent_type: str(p.agent_type) || 'compact' }, { sessionId: p.session_id, cwd: p.cwd, state, env });
}

function onStop(p, t, facts, spool, env) {
  const state = reader().transcriptStep(p, t, facts, spool, env, { final: false });
  // a session that runs for days sends what it did on an earlier day; what it has done so far stays on this computer, where a later
  // session finds it when this one is killed
  const looked = lastReport().look(p.session_id, state, p.cwd, env);
  lastReport().sendDue(p.session_id, state, env, { since: looked.since });
  lastReport().save(state, p.cwd, env, looked);
  t.spawnFlush({ cwd: p.cwd, env });
}

function onSessionEnd(p, t, facts, spool, env) {
  const info = {};
  const state = reader().readToEnd(p, t, facts, spool, env, info);
  const looked = lastReport().look(p.session_id, state, p.cwd, env, { final: true, unread: Boolean(info.unread) });
  lastReport().sendDue(p.session_id, state, env, { since: looked.since, final: true });
  // not called when the end has to wait for a later session: then nothing is taken from the counter either
  lastReport().end(state, p.cwd, env, looked, (figures) => {
    const dropped = spool.takeDropped(env);
    const attrs = { ...figures, events_dropped: dropped };
    if (str(p.reason)) attrs.reason = p.reason;
    // the read is bounded in time: say so when part of the transcript (and its agent files) stayed unread
    if (info.unread) attrs.transcript_unread = true;
    // the count was taken from the counter: when the event is not written it goes back, so the next report still has it;
    // an event held by a project block is a drop too, counted once with it
    const outcome = {};
    let written = false;
    try { written = t.record('session.end', attrs, { sessionId: p.session_id, cwd: p.cwd, state, env, outcome }); } finally { if (!written) spool.addDropped(dropped + (outcome.held ? 1 : 0), { env }); }
    return Boolean(written || outcome.held);
  });
  t.spawnFlush({ cwd: p.cwd, env });
}

const HANDLERS = {
  SessionStart: onSessionStart,
  UserPromptSubmit: onPrompt,
  SubagentStop: onSubagentStop,
  Stop: onStop,
  SessionEnd: onSessionEnd,
};

/**
 * The emitter for one hook run whose caller has checked that telemetry is on: events go through write() (no second
 * config check) and the project id is worked out once (git-root walk and remote parse) for every event of the run,
 * while the session lock may be held.
 */
function enabledEmitter(t) {
  let project = null;
  return {
    record(name, attrs, ctx) {
      if (!project) project = require('./lib/telemetry/telemetry-identity.cjs').projectId(ctx.cwd || process.cwd(), ctx.state);
      return t.write(name, attrs, { ...ctx, project });
    },
    // the run's own verdict is passed on: the flusher start does not read the config again
    spawnFlush: (ctx) => t.spawnFlush({ ...ctx, enabled: true }),
  };
}

/**
 * The folder this run works in. When its own is gone (a removed git worktree), the one the session state names, or that one's
 * main checkout; when neither is left, or a folder above the removed one switches telemetry off, it stays the removed folder, for
 * which nothing is recorded.
 */
function workingFolder(cwd, sessionId, env) {
  const cfg = require('./lib/telemetry/telemetry-config.cjs');
  if (!cfg.isRemoved(cwd) || !sessionId) return cwd;
  const state = require('./lib/telemetry/telemetry-spool.cjs').readState(sessionId, env) || {};
  return cfg.standIn(cwd, cfg.answeringFolder(state.cwd, state, env), env);
}

/** A worktree can be removed while a hook starts in it: whatever then asks for the folder of this process would throw. */
function leaveRemovedFolder(folder) {
  try { process.cwd(); } catch { try { process.chdir(folder); } catch { /* that one is gone too: nothing is recorded */ } }
}

function main() {
  const stdin = fs.readFileSync(0, 'utf8').trim();
  if (!stdin) return;
  const payload = JSON.parse(stdin);
  if (!payload || typeof payload !== 'object') return;
  const env = process.env;
  const p = { ...payload, cwd: workingFolder(str(payload.cwd) || process.cwd(), str(payload.session_id), env) };
  leaveRemovedFolder(p.cwd);
  const t = require('./lib/telemetry/index.cjs');
  // the config verdict is worked out once per run and shared with the sweep and the flusher start
  const enabled = require('./lib/telemetry/telemetry-config.cjs').isEnabled(p.cwd, env);
  t.sweep({ cwd: p.cwd, sessionId: str(p.session_id) || undefined, env, enabled });
  const handler = HANDLERS[p.hook_event_name];
  if (!handler || !str(p.session_id) || !enabled) return;
  handler(p, enabledEmitter(t), require('./lib/telemetry/session-facts.cjs'), require('./lib/telemetry/telemetry-spool.cjs'), env);
}

if (require.main === module) {
  try {
    main();
  } catch (error) {
    try { require('./lib/hook-logger.cjs').logHookCrash('telemetry-emit', error, { event: 'telemetry' }); } catch { /* logging is best-effort */ }
  }
  process.exit(0);
}

module.exports = { HANDLERS, SLASH, enabledEmitter };
