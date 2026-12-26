#!/usr/bin/env node
'use strict';

/**
 * SessionStart hook of /adf-autopilot: prints the line that tells a new session to make its scheduled job, because jobs live in
 * one Claude Code session. Always exits 0.
 *
 * No line when autopilot is off here, a setting is wrong (`/adf-autopilot status` names it), or nobody
 * attends the session. Anything but a clear yes counts as unattended, so a headless run never starts working on its own.
 */

const path = require('path');

const { getProjectRoot } = require('../../../hooks/lib/adf-config-utils.cjs');
const store = require('./lib/store.cjs');

const SCRIPTS = path.join('.claude', 'skills', 'adf-autopilot', 'scripts');

/** @param {string} root the project whose `.claude/autopilot/` is read; a linked worktree has none, so it gets no line */
function autopilotLine(root, env = process.env) {
  try {
    if (!store.isAttended(env)) return '';
    const config = store.checkConfig(store.rawConfig(root));
    if (!config.enabled) return '';
    if (store.isCronOff(env)) return 'Autopilot is on, but scheduled jobs are switched off here (CLAUDE_CODE_DISABLE_CRON): its check does not run in this session.';
    return `Autopilot is on in this checkout. With the first message, before other work, make sure this session has its job: call CronList; `
      + `when no recurring job has the prompt "${store.PROMPT}" and the cron "${store.cronOf(root, config.everyMinutes)}", CronDelete a recurring one with that prompt and another cron, `
      + `CronCreate (recurring) with exactly these two values, then run: node "${path.join(root, SCRIPTS, 'autopilot.cjs')}" job. Subagents ignore this line.`;
  } catch { return ''; }
}

if (require.main === module) {
  const line = autopilotLine(getProjectRoot());
  if (line) console.log(line);
}

module.exports = { autopilotLine };
