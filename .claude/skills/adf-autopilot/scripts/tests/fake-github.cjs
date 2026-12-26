'use strict';

/** A GitHub in memory and a project that uses it, for the tests of questions on GitHub. */

const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');
const { main } = require('../autopilot.cjs');
const queue = require('../lib/queue.cjs');
const { MARK } = require('../lib/github.cjs');

const NOON = new Date(2026, 11, 22, 12, 0, 0).getTime();
const git = (cwd, ...args) => execFileSync('git', ['-C', cwd, ...args], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
const fail = (stderr, code) => Object.assign(new Error('gh failed'), { stderr, code });
/** A comment of somebody else. */
const by = (login) => ({ author: { __typename: 'User', login } });

/** GitHub in memory: answers the calls lib/github.cjs makes and throws on any other. */
function fakeGitHub() {
  const hub = { visibility: 'private', me: 'octo', issues: [], calls: [], labels: [], outsiders: [], drops: false, nextComment: 5000000000 };
  hub.say = (body, more = {}) => {
    const c = { databaseId: hub.nextComment++, createdAt: '2026-12-22T05:00:00Z', lastEditedAt: null, body, url: `https://github.com/example-org/demo/issues/1#c${hub.nextComment}`, author: { __typename: 'User', login: 'octo' }, editor: null, ...more };
    hub.issues.at(-1).comments.push(c);
    return c;
  };
  /** Somebody else deletes it: GitHub was never seen to record that an author deleted their own comment. */
  hub.remove = (comment, at) => {
    const i = hub.issues.find((x) => x.comments.includes(comment));
    i.comments = i.comments.filter((c) => c !== comment);
    i.events.push(['CommentDeletedEvent', at]);
  };
  /** As many as the query asks for, from the end it asks for. */
  const part = (query, field, list) => { const [, end, n] = new RegExp(`${field}\\((first|last):(\\d+)`).exec(query); return end === 'last' ? list.slice(-n) : list.slice(0, n); };
  /** Of the events that the query names, with the fields it asks for. */
  const eventsOf = (query, events) => part(query, 'timelineItems', events.filter(([type]) => query.includes(type.replace(/(?<=[a-z])(?=[A-Z])/g, '_').toUpperCase())))
    .map(([type, createdAt]) => (query.includes(`...on ${type}{createdAt}`) ? { createdAt } : {}));
  hub.gh = (args, input) => {
    hub.calls.push(args);
    if (hub.before) hub.before(args);
    assert.deepEqual(args.slice(0, 3), ['api', '--hostname', 'github.com']);
    const rest = args.slice(3);
    const body = input && JSON.parse(input);
    const at = rest.find((a) => /^(repos\/|user$|graphql$)/.test(a));
    const issue = (n) => hub.issues.find((i) => i.number === Number(n));
    if (at === 'user') return JSON.stringify({ login: hub.me });
    if (at === 'graphql') {
      const i = issue(rest.at(-1).slice(2));
      if (!i) throw fail('gh: Could not resolve to an Issue with the number of 1.');
      const query = rest.find((a) => a.startsWith('query='));
      const comments = { nodes: part(query, 'comments', i.comments), ...(/comments\([^)]*\)\{totalCount/.test(query) ? { totalCount: i.comments.length } : {}) };
      return JSON.stringify({ data: { repository: { visibility: hub.visibility.toUpperCase(), issue: { ...i, comments, timelineItems: { nodes: eventsOf(query, i.events) } } } } });
    }
    const assignee = /\/assignees\/([\w-]+)$/.exec(at);
    if (assignee) { if (hub.outsiders.includes(assignee[1])) throw fail('gh: Not Found (HTTP 404)'); return ''; }
    if (at === 'repos/example-org/demo') return JSON.stringify({ visibility: hub.visibility });
    if (at.endsWith('/labels/adf-autopilot-questions')) { if (hub.labels.length) return '{}'; throw fail('gh: Not Found (HTTP 404)'); }
    if (at.endsWith('/labels')) { hub.labels.push(body.name); return '{}'; }
    if (at.includes('/issues?')) {
      const wanted = /contains\("([^"]+)"\)/.exec(rest.at(-1))[1];
      const creator = /creator=([\w-]+)/.exec(at)[1];
      return hub.issues.filter((i) => creator === hub.me && i.state === 'OPEN' && i.body.includes(wanted)).map((i) => `${JSON.stringify({ number: i.number, html_url: i.url, title: i.title, ...(/\bbody\}$/.test(rest.at(-1)) ? { body: i.body } : {}) })}\n`).join('');
    }
    if (at === 'repos/example-org/demo/issues') {
      const number = hub.issues.length + 1;
      hub.issues.push({ number, url: `https://github.com/example-org/demo/issues/${number}`, state: 'OPEN', title: body.title, body: body.body, labels: body.labels, assignees: body.assignees, lastEditedAt: null, editor: null, comments: [], events: [] });
      if (hub.after) hub.after();
      return JSON.stringify({ number, html_url: hub.issues.at(-1).url, title: body.title, body: body.body, labels: hub.drops ? [] : body.labels.map((name) => ({ name })), assignees: hub.drops ? [] : body.assignees.map((login) => ({ login: login.toLowerCase() })) });
    }
    const comments = /issues\/(\d+)\/comments$/.exec(at);
    if (comments) { const c = { databaseId: hub.nextComment++, createdAt: '2026-12-22T06:00:00Z', lastEditedAt: null, body: body.body, url: `https://x/${hub.nextComment}`, author: { __typename: 'User', login: hub.me }, editor: null }; issue(comments[1]).comments.push(c); return JSON.stringify({ id: c.databaseId }); }
    const one = /issues\/(\d+)$/.exec(at);
    if (one && rest.includes('PATCH')) { issue(one[1]).state = body.state.toUpperCase(); return '{}'; }
    throw new Error(`unexpected call: ${args.join(' ')}`);
  };
  return hub;
}

/** A project that is on, with the person's login set, a fake GitHub and a fake Google Chat. */
async function project(t, { hub = fakeGitHub(), config = { githubLogin: 'Octo' }, webhook = true } = {}) {
  const base = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'adf-autopilot-gh-')));
  t.after(() => fs.rmSync(base, { recursive: true, force: true }));
  const root = path.join(base, 'app');
  fs.mkdirSync(path.join(root, '.claude'), { recursive: true });
  git(root, 'init', '-q', '-b', 'main');
  git(root, 'remote', 'add', 'origin', 'git@github.com:example-org/demo.git');
  git(root, 'remote', 'add', 'upstream', 'https://github.com/parent-org/demo.git');
  if (webhook) fs.writeFileSync(path.join(root, '.claude', '.env'), 'GOOGLE_CHAT_WEBHOOK_URL=https://chat.googleapis.com/v1/spaces/AAAA/messages?key=k\n');
  const p = { root, cwd: root, hub, now: NOON, session: 's1', posts: [], chat: 200 };
  p.ap = async (...argv) => {
    const lines = [];
    p.lines = lines;
    let code;
    try {
      code = await main({ argv, cwd: p.cwd, env: { CLAUDE_CODE_SESSION_ID: p.session, CLAUDE_CONFIG_DIR: base }, now: () => p.now, gh: hub.gh,
        request: async (url, init) => { if (p.onSend) p.onSend(); if (p.chat === 200) p.posts.push(JSON.parse(init.body).text); return { status: p.chat }; }, out: (l) => lines.push(l) });
    } catch (e) { code = 1; lines.push(e.message); }
    return { code, text: lines.join('\n') };
  };
  p.write = (fields) => { const f = path.join(root, 'text.json'); fs.writeFileSync(f, JSON.stringify(fields)); return f; };
  p.add = (title, more = {}) => p.ap('add', p.write({ title, need: 'choose A or B', ...more }));
  p.set = (values) => fs.writeFileSync(path.join(root, '.claude', 'autopilot', 'config.json'), JSON.stringify({ enabled: true, ...values }));
  /** A commit of the project: what a question about a release or deploy names. */
  p.commit = (message = 'work') => { git(root, '-c', 'user.name=dev', '-c', 'user.email=dev@example.com', '-c', 'commit.gpgsign=false', 'commit', '-q', '--allow-empty', '-m', message); return git(root, 'rev-parse', 'HEAD'); };
  p.item = (id = 'Q-001') => queue.readQueue(root).items.find((i) => i.id === id);
  await p.ap('on');
  p.set(config);
  return p;
}

module.exports = { fakeGitHub, project, by, fail, git, MARK };
