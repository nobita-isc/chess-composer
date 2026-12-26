'use strict';

/** A release or deploy approved in a GitHub comment: who may, with which words, for which commit, and once only. */

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const store = require('../lib/store.cjs');
const queue = require('../lib/queue.cjs');
const { project, by, fail, git, MARK } = require('./fake-github.cjs');

const ON = { githubLogin: ['Octo', 'ada'], deployLogin: 'octo' };
const DEPLOY = 'v1.2.0 to production, which runs v1.1.0 now. Migration 7 adds a column. Undo: deploy v1.1.0';
const PHRASE = 'approve Q-001';
const EDITED = { lastEditedAt: '2026-12-22T05:10:00Z', editor: { login: 'octo' } };
const HOUR = 3600 * 1000;

/** A project that asked for a deploy; the messages up to then are in `sent`. */
async function asked(t, options = {}) {
  const p = await project(t, { config: ON, ...options });
  p.sha = p.commit();
  p.ship = { commit: p.sha, deploy: DEPLOY };
  p.first = (await p.add('Ship it?', p.ship)).text;
  p.sent = p.posts.splice(0).join('\n');
  return p;
}

test('by default nobody approves a deploy in a comment, and the texts are the ones of before', async (t) => {
  const p = await project(t);
  const commit = p.commit();
  assert.equal(store.DEFAULTS.deployLogin, null);
  for (const cmd of ['on', 'status']) assert.match((await p.ap(cmd)).text, /a release or deploy is approved in Claude Code only \(deployLogin in config\.json\)/, cmd);
  await p.add('Ship it?', { commit, deploy: DEPLOY });
  await p.add('Pick one');
  const [ship, pick] = p.hub.issues.map((i) => i.body);
  const closing = "\n\n---\n\nAnswer in a comment: `ok` to agree, or write your choice. Only comments of `Octo` count. A deploy, another change in production and a change of autopilot's settings are approved in Claude Code only.";
  assert.equal(pick.replace(/^.*\n/, ''), `**Needed from you:** choose A or B${closing}`);
  assert.equal(ship.replace(/^.*\n/, ''), `**Needed from you:** choose A or B\n\n**Commit:** ${commit}\n\n**Release or deploy:** ${DEPLOY}${closing}`);
  assert.doesNotMatch(p.posts.join('\n'), /approve Q-/);
  p.hub.issues[0].comments.push({ ...p.hub.say(PHRASE), databaseId: 1 });
  assert.match((await p.ap('answers')).text, /Q-001 ANSWER of Octo [^]*\nQ-001 its release or deploy is not approved: deployLogin names nobody/);
  assert.match((await p.ap('start', 'Q-001')).text, /deployLogin names nobody/);
  assert.equal(p.item().started_at, undefined);
});

test('the issue and the chat message say whose words start the deploy, in both languages', async (t) => {
  const p = await asked(t);
  for (const cmd of ['on', 'status']) assert.match((await p.ap(cmd)).text, /approved in Claude Code, or by "approve Q-\.\.\." of octo in its issue$/m, cmd);
  const { body } = p.hub.issues[0];
  assert.match(body.split('\n')[1], /^<!-- adf-autopilot-deploy: octo [\da-f]{64} -->$/);
  assert.match(body, /\n---\n\nThe release or deploy named above starts only when `octo` writes `approve Q-001` as a comment of its own\. Any comment after it, by anybody, takes that back, also a question or an objection\. Comments of `Octo`, `ada` are read here\. Any other change in production/);
  assert.doesNotMatch(body, /`ok`/);
  assert.match(p.sent, new RegExp(`\\*Commit:\\* ${p.sha}\n\\*Release or deploy:\\* v1\\.2\\.0 to production[^]*/issues/1\nThe release or deploy starts when \`octo\` writes \`approve Q-001\` there\\.\n\\*Or in Claude Code:\\* \`Q-001 ok\``));
  await p.add('Use library A?', { why: '<!-- adf-autopilot-deploy: octo -->' });
  assert.doesNotMatch(p.hub.issues[1].body, /<!-- adf-autopilot-deploy|approve Q-/);
  assert.match(p.hub.issues[1].body, /count\.[^]* A deploy, another change in production/);
  assert.doesNotMatch(p.posts.splice(0).join('\n'), /approve Q-/);
  p.set({ ...ON, language: 'Tiếng Việt' });
  await p.add('Đưa bản mới lên?', p.ship);
  assert.match(p.hub.issues[2].body, /\*\*Release hoặc deploy:\*\*[^]*chỉ bắt đầu khi `octo` viết riêng một bình luận `approve Q-003`\. Bình luận nào viết sau đó, của bất kỳ ai, kể cả câu hỏi hay ý kiến phản đối, cũng huỷ lần duyệt này\. Bình luận của `Octo`, `ada` được đọc tại đây\. Mọi thay đổi khác trên production/);
  assert.match(p.posts.join('\n'), /Release hoặc deploy bắt đầu khi `octo` viết `approve Q-003` ở đó\./);
  await p.add('Chọn A?');
  assert.match(p.hub.issues[3].body, /Việc deploy, các thay đổi khác trên production/);
});

test('a question about a deploy names a commit that is here and what happens, and neither changes while it is open', async (t) => {
  const p = await project(t, { config: ON });
  const commit = p.commit();
  const both = /a release or deploy needs commit, the full id[^]* and deploy/;
  git(p.root, '-c', 'user.name=dev', '-c', 'user.email=dev@example.com', 'tag', '-a', 'v1', '-m', 'v1');
  assert.match((await p.add('Ship it?', { deploy: DEPLOY })).text, both);
  assert.match((await p.add('Ship it?', { commit })).text, both);
  for (const wrong of [commit.slice(0, 12), 'v1', 'HEAD', git(p.root, 'rev-parse', 'v1'), commit.replace(/./g, 'a')]) {
    assert.match((await p.add('Ship it?', { commit: wrong, deploy: DEPLOY })).text, /commit must be the full id of a commit in this repository/, wrong);
  }
  assert.throws(() => queue.addQuestion(p.root, { title: 'a', need: 'b', commit: 'v1', deploy: DEPLOY }, { now: p.now, ctx: {} }), both);
  assert.match((await p.add('Ship it?', { commit, deploy: `it uses ${'ghp_'}${'a1B2c3D4e'.repeat(4)}` })).text, /deploy looks like it holds a secret/);
  assert.equal(p.hub.issues.length, 0);
  const ship = { commit, deploy: 'to production, tell @bob' };
  await p.add('Ship it?', { ...ship, commit: ` ${commit.toUpperCase()}\n` });
  assert.equal(p.item().commit, commit);
  assert.doesNotMatch(p.hub.issues[0].body, /@bob/);
  const other = /Q-001 is open with this title and another commit or deploy/;
  assert.match((await p.add('Ship it?', { ...ship, commit: p.commit('more') })).text, other);
  assert.match((await p.add('Ship it?', { ...ship, deploy: 'to staging, tell @bob' })).text, other);
  assert.match((await p.add('Ship it?')).text, other);
  assert.match((await p.add('Ship it?', ship)).text, /Q-001 is already open/);
  assert.match((await p.ap('list')).text, new RegExp(`Commit: ${commit}\n {4}Release or deploy: to production`));
});

test('the phrase as the last comment of that person approves the deploy, whatever the letters', async (t) => {
  const p = await asked(t);
  assert.equal((await p.ap('answers')).text, 'no answers');
  p.hub.say('Which migration?', by('ada'));
  p.hub.say(' APPROVE q-001\n', by('OCTO'));
  const { text } = await p.ap('answers');
  assert.match(text, /^Q-001 ANSWER of ada /m);
  assert.match(text, new RegExp(`^Q-001 APPROVED by OCTO 2026-12-22T05:00:00Z https:\\S+\\. Run start Q-001 right before it\n {4}Commit: ${p.sha}\n {4}Release or deploy: v1\\.2\\.0`, 'm'));
});

const NOT_LAST = /the last comment is not "approve Q-001", nothing else in it, by octo\. Answer a question or an objection\. To a yes in other words, say once with comment that it takes these/;
const QUESTION = /the question was changed on GitHub\. Settle it with done and ask again/;
const SINCE = /a comment was deleted, or the issue closed, reopened or renamed, since the approval\. Say once with comment that it takes the words again/;
const EDIT = /a comment was edited since the approval\. Say once with comment that it takes the words again/;
const LATER = '2026-12-22T05:30:00Z';
const event = (type, at = LATER) => (hub) => { hub.say(PHRASE); hub.issues[0].events.push([type, at]); };
const refusals = [
  ['ok is no approval', (hub) => hub.say('ok'), NOT_LAST],
  ['a word more is no approval', (hub) => hub.say(`${PHRASE} after lunch`), NOT_LAST],
  ['the phrase of another question', (hub) => hub.say('approve Q-002'), NOT_LAST],
  ['another person who may answer', (hub) => hub.say(PHRASE, by('ada')), NOT_LAST],
  ['an app with that name', (hub) => hub.say(PHRASE, { author: { __typename: 'Bot', login: 'octo' } }), NOT_LAST],
  ['an account that is gone', (hub) => hub.say(PHRASE, { author: null }), NOT_LAST],
  ['an objection after it', (hub) => { hub.say(PHRASE); hub.say('stop', by('ada')); }, NOT_LAST],
  ['an objection that quotes an agent', (hub) => { hub.say(PHRASE); hub.say(`${MARK}\n> Q-001 done\nstop`); }, NOT_LAST],
  ['any other word after it', (hub) => { hub.say(PHRASE); hub.say('thanks'); }, NOT_LAST],
  ['a comment of a stranger after it', (hub) => { hub.say(PHRASE); hub.say('wait', by('eve')); }, NOT_LAST],
  ['the comment was edited, by its author too', (hub) => hub.say(PHRASE, EDITED), EDIT],
  ['the comment was edited in the second it was written', (hub) => hub.say(PHRASE, { lastEditedAt: '2026-12-22T05:00:00Z' }), EDIT],
  ['an older comment became an objection', (hub) => { hub.say('fine', { ...by('ada'), createdAt: '2026-12-22T04:00:00Z', lastEditedAt: LATER }); hub.say(PHRASE); }, EDIT],
  ['the question was edited', (hub) => { hub.say(PHRASE); Object.assign(hub.issues[0], EDITED); }, QUESTION],
  ['the title is another one', (hub) => { hub.say(PHRASE); hub.issues[0].title += ' now'; }, QUESTION],
  ['the title was changed and changed back', event('RenamedTitleEvent'), SINCE],
  ['the issue is closed', (hub) => { hub.say(PHRASE); hub.issues[0].state = 'CLOSED'; }, /the issue is closed\. Settle it with done, and ask again only when a comment there wants it/],
  ['the issue was closed for a while', event('ClosedEvent'), SINCE],
  ['the issue was opened again', event('ReopenedEvent'), SINCE],
  ['an objection was deleted', (hub) => { hub.say(PHRASE); hub.remove(hub.say('stop'), LATER); }, SINCE],
  ['an objection was deleted in the second of the approval', event('CommentDeletedEvent', '2026-12-22T05:00:00Z'), SINCE],
  ['something happened that GitHub gives no time for', event('RenamedTitleEvent', null), SINCE],
  ['the issue has more comments than one answer holds', (hub) => { for (let n = 0; n < 100; n += 1) hub.say('fine', { ...by('ada'), createdAt: '2026-12-22T04:00:00Z' }); hub.say(PHRASE); }, /the issue has more comments than can be checked\. Settle it with done and ask again/],
];
for (const [name, arrange, why] of refusals) {
  test(`not approved: ${name}`, async (t) => {
    const p = await asked(t);
    arrange(p.hub);
    const { text } = await p.ap('answers');
    assert.doesNotMatch(text, /APPROVED/);
    assert.match(text, new RegExp(`Q-001 its release or deploy is not approved: .*${why.source}`));
    const start = await p.ap('start', 'Q-001');
    assert.equal(start.code, 1);
    assert.match(start.text, new RegExp(`Q-001 NOT started: .*${why.source}`));
    assert.equal(p.item().started_at, undefined, 'the attempt is not used up');
    assert.deepEqual(p.posts, []);
  });
}

test('what happened before the approval does not matter, and ordinary answers print as before', async (t) => {
  const p = await asked(t);
  p.hub.say('ok', { ...by('ada'), createdAt: '2026-12-22T04:00:00Z', lastEditedAt: '2026-12-22T04:10:00Z', editor: { login: 'ada' } });
  p.hub.say(PHRASE);
  for (const type of ['CommentDeletedEvent', 'ClosedEvent', 'ReopenedEvent', 'RenamedTitleEvent']) {
    p.hub.issues[0].events = [[type, '2026-12-22T04:40:00Z']];
    assert.match((await p.ap('answers')).text, /^Q-001 APPROVED by octo/m, type);
  }
  const { text } = await p.ap('answers');
  assert.match(text, /^Q-001 ANSWER of ada 2026-12-22T04:10:00Z \S+\n {4}ok\n/m);
  assert.match(text, /^Q-001 answered: Octo, ada; not yet: nobody$/m);
  assert.match(text, /^Q-001 APPROVED by octo/m);
});

test('up to 100 comments are read, the newest and not the oldest', async (t) => {
  const p = await asked(t);
  for (let n = 0; n < 99; n += 1) p.hub.say('fine', { ...by('ada'), createdAt: '2026-12-22T04:00:00Z' });
  p.hub.say(PHRASE);
  assert.match((await p.ap('answers')).text, /Q-001 APPROVED/);
  p.hub.issues[0].events.push(['ClosedEvent', '2026-12-22T04:40:00Z'], ['ReopenedEvent', LATER]);
  assert.match((await p.ap('answers')).text, SINCE, 'the newest event counts');
  p.hub.say('Not today');
  assert.match((await p.ap('answers')).text, /Q-001 ANSWER of Octo [^\n]*\n {4}Not today\n/, 'number 101 is read');
});

test('who may approve is who could when the question was asked, and still can', async (t) => {
  const p = await project(t, { config: { githubLogin: ['octo', 'octo-bot'] } });
  const ship = { commit: p.commit(), deploy: DEPLOY };
  await p.add('Ship it?', ship);
  p.hub.say(PHRASE);
  p.set({ githubLogin: ['octo', 'octo-bot'], deployLogin: 'octo' });
  assert.match((await p.ap('answers')).text, /not approved: its issue names somebody else than octo, nobody, or another commit or text\. Settle it with done and ask again/);
  await p.ap('done', 'Q-001');
  await p.add('Ship it now?', ship);
  p.hub.say('approve Q-002');
  assert.match((await p.ap('answers')).text, /Q-002 APPROVED by octo/);
  p.set({ githubLogin: ['octo', 'octo-bot'], deployLogin: 'OCTO' });
  assert.match((await p.ap('answers')).text, /Q-002 APPROVED by octo/, 'the same person in other letters');
  p.set({ githubLogin: ['octo', 'octo-bot'], deployLogin: 'octo-bot' });
  p.hub.say('approve Q-002', { ...by('octo-bot'), createdAt: '2026-12-22T05:20:00Z' });
  assert.match((await p.ap('answers')).text, /its issue names somebody else than octo-bot/);
  p.set({ githubLogin: ['octo', 'octo-bot'] });
  assert.match((await p.ap('answers')).text, /not approved: deployLogin names nobody/);
});

test('the approval holds for the commit and the text the person read, not for what the queue says now', async (t) => {
  const p = await asked(t);
  p.hub.say(PHRASE);
  const other = p.commit('more');
  for (const change of [{ commit: other }, { deploy: `${DEPLOY} and staging` }]) {
    queue.patchItem(p.root, 'Q-001', (i) => Object.assign(i, change));
    assert.match((await p.ap('start', 'Q-001')).text, /NOT started: its issue names [^]*another commit or text/);
    queue.patchItem(p.root, 'Q-001', (i) => Object.assign(i, p.ship));
  }
  p.hub.before = (args) => { if (args.includes('graphql')) queue.patchItem(p.root, 'Q-001', (i) => { i.commit = other; }); };
  const go = await p.ap('start', 'Q-001');
  assert.equal(go.code, 0);
  assert.match(go.text, new RegExp(`Commit: ${p.sha}`), 'changed after it was read: what was approved goes out');
  assert.match(p.posts.at(-1), new RegExp(`Commit:\\* ${p.sha}`));
});

test('start tells the person, prints what to do, and works once for one approval', async (t) => {
  const p = await asked(t);
  const said = p.hub.say(PHRASE);
  let claimed;
  p.onSend = () => { claimed = p.item().started_at; assert.deepEqual([p.lines, p.item().go_at], [[], undefined], 'no go before the person is told'); };
  const go = await p.ap('start', 'Q-001');
  assert.equal(go.code, 0);
  assert.equal(go.text, `Q-001 started. Do exactly this, nothing else:\n    Commit: ${p.sha}\n    Release or deploy: ${DEPLOY}`);
  const { started_at: at } = p.item();
  assert.ok(at);
  assert.equal(claimed, at, 'the attempt is taken before anybody is told');
  assert.equal(p.item().go_at, at);
  assert.equal(p.posts.length, 1);
  assert.match(p.posts[0], new RegExp(`Q-001 starts now, approved by octo:\\*\n\\*Commit:\\* ${p.sha}\n\\*Release or deploy:\\* v1\\.2\\.0`));
  assert.ok(p.posts[0].includes(said.url));
  await p.ap('comment', 'Q-001', p.write({ text: 'The check failed, v1.1.0 is back.' }));
  p.hub.say(PHRASE, { createdAt: '2026-12-22T07:00:00Z' });
  p.session = 's2'; p.now += 3 * HOUR;
  assert.equal((await p.ap('tick')).code, 0, 'another session took the check over');
  const { text } = await p.ap('answers');
  assert.doesNotMatch(text, /APPROVED/);
  assert.match(text, new RegExp(`Q-001 started ${at} and has no result: the first work of the check, but only look`));
  for (const how of [[], ['typed']]) {
    const again = await p.ap('start', 'Q-001', ...how);
    assert.equal(again.code, 1);
    assert.match(again.text, /never starts twice: list says what to do with it/);
  }
  assert.equal(p.posts.length, 1);
  await p.ap('done', 'Q-001', p.write({ text: 'v1.1.0 is back' }));
  assert.doesNotMatch((await p.ap('list', '--all')).text, /Q-001 started/);
  assert.match((await p.add('Ship it?', p.ship)).text, /Q-002 added/, 'a new attempt is a new question');
  assert.doesNotMatch((await p.ap('answers')).text, /APPROVED/);
});

test('a started deploy belongs to its session for two hours, whatever the settings; after that everybody only looks', async (t) => {
  for (const more of [{}, { everyMinutes: 720 }, null]) {
    const p = await asked(t);
    p.hub.say(PHRASE);
    assert.equal((await p.ap('start', 'Q-001')).code, 0);
    if (more) p.set({ ...ON, ...more }); else p.set({});
    const started = p.now;
    const over = started + 2 * HOUR;
    const shown = async (session, now) => { Object.assign(p, { session, now }); return [(await p.ap('list')).text, ...(more ? [(await p.ap('answers', 'Q-001')).text] : [])]; };
    const until = new Date(over).toISOString();
    for (const now of [started + 1000, over - 1]) {
      for (const text of await shown('s1', now)) assert.match(text, new RegExp(`Q-001 started \\S+ in this session: look what runs there, then go on where you stopped, until ${until}\\. It never starts again`));
    }
    for (const now of [started + 3 * 60 * 1000, over - 1]) {
      for (const text of await shown('s2', now)) assert.match(text, new RegExp(`Q-001 started \\S+ in another session: leave it alone until ${until}`));
    }
    for (const [session, now] of [['s1', over], ['s2', over], ['s1', started - 1]]) { // the last: the clock was set back, so nobody knows how long ago it was
      for (const text of await shown(session, now)) assert.match(text, /Q-001 started \S+ and has no result: the first work of the check, but only look\. Deploy and undo nothing\. Settle it with done and what you found, and ask again when something is wrong or missing/);
    }
    assert.match((await p.ap('start', 'Q-001', 'typed')).text, /never starts twice/);
  }
});

test('the result of a started deploy is needed to settle it, and reaches the person in Google Chat too', async (t) => {
  const p = await asked(t);
  p.hub.say(PHRASE);
  await p.ap('start', 'Q-001');
  p.posts.length = 0;
  for (const args of [[], [p.write({ text: ' ' })]]) assert.match((await p.ap('done', 'Q-001', ...args)).text, /^Q-001 was started: done needs the file with its result$/);
  assert.match((await p.ap('done', 'Q-001', p.write({ text: 'x'.repeat(2995) }))).text, /text is longer than 3000 characters/, 'with its number it is too long to send');
  assert.equal(p.item().status, 'open');
  assert.deepEqual([p.posts.length, p.hub.issues[0].state], [0, 'OPEN']);
  const done = await p.ap('done', 'Q-001', p.write({ text: 'v1.2.0 runs, every check passed' }));
  assert.equal(done.code, 0);
  assert.equal(p.posts.length, 1);
  assert.match(p.posts[0], /^ℹ️ \*\[demo\]\* Q-001: v1\.2\.0 runs, every check passed\n\*Link:\* https:\S+\/issues\/1\n/);
  assert.equal(p.hub.issues[0].state, 'CLOSED');
  assert.match(p.hub.issues[0].comments.at(-1).body, /every check passed$/);
  await p.add('Use library A?');
  await p.add('Ship more?', { ...p.ship });
  p.posts.length = 0;
  await p.ap('done', 'Q-002');
  await p.ap('done', 'Q-003', p.write({ text: 'not wanted' }));
  assert.deepEqual(p.posts, [], 'a question that nothing was started for is settled as before');
});

test('a result that comes after another session settled the deploy reaches Google Chat as well', async (t) => {
  const p = await asked(t);
  p.hub.say(PHRASE);
  await p.ap('start', 'Q-001');
  p.now += 3 * HOUR; p.session = 's2';
  await p.ap('done', 'Q-001', p.write({ text: 'v1.2.0 runs' }));
  p.session = 's1'; p.posts.length = 0;
  assert.match((await p.ap('done', 'Q-001')).text, /Q-001 was started: done needs the file with its result/);
  await p.ap('done', 'Q-001', p.write({ text: 'A check failed late, v1.1.0 is back' }));
  assert.match(p.posts.join(), /Q-001: A check failed late, v1\.1\.0 is back/);
  assert.match(p.hub.issues[0].comments.at(-1).body, /A check failed late/);
});

test('the result is kept for Google Chat before GitHub is asked, where the run may be cut off', async (t) => {
  const p = await asked(t);
  p.hub.say(PHRASE);
  await p.ap('start', 'Q-001');
  p.posts.length = 0;
  let kept;
  p.hub.before = () => { kept ??= queue.readQueue(p.root).items.filter((i) => i.kind === 'note' && i.status === 'open').map((i) => i.text); };
  await p.ap('done', 'Q-001', p.write({ text: 'v1.2.0 runs' }));
  assert.deepEqual(kept, ['Q-001: v1.2.0 runs']);
  assert.equal(p.posts.length, 1, 'and sent once');
});

test('answers judges a start by the queue as it is after GitHub answered', async (t) => {
  const p = await asked(t);
  p.hub.say(PHRASE);
  queue.claimStart(p.root, 'Q-001', { now: p.now, session: 's2' });
  p.hub.before = () => { p.hub.before = null; queue.sayGo(p.root, 'Q-001', p.now); p.now += 61000; };
  const { text } = await p.ap('answers');
  assert.match(text, /^Q-001 started \S+ in another session: leave it alone until/m);
  assert.doesNotMatch(text, /did not start/);
});

test('a result that cannot be sent does not keep the question open', async (t) => {
  const settle = async (p, how = ['typed']) => { await p.ap('start', 'Q-001', ...how); p.posts.length = 0; if (p.arrange) await p.arrange(); const r = await p.ap('done', 'Q-001', p.write({ text: 'It runs' })); assert.deepEqual([r.code, p.item().status], [0, 'done']); return r.text; };
  const down = await asked(t);
  down.arrange = () => { down.chat = 500; };
  assert.match(await settle(down), /note-1: failed \(HTTP 500\)/);
  down.chat = 200;
  await down.ap('flush');
  assert.match(down.posts.join(), /Q-001: It runs/, 'it goes out later');
  assert.match(await settle(await asked(t, { webhook: false })), /not sent \(no webhook\): show it in the reply/);
  const off = await asked(t);
  off.arrange = () => off.ap('off');
  assert.match(await settle(off), /not sent \(autopilot is off\): show it in the reply/);
  assert.deepEqual(off.posts, []);
  const broken = await asked(t);
  broken.arrange = () => broken.set({ ...ON, remindHours: 'often' });
  assert.match(await settle(broken), /config\.json: remindHours must be/);
});

test('answers with an id shows one question in any session, and only the session that runs the check marks it as shown', async (t) => {
  const p = await asked(t);
  p.hub.say('Not on a Friday', by('ada'));
  await p.add('Use library A?');
  p.hub.say('yes');
  await p.ap('tick');
  p.session = 's2';
  assert.equal((await p.ap('answers')).code, 3);
  const one = await p.ap('answers', 'Q-001');
  assert.equal(one.code, 0);
  assert.match(one.text, /^Q-001 ANSWER of ada [^]*Not on a Friday/);
  assert.doesNotMatch(one.text, /Q-002/);
  assert.equal(p.item().seen, undefined);
  p.session = 's1';
  await p.ap('answers', 'Q-001');
  assert.equal(p.item().seen.length, 1);
  assert.equal(p.item('Q-002').seen, undefined);
  for (const id of ['Q-009', 'nothing']) assert.match((await p.ap('answers', id)).text, new RegExp(`${id} is no open question with an issue`));
});

test('a started deploy waits for its result: no reminder, and not listed as waiting for the person', async (t) => {
  const p = await asked(t);
  await p.add('Use library A?');
  p.hub.issues[0].comments.push({ ...p.hub.say(PHRASE) });
  p.hub.issues[1].comments = [];
  p.posts.length = 0;
  assert.equal((await p.ap('start', 'Q-001')).code, 0);
  assert.match(p.posts[0], /Waiting for you: 1 open item/);
  p.now += 25 * HOUR;
  p.posts.length = 0;
  await p.ap('flush');
  assert.equal(p.posts.length, 1);
  assert.match(p.posts[0], /Reminder\* \*\[demo\] Q-002/);
  await p.ap('daily', p.write({ text: 'Day' }));
  assert.match(p.posts[1], /\*Waiting for you:\* \n• Q-002[^•]*────/);
});

test('start reads the issue first, and gives the attempt back when nobody could be told', async (t) => {
  const p = await asked(t);
  p.hub.say(PHRASE);
  assert.match((await p.ap('answers')).text, /APPROVED/);
  p.hub.before = (args) => { if (args.includes('graphql')) { assert.equal(p.item().started_at, undefined, 'read before the attempt is taken'); throw fail('', 'ETIMEDOUT'); } };
  let r = await p.ap('start', 'Q-001');
  assert.deepEqual([r.code, p.item().started_at], [1, undefined]);
  assert.match(r.text, /NOT started: GitHub did not answer in time\. Nothing began: try again at the next check/);
  p.hub.before = null;
  p.hub.visibility = 'public';
  assert.match((await p.ap('start', 'Q-001')).text, /NOT started: example-org\/demo is public now\. Settle it with done and ask again$/);
  p.hub.visibility = 'private';
  const { body } = p.hub.issues[0];
  p.hub.issues[0].body = 'gone';
  assert.match((await p.ap('start', 'Q-001')).text, /NOT started: this issue no longer holds the mark of the question\. Settle it with done and ask again$/);
  p.hub.issues[0].body = body;
  const [gone] = p.hub.issues.splice(0);
  assert.match((await p.ap('start', 'Q-001')).text, /NOT started: GitHub has no such issue any more\. Settle it with done and ask again$/);
  p.hub.issues.push(gone);
  p.chat = 500;
  const before = p.item();
  r = await p.ap('start', 'Q-001');
  assert.equal(r.code, 1);
  assert.deepEqual(p.item(), before, 'nothing of the attempt is left');
  assert.equal(r.text, 'Q-001 NOT started: the message to Google Chat failed (HTTP 500). Nothing began: try again at the next check');
  p.chat = 200;
  const stop = p.hub.say('stop');
  assert.equal((await p.ap('start', 'Q-001')).code, 1);
  assert.deepEqual(p.posts, []);
  p.hub.issues[0].comments = p.hub.issues[0].comments.filter((c) => c !== stop);
  assert.equal((await p.ap('start', 'Q-001')).code, 0);
});

test('a start that was cut off before it said go leaves the attempt taken, and nobody deploys', async (t) => {
  const p = await asked(t);
  p.hub.say(PHRASE);
  const claim = () => queue.claimStart(p.root, 'Q-001', { now: p.now, session: 's1' });
  claim();
  assert.throws(claim, /never starts twice/);
  const from = p.now;
  for (const [after, says] of [[0, /Q-001 is starting right now: look again in a minute/], [59999, /is starting right now/], [60000, /Q-001 did not start: at \S+ start was cut off before it said go, so nothing began\. Deploy nothing\. Settle it with done and ask again/], [3 * HOUR, /did not start/], [-1, /did not start/]]) {
    for (const session of ['s1', 's2']) {
      Object.assign(p, { now: from + after, session });
      for (const { text } of [await p.ap('list'), await p.ap('answers', 'Q-001')]) {
        assert.match(text, says, `${session} after ${after} ms`);
        assert.doesNotMatch(text, /APPROVED|go on where/);
      }
    }
  }
  assert.match((await p.ap('start', 'Q-001', 'typed')).text, /never starts twice/);
  assert.deepEqual(p.posts, []);
  Object.assign(p, { now: from + HOUR, session: 's1' });
  assert.equal((await p.ap('done', 'Q-001', p.write({ text: 'Cut off, nothing began. I ask again.' }))).code, 0);
  assert.match(p.posts[0], /Q-001: Cut off, nothing began/);
});

test('no go when more than a minute passed since the issue was read, or the question was settled meanwhile', async (t) => {
  const onCall = (p, isIt, fn) => { p.hub.before = (args) => { if (isIt(args)) { p.hub.before = null; fn(); } }; };
  const isRead = (args) => args.includes('graphql');
  const isComment = (args) => args.some((a) => a.endsWith('/comments'));
  const waits = {
    reading: (p, ms) => onCall(p, isRead, () => { p.now += ms; }),
    telling: (p, ms) => { p.onSend = () => { p.now += ms; }; },
    'writing in the issue': (p, ms) => onCall(p, isComment, () => { p.now += ms; }),
  };
  for (const [name, wait] of Object.entries(waits)) {
    for (const [ms, goes] of [[59999, true], [60000, false], [-1, false]]) {
      const p = await asked(t);
      p.hub.say(PHRASE);
      wait(p, ms);
      const { code, text } = await p.ap('start', 'Q-001');
      assert.equal(code, goes ? 0 : 1, `${name} ${ms}`);
      assert.equal(Boolean(p.item().go_at), goes);
      if (goes) continue;
      assert.equal(text, 'Q-001 NOT started: it took longer than a minute, or the question was settled meanwhile. Nothing began, whatever Google Chat and the issue say. Settle it with done and ask again');
    }
  }
  for (const arrange of [(p, stop) => { p.onSend = stop; }, (p, stop) => onCall(p, isComment, stop)]) {
    const p = await asked(t);
    p.hub.say(PHRASE);
    arrange(p, () => queue.markDone(p.root, 'Q-001', p.now));
    const { code, text } = await p.ap('start', 'Q-001');
    assert.equal(code, 1);
    assert.match(text, /^Q-001 NOT started: [^]*Nothing began/);
  }
});

test('the issue says that it starts, and approves nothing more in another checkout with a copy of the queue', async (t) => {
  const p = await asked(t);
  p.hub.say(PHRASE);
  await p.ap('answers');
  const copy = path.join(path.dirname(p.root), 'app-2');
  fs.cpSync(p.root, copy, { recursive: true });
  p.hub.before = (args) => { if (args.some((a) => a.endsWith('/comments'))) assert.equal(p.item().go_at, undefined, 'the go comes last'); };
  assert.equal((await p.ap('start', 'Q-001')).code, 0);
  p.hub.before = null;
  assert.equal(p.hub.issues[0].comments.at(-1).body, '<!-- adf-autopilot --><!-- adf-autopilot-started -->\nQ-001 starts now, approved by octo.');
  const { text } = await p.ap('answers');
  assert.match(text, /^Q-001 ANSWER of Octo \S+ \S+ \(replied\)\n {4}approve Q-001\nQ-001 ASKED \S+ \S+\n {4}Q-001 starts now, approved by octo\.\n[^]*^Q-001 started /m);
  p.posts.length = 0;
  Object.assign(p, { cwd: copy, session: 's9', now: p.now + 3 * HOUR });
  for (const again of [() => {}, () => p.hub.say(PHRASE, { createdAt: '2026-12-22T09:00:00Z' })]) {
    again();
    const start = await p.ap('start', 'Q-001');
    assert.equal(start.code, 1);
    assert.match(start.text, /NOT started: it was started before, maybe from another checkout\. Leave it alone$/);
  }
  assert.deepEqual(p.posts, []);
});

test('a comment that cannot be posted does not hold back the start', async (t) => {
  for (const how of [[], ['typed']]) {
    const p = await asked(t);
    p.hub.say(PHRASE);
    p.hub.before = (args) => { if (args.some((a) => a.endsWith('/comments'))) throw fail('', 'ETIMEDOUT'); };
    const { code, text } = await p.ap('start', 'Q-001', ...how);
    assert.equal(code, 0);
    assert.match(text, /^not noted in https:\S+\/issues\/1: GitHub did not answer in time\n[^]*Q-001 started\./);
  }
});

test('an issue found again promises the words only when it takes them', async (t) => {
  for (const [before, promised] of [[{ githubLogin: ['Octo', 'ada'] }, false], [ON, true]]) {
    const p = await project(t, { config: before });
    p.hub.after = () => { throw fail('', 'ETIMEDOUT'); };
    await p.add('Ship it?', { commit: p.commit(), deploy: DEPLOY });
    p.hub.after = null;
    p.set(ON);
    p.now += 10 * 60 * 1000;
    p.posts.length = 0;
    await p.ap('flush');
    p.now += 25 * HOUR;
    await p.ap('flush');
    assert.equal(p.hub.issues.length, 1);
    assert.match(p.posts.at(-1), /Reminder\* [^]*\/issues\/1\n/);
    assert.equal(/writes `approve Q-001` there/.test(p.posts.at(-1)), promised);
  }
});

test('start needs Google Chat, an open deploy question with an issue, and the session that runs the check', async (t) => {
  const p = await asked(t, { webhook: false });
  assert.match((await p.ap('status')).text, /of octo in its issue\. That needs GOOGLE_CHAT_WEBHOOK_URL/);
  p.hub.say(PHRASE);
  assert.match((await p.ap('start', 'Q-001')).text, /start needs GOOGLE_CHAT_WEBHOOK_URL: nobody would be told/);
  assert.equal(p.item().started_at, undefined);
  const q = await asked(t);
  await q.add('Use library A?');
  assert.match((await q.ap('start', 'Q-002')).text, /Q-002 is no open question about a release or deploy/);
  assert.match((await q.ap('start', 'Q-009')).text, /Q-009 is no open question/);
  assert.match((await q.ap('start')).text, /is no open question/);
  q.hub.before = () => { throw fail('gh: Not Found (HTTP 404)'); };
  await q.add('Ship more?', q.ship);
  q.hub.before = null;
  assert.match((await q.ap('start', 'Q-003')).text, /Q-003 has no issue yet, so nobody could approve it there: flush makes it/);
  q.hub.issues[0].comments = [{ ...q.hub.say(PHRASE) }];
  await q.ap('tick');
  q.session = 's2';
  assert.equal((await q.ap('start', 'Q-001')).code, 3);
  assert.equal(q.item().started_at, undefined);
  q.session = 's1';
  await q.ap('done', 'Q-001');
  for (const how of [[], ['typed']]) assert.match((await q.ap('start', 'Q-001', ...how)).text, /Q-001 is no open question about a release or deploy/, 'settled');
});

test('an approval typed in Claude Code starts it once too, in any session and with GitHub and Google Chat off', async (t) => {
  const p = await project(t, { config: { githubLogin: null }, webhook: false });
  const commit = p.commit();
  await p.add('Ship it?', { commit, deploy: DEPLOY });
  assert.match((await p.ap('start', 'Q-001', 'now')).text, /start takes Q-\.\.\. and[^]* the word typed/);
  await p.ap('tick');
  p.session = 's2';
  const go = await p.ap('start', 'Q-001', 'typed');
  assert.deepEqual([go.code, go.text], [0, `typed is no approval: go on only when the person typed it in this session, for Q-001\nQ-001 started. Do exactly this, nothing else:\n    Commit: ${commit}\n    Release or deploy: ${DEPLOY}`]);
  assert.match((await p.ap('start', 'Q-001', 'typed')).text, /never starts twice/);
  assert.equal(p.hub.calls.length, 0);
  p.set(ON); p.session = 's1';
  await p.ap('flush');
  assert.equal(p.hub.issues.length, 0, 'a started one gets no issue any more');
  const q = await asked(t);
  q.hub.say(PHRASE);
  assert.equal((await q.ap('start', 'Q-001', 'typed')).code, 0);
  assert.match((await q.ap('start', 'Q-001')).text, /never starts twice/, 'the comment does not start it once more');
});

test('a typed start is told in Google Chat too, but does not depend on it', async (t) => {
  const p = await asked(t);
  assert.equal((await p.ap('start', 'Q-001', 'typed')).code, 0);
  assert.equal(p.posts.length, 1);
  assert.match(p.posts[0], new RegExp(`Q-001 starts now, approved in Claude Code:\\*\n\\*Commit:\\* ${p.sha}\n`));
  assert.match(p.hub.issues[0].comments.at(-1).body, /-->\nQ-001 starts now, approved in Claude Code\.$/);
  const q = await asked(t);
  q.chat = 500;
  const go = await q.ap('start', 'Q-001', 'typed');
  assert.equal(go.code, 0);
  assert.match(go.text, /the message to Google Chat failed \(HTTP 500\)\n[^]*Q-001 started\./);
  assert.ok(q.item().started_at);
  const r = await asked(t);
  fs.writeFileSync(path.join(r.root, '.claude', '.env'), 'GOOGLE_CHAT_WEBHOOK_URL=https://example.com/x\n');
  r.hub.say(PHRASE);
  assert.match((await r.ap('start', 'Q-001')).text, /GOOGLE_CHAT_WEBHOOK_URL is not a https:\/\/chat\.googleapis\.com address/);
  assert.equal((await r.ap('start', 'Q-001', 'typed')).code, 0);
});

test('deployLogin is one login out of githubLogin or null; anything else names the key', async (t) => {
  const p = await project(t);
  for (const deployLogin of ['ada', ['octo'], [], 'no spaces', 5, '', true]) {
    p.set({ githubLogin: 'Octo', deployLogin });
    assert.match((await p.ap('status')).text, /config\.json: deployLogin must be one login that is in githubLogin too, or null/, JSON.stringify(deployLogin));
  }
  p.set({ githubLogin: null, deployLogin: 'octo' });
  assert.match((await p.ap('status')).text, /deployLogin must be/);
  p.set({ githubLogin: ['ada', 'Octo'], deployLogin: 'OCTO' });
  assert.match((await p.ap('status')).text, /of OCTO in its issue/);
  await p.ap('off');
  p.set({ githubLogin: 'octo', deployLogin: undefined });
  await p.ap('on');
  assert.equal(store.rawConfig(p.root).deployLogin, null);
});
