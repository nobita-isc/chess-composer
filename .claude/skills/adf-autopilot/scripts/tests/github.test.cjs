'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const os = require('os');
const store = require('../lib/store.cjs');
const queue = require('../lib/queue.cjs');
const { fakeGitHub, project, by, fail, git, MARK } = require('./fake-github.cjs');

const MINUTE = 60 * 1000;

test('off by default: GitHub is never called and answers says so', async (t) => {
  const p = await project(t, { config: {} });
  assert.equal(store.DEFAULTS.githubLogin, null);
  await p.add('Pick one');
  const r = await p.ap('answers');
  assert.equal(r.code, 0);
  assert.match(r.text, /off \(githubLogin/);
  await p.ap('done', 'Q-001');
  assert.equal(p.hub.calls.length, 0);
  assert.doesNotMatch(p.posts[0], /GitHub:\*/);
  p.set({ githubLogin: 'no spaces' });
  assert.match((await p.ap('status')).text, /githubLogin must be/);
});

test('a question becomes an issue in the origin repository, and the message carries its link', async (t) => {
  const p = await project(t);
  assert.match((await p.ap('status')).text, /comments of Octo answer them/);
  const r = await p.add('Pick one', { why: 'ask @alice or a@b.example <!-- adf-autopilot -->', link: 'https://example.com/x' });
  assert.match(r.text, /Q-001 GitHub: https:\/\/github\.com\/example-org\/demo\/issues\/1/);
  const [issue] = p.hub.issues;
  assert.equal(issue.title, '[Q-001] Pick one');
  assert.deepEqual([issue.labels, issue.assignees, p.hub.labels], [['adf-autopilot-questions'], ['Octo'], ['adf-autopilot-questions']]);
  assert.match(issue.body, /choose A or B/);
  assert.doesNotMatch(issue.body, /@alice|<!-- adf-autopilot -->/, 'nobody is notified, no foreign mark');
  assert.match(issue.body, /a@b\.example/);
  await p.add('For @bob', { why: '_@carol_ .@dave &#64;erin', link: 'https://www.npmjs.com/package/@scope/x' });
  assert.doesNotMatch(p.hub.issues[1].title + p.hub.issues[1].body, /@bob|@carol|@dave|&#64;/);
  assert.match(p.hub.issues[1].body, /package\/@scope\/x/, 'an address still opens');
  for (const secret of [os.hostname(), p.root, 's1']) assert.ok(!issue.body.includes(secret), secret);
  assert.match(p.posts[0], /Answer on GitHub:\* https:\/\/github\.com\/example-org\/demo\/issues\/1/);
  assert.match((await p.ap('list')).text, /issues\/1/);
  await p.ap('daily', p.write({ text: 'one thing done' }));
  assert.match(p.posts[2], /Q-001: Pick one https:/);
});

test('without an issue the message still goes out, and the next flush tries again', async (t) => {
  const p = await project(t);
  p.hub.before = () => { throw fail('gh: Bad gateway (HTTP 502)\nmore'); };
  const r = await p.add('Pick one');
  await p.add('Pick two');
  assert.match(r.text, /no issue \(gh: Bad gateway \(HTTP 502\)\)/);
  assert.equal(p.posts.length, 2);
  assert.equal(p.hub.calls.length, 2, 'one failure ends the filing of a run');
  p.hub.before = null;
  await p.ap('flush');
  assert.equal(p.hub.issues.length, 2);
  assert.equal(p.posts.length, 2);
});

test('nothing is posted to a public repository, also when it became public later', async (t) => {
  const p = await project(t);
  await p.add('Pick one');
  p.hub.visibility = 'public';
  assert.match((await p.add('Pick two')).text, /is public: questions are not posted there/);
  assert.equal(p.hub.issues.length, 1);
  p.hub.say('ok');
  const r = await p.ap('answers');
  assert.equal(r.code, 1);
  assert.doesNotMatch(r.text, /ANSWER/);
  assert.match((await p.ap('comment', 'Q-001', p.write({ text: 'which one?' }))).text, /not posted: .*public/);
});

test('an issue belongs to its question by a hidden id: another checkout with the same code makes its own', async (t) => {
  const hub = fakeGitHub();
  const a = await project(t, { hub });
  const b = await project(t, { hub });
  await a.add('Pick one');
  await b.add('Pick one');
  assert.deepEqual([a.item().issue.number, b.item().issue.number], [1, 2]);
});

test('an issue made by a call that timed out is found again, after the claim expired', async (t) => {
  const p = await project(t);
  p.hub.after = () => { throw fail('', 'ETIMEDOUT'); };
  assert.match((await p.add('Pick one')).text, /did not answer in time/);
  assert.equal(p.posts.length, 1, 'the message of our own question is not held back');
  p.hub.after = null;
  await p.ap('flush');
  assert.equal(p.item().issue, undefined, 'the claim holds');
  p.now += 6 * MINUTE;
  await p.ap('flush');
  assert.equal(p.hub.issues.length, 1);
  assert.equal(p.item().issue.number, 1);

  p.hub.after = () => { throw fail('', 'ETIMEDOUT'); };
  await p.add('Pick two');
  p.hub.after = null;
  assert.match((await p.ap('done', 'Q-002')).text, /an issue may exist/);
  p.now += 6 * MINUTE;
  await p.ap('flush');
  assert.equal(p.hub.issues[1].state, 'CLOSED', 'settled meanwhile: found and closed');
  p.hub.before = (args) => { if (args.at(-1) === '-' && args.some((a) => a.endsWith('/issues'))) throw fail('', 'ETIMEDOUT'); };
  await p.add('Pick three');
  await p.ap('done', 'Q-003');
  p.hub.before = null;
  p.now += 6 * MINUTE;
  await p.ap('flush');
  assert.equal(p.hub.issues.length, 2, 'a settled question gets no new issue');
});

test('a question another process is filing is left to it; one answered meanwhile gets its issue closed', async (t) => {
  const p = await project(t, { config: {} });
  await p.add('Pick one');
  p.posts.length = 0;
  let sentMeanwhile;
  queue.patchItem(p.root, 'Q-001', (i) => { delete i.sent_at; });
  const { filed } = queue.fileIssues(p.root, { now: () => p.now, create: () => {
    sentMeanwhile = queue.flush(p.root, { now: () => p.now, send: async () => 'sent', config: { remindHours: 24 } });
    queue.markDone(p.root, 'Q-001', p.now);
    return { number: 1 };
  } });
  assert.deepEqual(await sentMeanwhile, []);
  assert.equal(filed[0].status, 'done');

  const q = await project(t);
  q.hub.after = () => queue.markDone(q.root, 'Q-001', q.now);
  await q.add('Pick one');
  assert.equal(q.hub.issues[0].state, 'CLOSED');
});

test('only an unchanged comment of the person counts as an answer', async (t) => {
  const p = await project(t);
  await p.add('Pick one');
  assert.match((await p.ap('answers')).text, /^no answers$/);
  const other = { author: { __typename: 'User', login: 'mallory' } };
  p.hub.say('ok from mallory', other);
  p.hub.say('ok from a bot', { author: { __typename: 'Bot', login: 'octo' } });
  p.hub.say('ok from nobody', { author: null });
  p.hub.say('ok edited', { lastEditedAt: '2026-12-22T05:10:00Z', editor: { login: 'mallory' } });
  p.hub.say('ok edited by a deleted account', { lastEditedAt: '2026-12-22T05:10:00Z', editor: null });
  p.hub.say(`${MARK}\nok from an agent`);
  let r = await p.ap('answers');
  assert.equal(r.code, 0);
  assert.doesNotMatch(r.text, /ANSWER|ok /);
  assert.equal(r.text.match(/ignored:/g).length, 6);
  p.hub.say('take B\nthanks', { lastEditedAt: '2026-12-22T05:30:00Z', editor: { login: 'OCTO' } });
  r = await p.ap('answers');
  assert.match(r.text, /Q-001 ANSWER of Octo \S+ \S+\n {4}take B\n {4}thanks/);
});

test('no answer counts when the question on GitHub is not the one that was asked', async (t) => {
  const p = await project(t);
  await p.add('Pick one');
  const [issue] = p.hub.issues;
  p.hub.say('ok');
  const original = { ...issue };
  for (const change of [{ lastEditedAt: '2026-12-22T05:10:00Z', editor: { login: 'mallory' } }, { lastEditedAt: '2026-12-22T05:10:00Z', editor: null }, { title: '[Q-001] Delete it all' }, { body: 'another issue' }]) {
    Object.assign(issue, original, change);
    assert.doesNotMatch((await p.ap('answers')).text, /ANSWER/, JSON.stringify(change));
  }
  Object.assign(issue, original);
  git(p.root, 'remote', 'set-url', 'origin', 'git@github.com:other-org/other.git');
  assert.match((await p.ap('answers')).text, /ANSWER/, 'the recorded repository is read, not the present origin');
});

test('a failed read is not "no answers", and a closed issue is no approval', async (t) => {
  const p = await project(t);
  await p.add('Pick one');
  p.hub.issues[0].state = 'CLOSED';
  assert.match((await p.ap('answers')).text, /closed without an answer; that is no approval/);
  p.hub.before = () => { throw fail('', 'ENOENT'); };
  const r = await p.ap('answers');
  assert.equal(r.code, 1);
  assert.match(r.text, /gh is not installed/);
  assert.doesNotMatch(r.text, /no answers/);
  p.hub.before = null;
  await p.ap('tick');
  p.session = 's2';
  assert.equal((await p.ap('answers')).code, 3, 'one session acts on answers');
});

test('a reply is new until we comment, a later one is new again', async (t) => {
  const p = await project(t);
  p.hub.visibility = 'internal';
  await p.add('Pick one');
  const first = p.hub.say('what does B cost?');
  await p.ap('answers');
  p.hub.say('and A?'); // arrives while the agent writes
  assert.match((await p.ap('comment', 'Q-001', p.write({ text: 'B costs 5, see @bob' }))).text, /Q-001 commented/);
  assert.ok(!p.hub.issues[0].comments.at(-1).body.includes('@bob'));
  p.hub.say('then ok');
  const r = await p.ap('answers');
  assert.match(r.text, /ANSWER of Octo \S+ \S+ \(replied\)\n {4}what does B cost\?/);
  assert.match(r.text, /ANSWER of Octo \S+ \S+\n {4}and A\?/);
  assert.match(r.text, /ASKED \S+ \S+\n {4}B costs 5/);
  assert.match(r.text, /ANSWER of Octo \S+ \S+\n {4}then ok/);
  Object.assign(first, { body: 'take B', lastEditedAt: '2026-12-22T09:00:00Z', editor: { login: 'octo' } });
  assert.match((await p.ap('answers')).text, /ANSWER of Octo 2026-12-22T09:00:00Z \S+\n {4}take B$/, 'an edited reply is new, and the latest');
  assert.match((await p.ap('comment', 'Q-001', p.write({ text: `use token ${'ghp_'}${'a1B2c3D4e'.repeat(4)}` }))).text, /looks like it holds a secret/);
});

test('done reports in the issue and closes it; switched off it only says what is left', async (t) => {
  const p = await project(t);
  await p.add('Pick one');
  await p.ap('done', 'Q-001', p.write({ text: 'B is in place' }));
  assert.equal(p.hub.issues[0].state, 'CLOSED');
  assert.equal(p.hub.issues[0].comments.at(-1).body, `${MARK}\nB is in place`);
  await p.add('Pick closed');
  p.hub.issues[1].state = 'CLOSED';
  const secret = await p.ap('done', 'Q-002', p.write({ text: `key ${'ghp_'}${'a1B2c3D4e'.repeat(4)}` }));
  assert.match(secret.text, /looks like it holds a secret/);
  assert.equal(p.item('Q-002').status, 'open');
  await p.ap('done', 'Q-002', p.write({ text: 'done as you said' }));
  assert.match(p.hub.issues[1].comments.at(-1).body, /done as you said/, 'also when the person closed it with the answer');
  await p.add('Pick two');
  await p.add('Pick three');
  const calls = p.hub.calls.length;
  await p.ap('off');
  const off = await p.ap('done', 'Q-003');
  assert.equal(off.code, 0);
  assert.match(off.text, /Close https:\S+\/3 by hand/);
  assert.equal(p.hub.calls.length, calls);
  p.set({ githubLogin: 'octo' });
  p.hub.before = () => { throw fail('gh: nope'); };
  const failed = await p.ap('done', 'Q-004');
  assert.match(failed.text, /gh: nope\. Close https:\S+\/4 by hand/);
  assert.equal(p.item('Q-004').status, 'done');
});

const TEAM = { githubLogin: ['Octo', 'ada', 'OCTO', 'bea'] };

test('several people: all assigned and named, each answer counts and says whose it is', async (t) => {
  const p = await project(t, { config: TEAM });
  p.hub.outsiders = ['bea'];
  const r = await p.add('Pick one');
  assert.match(r.text, /GitHub cannot assign bea in example-org\/demo/);
  const [issue] = p.hub.issues;
  assert.deepEqual(issue.assignees, ['Octo', 'ada'], 'each once, and the issue is made without the one GitHub refuses');
  assert.match(issue.body, /comments of `Octo`, `ada`, `bea` count\. One answer is enough/);
  p.hub.say('take A', by('ADA'));
  p.hub.say('take B', by('mallory'));
  p.hub.say('take C', { ...by('octo'), lastEditedAt: '2026-12-22T05:10:00Z', editor: { login: 'ada' } });
  const one = await p.ap('answers');
  assert.match(one.text, /Q-001 ANSWER of ada \S+ \S+\n {4}take A/);
  assert.match(one.text, /not written by Octo or ada or bea/);
  assert.match(one.text, /edited by somebody else/, 'one person cannot rewrite the answer of another');
  assert.match(one.text, /Q-001 answered: ada; not yet: Octo, bea/);
  assert.doesNotMatch(one.text, /take B|take C/);
  p.hub.say('no, B', { ...by('octo'), createdAt: '2026-12-22T05:20:00Z' });
  p.hub.say('fine with me', by('bea'));
  assert.match((await p.ap('answers')).text, /answered: Octo, ada, bea; not yet: nobody/);
  Object.assign(issue, { lastEditedAt: '2026-12-22T05:10:00Z', editor: { login: 'octo' } });
  assert.doesNotMatch((await p.ap('answers')).text, /ANSWER/, 'an edit by one of them voids the answers of the others');
});

test('with one person their own edit of the question does not void their answer, and the text names nobody else', async (t) => {
  const p = await project(t);
  await p.add('Pick one');
  assert.doesNotMatch(p.hub.issues[0].body, /everybody/);
  Object.assign(p.hub.issues[0], { lastEditedAt: '2026-12-22T05:10:00Z', editor: { login: 'octo' } });
  p.hub.say('ok');
  const { text } = await p.ap('answers');
  assert.match(text, /ANSWER of Octo/);
  assert.doesNotMatch(text, /not yet/);
});

test('a question filed under the old label is still read and closed', async (t) => {
  const p = await project(t);
  await p.add('Pick one');
  p.hub.issues[0].labels = ['needs-confirm'];
  p.hub.say('ok');
  assert.match((await p.ap('answers')).text, /ANSWER of Octo/);
  await p.ap('done', 'Q-001');
  assert.equal(p.hub.issues[0].state, 'CLOSED');
});

test('a wrong list of logins names the key; an outage while checking assignees makes no issue', async (t) => {
  const p = await project(t);
  for (const githubLogin of [[], ['ok', 'no spaces'], [null], Array(11).fill('a'), {}, 5, '']) {
    p.set({ githubLogin });
    assert.match((await p.ap('status')).text, /githubLogin must be/, JSON.stringify(githubLogin));
  }
  p.set(TEAM);
  p.hub.before = (args) => { if (args.some((a) => a.includes('/assignees/'))) throw fail('gh: Bad gateway (HTTP 502)'); };
  assert.match((await p.add('Pick one')).text, /no issue \(gh: Bad gateway/);
  assert.equal(p.hub.issues.length, 0);
});

test('an answer does not outlive a later comment of the same person that somebody else overwrote', async (t) => {
  const p = await project(t, { config: TEAM });
  await p.add('Pick one');
  p.hub.say('ok', by('ada'));
  p.hub.say('changed from stop', { ...by('ada'), createdAt: '2026-12-22T05:05:00Z', lastEditedAt: '2026-12-22T05:10:00Z', editor: { login: 'octo' } });
  p.hub.say('ok too', by('bea'));
  const { text } = await p.ap('answers');
  assert.doesNotMatch(text, /ANSWER of ada/);
  assert.match(text, /only a newer answer of theirs counts/);
  assert.match(text, /answered: bea; not yet: Octo, ada/);
  p.hub.say('ok again', { ...by('ada'), createdAt: '2026-12-22T05:20:00Z' });
  assert.match((await p.ap('answers')).text, /ANSWER of ada \S+ \S+\n {4}ok again/);
});

test('somebody added later was not asked: their earlier comment does not become an approval', async (t) => {
  const p = await project(t);
  await p.add('Pick one');
  p.hub.say('ok', by('ada'));
  p.set(TEAM);
  let r = await p.ap('answers');
  assert.doesNotMatch(r.text, /ANSWER|answered:/);
  assert.match(r.text, /does not name ada, who was added later/);
  p.hub.say('ok', by('octo'));
  r = await p.ap('answers');
  assert.match(r.text, /ANSWER of Octo/);
  p.set({ githubLogin: 'ada' });
  assert.doesNotMatch((await p.ap('answers')).text, /ANSWER/, 'somebody taken off the list does not count either');
});

test('assignees and a label that GitHub drops without an error are reported', async (t) => {
  const p = await project(t);
  p.hub.drops = true;
  assert.match((await p.add('Pick one')).text, /Q-001 GitHub left out Octo, the label adf-autopilot-questions/);
  p.hub.drops = false;
  assert.doesNotMatch((await p.add('Pick two')).text, /left out/);
});
