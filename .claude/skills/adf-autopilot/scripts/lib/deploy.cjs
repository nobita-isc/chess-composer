'use strict';

/** Starts a release or deploy that the person approved, once, and says whose turn it is when one has no result yet. */

const chat = require('./google-chat.cjs');
const github = require('./github.cjs');
const queue = require('./queue.cjs');
const { render, labelsOf } = require('./message.cjs');

const GO_ON_MS = 2 * 3600 * 1000;
const LATER = 'Nothing began: try again at the next check';
const ANEW = 'Settle it with done and ask again';

/** What goes out, where and how, as the question asked for it. */
function termsOf(item, language) {
  const t = labelsOf(language);
  return `    ${t.commit}: ${item.commit}\n    ${t.deploy}: ${item.deploy.replace(/\n/g, '\n    ')}`;
}

/**
 * What holds for one that was started and has no result. When start never said go, nothing began. Else its own session goes on with it for two
 * hours. After that nobody deploys or undoes anything more: newer data or a newer version may be there by then.
 * @returns {string} '' when it was not started
 */
function startedOf(item, { session, now }) {
  if (!item.started_at) return '';
  if (!item.go_at) return queue.isStarting(item, now) ? `${item.id} is starting right now: look again in a minute` : `${item.id} did not start: at ${item.started_at} start was cut off before it said go, so nothing began. Deploy nothing. ${ANEW}`;
  const from = Date.parse(item.started_at);
  const until = from + GO_ON_MS;
  const started = `${item.id} started ${item.started_at}`;
  if (now >= until || now < from) return `${started} and has no result: the first work of the check, but only look. Deploy and undo nothing. Settle it with done and what you found, and ask again when something is wrong or missing`;
  if (item.started_by !== session) return `${started} in another session: leave it alone until ${new Date(until).toISOString()}`;
  return `${started} in this session: look what runs there, then go on where you stopped, until ${new Date(until).toISOString()}. It never starts again`;
}

/** Says in the issue that it starts, for those who read there and for a copy of this queue. The go does not depend on it. */
function noteInIssue(root, item, text, { config, gh, out }) {
  if (!item.issue || !config.githubLogin) return;
  try { queue.recordComment(root, item.id, github.commentStart(gh, item, text)); } catch (e) { out(`not noted in ${item.issue.url}: ${github.reasonOf(e)}`); }
}

/**
 * Uses up the one attempt of a release or deploy.
 * @param {'typed'|undefined} how 'typed': the person approved it in this session, which only the session can know; else its issue has to
 * @param {{ config: object, language: string, session: string, env: object, now: () => number, gh: Function, request: Function, context: () => object, out: Function }} io
 * @returns {Promise<string>} '' = go, else why not
 */
async function start(root, id, how, { config, language, session, env, now, gh, request, context, out }) {
  if (how && how !== 'typed') throw new Error('start takes Q-... and, when the person typed the approval in this session, the word typed');
  const item = queue.startable(queue.readQueue(root).items.find((i) => i.id === id), id);
  const at = now(); // before the issue is read: the go has to follow within a minute
  let url = '';
  try { url = chat.webhookOf(root, env); } catch (e) { if (!how) throw e; }
  let approval;
  if (!how) {
    if (!config.deployLogin) throw new Error('deployLogin names nobody: a release or deploy is approved in Claude Code only');
    if (!item.issue) throw new Error(`${id} has no issue yet, so nobody could approve it there: flush makes it`);
    if (!url) throw new Error(`start needs ${chat.NAME}: nobody would be told. Ask for the approval in Claude Code`);
    try { approval = github.readApproval(gh, item, config.deployLogin); } catch (e) { return `${github.reasonOf(e)}. ${e.isLasting ? ANEW : LATER}`; }
    if (approval.why) return approval.why;
  }
  queue.claimStart(root, id, { now: at, session });
  const says = labelsOf(language).starts(id, approval?.by.login);
  if (url) { // the person hears of it before anything can begin
    const message = { kind: 'start', text: `${says}:`, commit: item.commit, deploy: item.deploy, link: approval?.by.url, ctx: context(), created_at: at };
    const result = await chat.post(url, render(message, { open: queue.readQueue(root).items.filter(queue.isAsking), language }), request);
    if (result !== 'sent' && !how) {
      queue.releaseStart(root, id);
      return `the message to Google Chat ${result}. ${LATER}`;
    }
    if (result !== 'sent') out(`the message to Google Chat ${result}`);
  }
  noteInIssue(root, item, `${says}.`, { config, gh, out });
  // Last, so that nothing slow is left before the exit code: a stop in another session, or a computer that slept, still counts
  if (!queue.sayGo(root, id, now())) return `it took longer than a minute, or the question was settled meanwhile. Nothing began, whatever Google Chat and the issue say. ${ANEW}`;
  if (how) out(`typed is no approval: go on only when the person typed it in this session, for ${id}`);
  out(`${id} started. Do exactly this, nothing else:\n${termsOf(item, language)}`); // what was approved, whatever the queue says by now
  return '';
}

module.exports = { termsOf, startedOf, start };
