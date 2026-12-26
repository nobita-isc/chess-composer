#!/usr/bin/env node
'use strict';

/**
 * State, owner queue and Google Chat messages of the hourly check (../SKILL.md). Off until a person switches it on.
 * Exit codes: 0 done, 1 error, 3 another session runs the check (tick), 4 autopilot is off or its settings are unusable.
 */

const fs = require('fs');
const path = require('path');
const store = require('./lib/store.cjs');
const queue = require('./lib/queue.cjs');
const loop = require('./lib/loop.cjs');
const chat = require('./lib/google-chat.cjs');
const github = require('./lib/github.cjs');
const deploy = require('./lib/deploy.cjs');
const { checkText, labelsOf } = require('./lib/message.cjs');
const { contextOf, sessionOf } = require('./lib/context.cjs');
const { ownTip, isUnchanged, repoOf, worktreePath, hasCommit } = require('./lib/branches.cjs');
const { getMode } = require('../../../hooks/lib/adf-mode.cjs');

const HELP = `autopilot.cjs <command>
  on | off | status
  tick                      0 = this session runs the check, 3 = another session does, 4 = off
  job                       record this session's scheduled job (right after CronCreate)
  next                      cron expression of the follow-up check, a few minutes from now
  add <file>                a question: JSON with title, need and optional why, recommend, blocks, link. One that asks for a release or
                            deploy has also commit (the full id) and deploy (where, what runs there now, migrations, how it is undone)
  note <file>               a one-way message: JSON with text and optional link
  daily <file>              the day's summary: JSON with text
  flush                     send what was not sent
  list [--all]
  answers [Q-001]           what the person replied in the GitHub issues of open questions (setting githubLogin); one question in any session
  start Q-001               right before a release or deploy: 0 = its issue approves it: go, once; anything else = do not
  start Q-001 typed         the same after the person typed the approval in this session: checks no approval, only that it starts once
  comment Q-001 <file>      ask back or report in that issue: JSON with text
  done Q-001 [<file>]       the question is settled; JSON with text = the result, posted in its issue. One that was started needs it,
                            and it goes to Google Chat too
  created branch|pr|worktree|issue <id>   record something autopilot made (again after each push of a branch)
  mine branch|pr|worktree|issue <id>      0 = autopilot made it (a branch: and nobody added to it), 1 = leave it alone
Text comes from a file, never from the command line: a shell would run backticks and $(...) inside it.`;

/** The text fields of a message. The session's message file is removed once used; any other file is left. */
function readFields(scratch, cwd, file, allowed) {
  if (!file) throw new Error(`name a JSON file with: ${allowed.join(', ')}`);
  const full = path.resolve(cwd, file);
  const fields = store.readJson(full, null);
  if (!fields) throw new Error(`no file ${file}`);
  for (const [key, value] of Object.entries(fields)) {
    if (!allowed.includes(key)) throw new Error(`unknown field ${key}; known: ${allowed.join(', ')}`);
    if (typeof value !== 'string') throw new Error(`${key} must be text`);
  }
  return { fields, used: () => { if (full === scratch) fs.rmSync(full, { force: true }); } };
}

function adfConfig(root) {
  try { return store.readJson(path.join(root, '.claude', 'config', 'adf-config.json'), {}); } catch { return {}; }
}

const languageOf = (root, config) => config.language || adfConfig(root).locale?.responseLanguage || 'en';

/** @param {{ argv: string[], cwd?: string, env?: object, now?: () => number, request?: Function, gh?: Function, out?: Function }} io */
async function main({ argv, cwd = process.cwd(), env = process.env, now = Date.now, request, gh = github.runGh, out = console.log }) {
  const [cmd, ...args] = argv;
  if (!cmd || cmd === 'help' || cmd === '--help') { out(HELP); return 0; }
  const { root, linked } = store.findProject(cwd);
  const session = sessionOf(env);
  const scratch = store.messageFile(root, session);
  const context = () => contextOf({ root, cwd, env });
  const send = () => { const url = chat.webhookOf(root, env); return url ? (text) => chat.post(url, text, request) : null; };
  /** A wrong address counts as one: the message is kept, and flush says why it does not go out. */
  const hasWebhook = () => { try { return Boolean(chat.webhookOf(root, env)); } catch { return true; } };
  const closeIssue = (item, text) => {
    try { github.close(gh, item, text); } catch (e) { out(`${item.id} GitHub: ${github.reasonOf(e)}. Close ${item.issue.url} by hand`); }
  };
  /** Makes the missing issues. @returns {string[]} the ids it worked on */
  const fileIssues = (config) => {
    const logins = store.loginsOf(config);
    if (!logins.length) return [];
    const language = languageOf(root, config);
    let repo;
    const create = (item) => {
      if (!repo) {
        repo = github.prepare(gh, github.repoOfOrigin(root), logins);
        if (repo.unassignable.length) out(`GitHub cannot assign ${repo.unassignable.join(', ')} in ${repo.repo}: no notice reaches them, and without access to it they cannot answer`);
      }
      try { return github.createIssue(gh, repo, item, { language, logins, deployLogin: config.deployLogin, warn: (text) => out(`${item.id} ${text}`) }); } catch (e) { e.mayExist = e.code === 'ETIMEDOUT'; throw e; }
    };
    const { filed, tried, error } = queue.fileIssues(root, { now, create });
    for (const item of filed) {
      out(`${item.id} GitHub: ${item.issue.url}`);
      if (item.status === 'done') closeIssue(item, labelsOf(language).done);
    }
    if (error) out(`${tried.at(-1)} GitHub: no issue (${github.reasonOf(error)}); the next flush tries again`);
    return tried;
  };
  const flush = async (config) => {
    const filedHere = fileIssues(config);
    let sender;
    try { sender = send(); } catch (e) { throw new Error(`kept, not sent: ${e.message}`); }
    const results = await queue.flush(root, { now, send: sender, config: { ...config, language: languageOf(root, config) }, filedHere });
    for (const r of results) out(`${r.id}${r.reminder ? ' reminder' : ''}: ${r.result}`);
    if (!results.length) out('nothing to send');
  };
  /** Keeps a one-way message. Without a webhook it is kept as done: old ones would go out together later. @returns {Function} sends it */
  const keepMessage = (kind, text, link) => {
    const keep = hasWebhook();
    queue.addMessage(root, kind, text, { now: now(), ctx: context(), link, keep });
    return async (config) => { if (keep) await flush(config); else out('not sent (no webhook): show it in the reply'); };
  };
  const webhookState = () => {
    try { return chat.webhookOf(root, env) ? 'Google Chat: set' : `Google Chat: not set, items show in the session only (${chat.NAME} in .claude/.env)`; } catch (e) { return `Google Chat: ${e.message}`; }
  };
  const githubState = (config) => {
    out(config.githubLogin ? `questions on GitHub: on, comments of ${store.loginsOf(config).join(', ')} answer them` : 'questions on GitHub: off (githubLogin in config.json)');
    if (config.githubLogin) out(`a release or deploy is approved ${config.deployLogin ? `in Claude Code, or by "approve Q-..." of ${config.deployLogin} in its issue${hasWebhook() ? '' : `. That needs ${chat.NAME}`}` : 'in Claude Code only (deployLogin in config.json)'}`);
  };
  const schedule = (config) => {
    out(`cron: ${store.cronOf(root, config.everyMinutes)}`);
    out(`prompt: ${store.PROMPT}`);
    if (store.isCronOff(env)) out('NOTE: scheduled jobs are switched off here (CLAUDE_CODE_DISABLE_CRON), so the check does not run by itself. Use Claude Code in a terminal.');
    else if (!store.isAttended(env)) out('NOTE: this session does not report that a person attends it, so a new one is not reminded to make its job: run /adf-autopilot on in each new session.');
  };

  const termsOf = (config, item) => deploy.termsOf(item, languageOf(root, config));
  const startedOf = (item) => deploy.startedOf(item, { session, now: now() });

  /**
   * Prints what the person replied on GitHub. An answer shown before our last comment there is marked, so that one reply is not handled twice.
   * @param {{ only?: string, isOurs: boolean }} opts one question, for any session; in one that does not run the check nothing counts as shown
   */
  const answers = (config, { only, isOurs }) => {
    const logins = store.loginsOf(config);
    if (!config.githubLogin) { githubState(config); return 0; }
    let failed = false;
    let lines = 0;
    const asked = queue.readQueue(root).items.filter((i) => queue.isOpen(i) && i.issue && (!only || i.id === only));
    if (only && !asked.length) throw new Error(`${only} is no open question with an issue`);
    for (const item of asked) {
      let read;
      try { read = github.readAnswers(gh, item, logins, config.deployLogin); } catch (e) { out(`${item.id}: could not read ${item.issue.url} (${github.reasonOf(e)})`); failed = true; if (e.code === 'ETIMEDOUT') break; continue; }
      for (const e of read.entries) {
        lines += 1;
        if (e.kind === 'ignored') out(`${item.id} ignored: ${e.why}`);
        else out(`${item.id} ${e.kind === 'asked' ? 'ASKED' : `ANSWER of ${e.login}`} ${e.at} ${e.url}${(item.replied || []).includes(e.key) ? ' (replied)' : ''}\n${e.text.replace(/^/gm, '    ')}`);
      }
      const given = read.entries.filter((e) => e.kind === 'answer');
      const missing = read.logins.filter((l) => !given.some((e) => e.login === l));
      if (read.logins.length > 1 && given.length) out(`${item.id} answered: ${read.logins.filter((l) => !missing.includes(l)).join(', ')}; not yet: ${missing.join(', ') || 'nobody'}`);
      const seen = given.map((e) => e.key);
      if (seen.length && isOurs) queue.patchItem(root, item.id, (i) => { i.seen = seen; });
      if (!seen.length && read.state === 'CLOSED') { lines += 1; out(`${item.id}: the issue was closed without an answer; that is no approval`); }
      if (!item.deploy || !(read.entries.length || item.started_at)) continue;
      lines += 1;
      const current = queue.readQueue(root).items.find((i) => i.id === item.id); // GitHub may have taken its time, and it started meanwhile
      out(startedOf(current) || (read.approval.by ? `${item.id} APPROVED by ${read.approval.by.login} ${read.approval.by.at} ${read.approval.by.url}. Run start ${item.id} right before it\n${termsOf(config, item)}` : `${item.id} its release or deploy is not approved: ${read.approval.why}`));
    }
    if (!lines && !failed) out('no answers');
    return failed ? 1 : 0;
  };

  if (cmd === 'on') {
    if (linked) throw new Error(`this is a linked worktree: switch autopilot on in ${root}`);
    const paths = store.files(root);
    const config = store.checkConfig({ ...store.readJson(paths.config, {}), enabled: true });
    fs.mkdirSync(paths.dir, { recursive: true });
    fs.writeFileSync(`${paths.dir}/.gitignore`, '*\n');
    store.prepareMessages(root);
    store.update(root, 'config', {}, (c) => { c.enabled = true; for (const k of ['everyMinutes', 'dailyHour', 'remindHours', 'followUpMinutes', 'githubLogin', 'deployLogin']) if (c[k] === undefined) c[k] = config[k]; });
    if (!store.readJson(paths.loop, {}).daily_day) loop.recordDaily(root, config, now()); // nothing to sum up yet
    out(`autopilot is on in ${root}`);
    schedule(config);
    out(webhookState());
    githubState(config);
    out('permissions: a prompt stops the check until someone answers it. For edits, choose the permission mode "accept edits" or allow Edit(/.adf-autopilot/**)');
    out('limits: what it may do alone is in SKILL.md, as instructions to Claude. Only permission rules, a sandbox and branch protection are hard limits');
    // adf-mode.cjs is part of every install; only the full profile has the switch and the hooks that act on it
    const mode = fs.existsSync(path.join(root, '.claude/skills/adf-mode/SKILL.md')) ? getMode(undefined, { root }).mode : null;
    if (mode) out(`mode: ${mode}${mode === 'strict' ? '. WARNING: in strict mode a permission prompt stops the check until someone answers it' : ''}`);
    return 0;
  }

  const unusable = (e) => { out(e.message); return cmd === 'tick' ? 4 : 1; };
  let config;
  try { config = store.rawConfig(root); } catch (e) { return unusable(e); }

  if (cmd === 'off') {
    store.update(root, 'config', {}, (c) => { c.enabled = false; });
    if (session) loop.forgetSession(root, session);
    out('autopilot is off. Settings and queue are kept, nothing is sent.');
    out(`Delete this session's job (CronList, CronDelete) whose prompt is: ${store.PROMPT}`);
    return 0;
  }
  if (cmd === 'list') {
    const items = queue.readQueue(root).items.filter((i) => args.includes('--all') || i.status === 'open');
    if (!items.length) out('no open items');
    for (const i of items) out(`${i.id} [${i.status}, ${i.sent_at ? 'sent' : 'not sent'}] ${i.title || i.text}${i.issue ? ` ${i.issue.url}` : ''}${i.need ? `\n    ${i.need}` : ''}${i.deploy ? `\n${termsOf(config, i)}` : ''}${i.status === 'open' && i.started_at ? `\n    ${startedOf(i)}` : ''}`);
    return 0;
  }
  if (cmd === 'done') {
    const result = args[1] ? readFields(scratch, cwd, args[1], ['text']) : null;
    const text = result?.fields.text?.trim() || '';
    const told = queue.readQueue(root).items.some((i) => i.id === args[0] && i.started_at) ? `${args[0]}: ${text}` : '';
    if (told && !text) throw new Error(`${args[0]} was started: done needs the file with its result`);
    checkText('text', told || text);
    const item = queue.markDone(root, args[0], now());
    out(`${item.id} done`);
    let sendResult = null; // GitHub tells nobody about comments made with their own sign-in. Kept before GitHub is asked: this run may be cut off there
    if (told && config.enabled === true) { try { sendResult = keepMessage('note', told, item.issue?.url); } catch (e) { out(e.message); } } // it is settled all the same
    loop.recordProgress(root);
    if (item.issue) {
      if (config.enabled === true && config.githubLogin) closeIssue(item, text || labelsOf(languageOf(root, config)).done);
      else out(`${item.id} GitHub: off. Close ${item.issue.url} by hand`);
    } else if (item.filing_at) out(`${item.id} GitHub: an issue may exist; a flush after a few minutes closes it`);
    result?.used();
    if (sendResult) { try { await sendResult(store.checkConfig(config)); } catch (e) { out(e.message); } }
    if (told && config.enabled !== true) out('not sent (autopilot is off): show it in the reply');
    return 0;
  }
  if (cmd === 'mine') {
    const id = args[0] === 'worktree' && args[1] ? worktreePath(cwd, args[1]) || args[1] : args[1];
    const found = loop.findCreated(root, args[0], id, repoOf(cwd));
    const mine = Boolean(found) && (args[0] !== 'branch' || isUnchanged(cwd, id, found.tip)) && (args[0] !== 'worktree' || worktreePath(cwd, id) === id);
    out(mine ? 'made by autopilot' : 'not made by autopilot, or changed since: leave it alone');
    return mine ? 0 : 1;
  }

  try { config = store.checkConfig(config); } catch (e) { return unusable(e); }
  if (cmd === 'status') {
    const state = loop.readLoop(root);
    const items = queue.readQueue(root).items;
    out(`autopilot: ${config.enabled ? 'on' : 'off'} (${root})`);
    out(`every ${config.everyMinutes} minutes, summary ${config.dailyHour === null ? 'off' : `after ${config.dailyHour}:00`}, reminder ${config.remindHours === null ? 'off' : `after ${config.remindHours} h`}, follow-up ${config.followUpMinutes === null ? 'off' : `after ${config.followUpMinutes} minutes`}, language ${languageOf(root, config)}`);
    schedule(config);
    out(webhookState());
    githubState(config);
    out(`last check: ${state.at || 'never'}`);
    out(`open questions: ${items.filter(queue.isOpen).length}, not sent: ${items.filter((i) => i.status === 'open' && !i.sent_at).length}`);
    return 0;
  }
  if (!['tick', 'job', 'next', 'add', 'note', 'daily', 'flush', 'answers', 'start', 'comment', 'created'].includes(cmd)) throw new Error(`unknown command ${cmd}\n${HELP}`);
  if (!config.enabled) { out('autopilot is off'); return 4; }
  let isOurs = true;
  if (cmd !== 'tick') {
    try { isOurs = loop.touch(root, { config, session, now: now() }); } catch (e) { if (!['add', 'note', 'flush'].includes(cmd)) throw e; } // a broken loop.json does not hold back a question
    if (!isOurs && (['flush', 'next'].includes(cmd) || (cmd === 'answers' && !args[0]) || (cmd === 'start' && args[1] !== 'typed'))) { out('another session runs the check'); return 3; }
  }

  if (cmd === 'tick') {
    const t = loop.tick(root, { config, session, now: now() });
    if (t.other) { out('another session runs the check'); return 3; }
    out('this session runs the check');
    store.prepareMessages(root);
    out(`message file: ${scratch}`);
    if (t.renew) { out('RENEW JOB'); schedule(config); }
    if (t.daily) out('DAILY SUMMARY DUE');
  } else if (cmd === 'next') {
    if (config.followUpMinutes === null) { out('no follow-up check (followUpMinutes is null)'); return 0; }
    if (!loop.takeFollowUp(root)) { out('no follow-up check: the last two brought no result'); return 0; }
    out(`cron: ${store.cronOnce(now(), config.followUpMinutes)}`);
    out(`prompt: ${store.PROMPT}`);
  } else if (cmd === 'job') {
    loop.recordJob(root, session, now());
    out('job recorded');
  } else if (cmd === 'add') {
    const { fields, used } = readFields(scratch, cwd, args[0], ['title', 'need', 'commit', 'deploy', 'why', 'recommend', 'blocks', 'link']);
    if (fields.commit && !hasCommit(cwd, fields.commit.trim().toLowerCase())) throw new Error('commit must be the full id of a commit in this repository, as git rev-parse prints it');
    const { item, isNew } = queue.addQuestion(root, fields, { now: now(), ctx: context() });
    used();
    out(`${item.id} ${isNew ? 'added' : 'is already open with this title'}`);
    if (isNew) { try { loop.recordProgress(root); } catch { /* the question matters more */ } await flush(config); }
  } else if (cmd === 'note' || cmd === 'daily') {
    const { fields, used } = readFields(scratch, cwd, args[0], cmd === 'note' ? ['text', 'link'] : ['text']);
    const sendMessage = keepMessage(cmd, fields.text, fields.link);
    used();
    if (cmd === 'daily') loop.recordDaily(root, config, now());
    await sendMessage(config);
  } else if (cmd === 'flush') {
    await flush(config);
  } else if (cmd === 'answers') {
    return answers(config, { only: args[0], isOurs });
  } else if (cmd === 'start') {
    const why = await deploy.start(root, args[0], args[1], { config, language: languageOf(root, config), session, env, now, gh, request, context, out });
    if (why) { out(`${args[0]} NOT started: ${why}`); return 1; }
  } else if (cmd === 'comment') {
    const item = queue.readQueue(root).items.find((i) => queue.isOpen(i) && i.id === args[0]);
    if (!config.githubLogin || !item?.issue) throw new Error('comment needs githubLogin and an open question that has an issue');
    const { fields, used } = readFields(scratch, cwd, args[1], ['text']);
    if (!fields.text?.trim()) throw new Error('comment needs a text');
    checkText('text', fields.text);
    let id;
    try { id = github.comment(gh, item, fields.text.trim()); } catch (e) { throw new Error(`${e.code === 'ETIMEDOUT' ? 'may have been posted, look before you try again' : 'not posted'}: ${github.reasonOf(e)}`); }
    queue.recordComment(root, item.id, id);
    used();
    out(`${item.id} commented`);
  } else {
    let tip = '';
    let id = args[1];
    if (args[0] === 'branch' && args[1]) tip = ownTip(cwd, args[1], { mainBranch: adfConfig(root).git?.mainBranch });
    if (args[0] === 'worktree' && args[1]) {
      id = worktreePath(cwd, args[1]);
      if (!id) throw new Error(`no linked worktree ${args[1]} here`);
    }
    loop.recordCreated(root, args[0], id, { repo: repoOf(cwd), tip, now: now() });
    out(`recorded ${args[0]} ${args[1]}`);
  }
  return 0;
}

if (require.main === module) {
  main({ argv: process.argv.slice(2) }).then((code) => { process.exitCode = code; }, (e) => { console.error(e.message); process.exitCode = 1; });
}

module.exports = { main };
