/**
 * event-folders.cjs - whose settings count for an event that waits on this computer. The flusher (send or drop) and the purge
 * of a switched-off folder ask the same question.
 * @module event-folders
 */

'use strict';

const cfg = require('./telemetry-config.cjs');
const spool = require('./telemetry-spool.cjs');

/**
 * For one run: `(event)` answers for the folder its session state names, `(event, folder)` for the one a batch keeps for it. A
 * removed git worktree gives way to its main checkout, which the state names next to that folder; once the state names another
 * folder, nothing is known about the removed one any more.
 * @param {NodeJS.ProcessEnv} env
 * @returns {(event: object, folder?: string|null) => string|null} null when the folder is unknown
 */
function eventFolders(env) {
  const states = new Map();
  const answers = new Map(); // the settings above a removed folder are read once, not per event
  return (event, folder) => {
    const session = typeof event['session.id'] === 'string' ? event['session.id'] : null;
    if (session && !states.has(session)) states.set(session, spool.readState(session, env));
    const state = states.get(session) || {};
    const cwd = folder === undefined ? state.cwd : folder;
    const key = JSON.stringify([session, cwd]);
    if (!answers.has(key)) answers.set(key, cfg.answeringFolder(cwd, cwd === state.cwd ? state : null, env) || null);
    return answers.get(key);
  };
}

module.exports = { eventFolders };
