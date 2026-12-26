'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const http = require('http');
const path = require('path');
const { execFileSync } = require('child_process');
const { main } = require('../autopilot.cjs');
const store = require('../lib/store.cjs');
const { PROMPT } = store;
const queue = require('../lib/queue.cjs');
const { plain, render } = require('../lib/message.cjs');
const { claudeFacts } = require('../lib/context.cjs');
const chat = require('../lib/google-chat.cjs');

const HOUR = 3600 * 1000;
const NOON = new Date(2026, 11, 22, 12, 0, 0).getTime();
const HOOK = 'https://chat.googleapis.com/v1/spaces/AAAA/messages?key=k1&token=TOKENVALUE';
const git = (cwd, ...args) => execFileSync('git', ['-C', cwd, '-c', 'user.name=t', '-c', 'user.email=t@example.com', ...args], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();

/** A project with its own clock, session and fake Google Chat. `ap(...)` runs one command and gives { code, text }. */
function project(t, { webhook = HOOK, repo = true } = {}) {
  const base = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'adf-autopilot-')));
  t.after(() => fs.rmSync(base, { recursive: true, force: true }));
  const root = path.join(base, 'app');
  fs.mkdirSync(path.join(root, '.claude'), { recursive: true });
  if (repo) {
    git(root, 'init', '-q', '-b', 'main');
    git(root, 'config', 'user.email', 't@example.com');
    git(root, 'remote', 'add', 'origin', 'https://someone:pw12345678@github.com/example-org/demo.git'); // adf-allow-secret
    git(root, 'commit', '-q', '--allow-empty', '-m', 'first');
  }
  if (webhook) fs.writeFileSync(path.join(root, '.claude', '.env'), `GOOGLE_CHAT_WEBHOOK_URL=${webhook}\n`);
  const p = { base, root, now: NOON, session: 's1', posts: [], status: 200, env: {} };
  p.request = async (url, init) => {
    if (p.status === 'down') throw new Error(`connect failed ${url}`);
    p.posts.push({ url, init, text: JSON.parse(init.body).text });
    return { status: p.status };
  };
  p.ap = async (...argv) => {
    const lines = [];
    const io = { argv, cwd: p.cwd || root, env: { CLAUDE_CODE_SESSION_ID: p.session, CLAUDE_CONFIG_DIR: path.join(base, 'claude'), ...p.env }, now: () => p.now, request: p.request, out: (l) => lines.push(l) };
    let code;
    try { code = await main(io); } catch (e) { code = 1; lines.push(e.message); }
    return { code, text: lines.join('\n') };
  };
  p.file = (name) => path.join(root, '.claude', 'autopilot', name);
  p.message = () => path.join(root, '.adf-autopilot', `message-${p.session}.json`);
  p.set = (values) => fs.writeFileSync(p.file('config.json'), JSON.stringify({ enabled: true, ...values }));
  /** Writes the fields to the scratch file and names it, as SKILL.md says. */
  p.say = (cmd, fields) => {
    fs.mkdirSync(path.dirname(p.message()), { recursive: true });
    fs.writeFileSync(p.message(), JSON.stringify(fields));
    return p.ap(cmd, p.message());
  };
  p.add = (title, more = {}) => p.say('add', { title, need: 'choose A or B', ...more });
  return p;
}

test('off until switched on: every command says so and creates nothing', async (t) => {
  const p = project(t);
  for (const argv of [['tick'], ['add', 'x.json'], ['flush'], ['next'], ['status'], ['off'], ['list']]) {
    const r = await p.ap(...argv);
    assert.equal(r.code, argv[0] === 'tick' ? 4 : 1, argv[0]);
    assert.match(r.text, /not set up/);
  }
  assert.equal(fs.existsSync(p.file('')), false);
});

test('on writes ignored state, prints the job and warns in strict mode; off keeps the queue and sends nothing', async (t) => {
  const p = project(t);
  assert.doesNotMatch((await p.ap('on')).text, /mode:/, 'no mode line without the mode switch of the full profile');
  fs.mkdirSync(path.join(p.root, '.claude/skills/adf-mode'), { recursive: true });
  fs.writeFileSync(path.join(p.root, '.claude/skills/adf-mode/SKILL.md'), '');
  const on = await p.ap('on');
  assert.equal(on.code, 0);
  assert.match(on.text, /cron: \d+ \* \* \* \*/);
  assert.ok(on.text.includes(`prompt: ${PROMPT}`));
  assert.match(on.text, /mode: strict\. WARNING/);
  assert.equal(git(p.root, 'status', '--short', '--', '.claude/autopilot'), '');
  assert.equal((await p.add('Pick one')).code, 0);
  p.set({ enabled: true, remindHours: 1 });
  await p.ap('off');
  p.now += 5 * HOUR;
  assert.equal((await p.ap('flush')).code, 4);
  assert.equal((await p.ap('tick')).code, 4);
  assert.equal(p.posts.length, 1);
  assert.match((await p.ap('list')).text, /Q-001/);
  assert.equal((await p.ap('done', 'Q-001')).code, 0);
  assert.equal(store.readJson(p.file('config.json')).remindHours, 1, 'settings survive off');
});

test('the printed job says when scheduled jobs are switched off here', async (t) => {
  const p = project(t);
  p.env.CLAUDE_CODE_DISABLE_CRON = '1';
  assert.match((await p.ap('on')).text, /switched off here/);
});

test('an invalid setting names its key, and the check does not run', async (t) => {
  const p = project(t);
  await p.ap('on');
  for (const [key, value] of [['everyMinutes', 45], ['everyMinutes', '60'], ['dailyHour', 24], ['dailyHour', 9.5], ['remindHours', 0], ['followUpMinutes', 1], ['language', ''], ['enabled', 'yes']]) {
    p.set({ [key]: value });
    const r = await p.ap('tick');
    assert.equal(r.code, 4, key);
    assert.ok(r.text.includes(key), `${key}: ${r.text}`);
  }
  p.set({ everyMinutes: 45 });
  assert.equal((await p.ap('list')).code, 0);
  assert.equal((await p.ap('off')).code, 0, 'a wrong setting does not keep it on');
  assert.equal(store.readJson(p.file('config.json')).enabled, false);
  fs.writeFileSync(p.file('config.json'), '{ broken');
  assert.equal((await p.ap('tick')).code, 4);
  assert.equal((await p.ap('on')).code, 1, 'a broken file is not overwritten');
  assert.equal(fs.readFileSync(p.file('config.json'), 'utf8'), '{ broken');
});

test('the cron expression fits every allowed interval', () => {
  for (const every of store.EVERY_MINUTES) {
    for (const root of ['/a', '/some/long/folder', 'C:\\work\\x']) {
      const [minute, hour, ...rest] = store.cronOf(root, every).split(' ');
      assert.deepEqual(rest, ['*', '*', '*']);
      const minutes = minute.split(',').map(Number);
      assert.equal(minutes.length, Math.max(1, 60 / every));
      for (const m of minutes) assert.ok(m >= 0 && m < 60, `${every}: ${minute}`);
      if (minutes.length > 1) assert.equal(minutes[1] - minutes[0], every);
      assert.equal(hour, every <= 60 ? '*' : `*/${every / 60}`);
    }
  }
});

test('one session runs the check; another takes over after two intervals or once the first switched off', async (t) => {
  const p = project(t);
  await p.ap('on');
  assert.equal((await p.ap('tick')).code, 0);
  assert.equal((await p.ap('tick')).code, 0, 'the same session again');
  p.session = 's2';
  assert.equal((await p.ap('tick')).code, 3);
  p.now += 2 * HOUR - 1;
  assert.equal((await p.ap('tick')).code, 3);
  p.now += 1;
  assert.equal((await p.ap('tick')).code, 0);
  p.session = 's3';
  assert.equal((await p.ap('tick')).code, 3);
  p.session = 's2';
  await p.ap('off');
  await p.ap('on');
  p.session = 's3';
  assert.equal((await p.ap('tick')).code, 0, 'the first one switched off');
  p.now -= HOUR;
  p.session = 's4';
  assert.equal((await p.ap('tick')).code, 0, 'a clock set back does not lock everybody out');
  p.session = '../../etc';
  assert.equal((await p.ap('tick')).code, 1, 'an unusable session id is refused');
});

test('a long check stays with its session: at least two hours, and longer while it uses any command', async (t) => {
  const p = project(t);
  await p.ap('on');
  p.set({ everyMinutes: 15 });
  await p.ap('tick');
  const other = async () => { p.session = 's2'; const { code } = await p.ap('tick'); p.session = 's1'; return code; };
  p.now += 2 * HOUR - 1;
  assert.equal(await other(), 3);
  await p.ap('flush');
  p.now += 2 * HOUR - 1;
  assert.equal(await other(), 3);
  p.session = 's2'; // another session's command does not extend it
  for (const cmd of ['flush', 'next']) {
    const r = await p.ap(cmd);
    assert.equal(r.code, 3, cmd);
    assert.doesNotMatch(r.text, /cron:/);
  }
  p.session = 's1';
  p.now += 1;
  assert.equal(await other(), 0);
});

test('two follow-up checks without a result are the last until something is done', async (t) => {
  const p = project(t);
  await p.ap('on');
  const books = async () => /cron:/.test((await p.ap('next')).text);
  const spent = async (label) => { assert.deepEqual([await books(), await books(), await books()], [true, true, false], label); };
  await spent('start');
  await p.add('Blocked');
  await spent('a question');
  await p.add('Blocked');
  assert.equal(await books(), false, 'the same question again is no result');
  await p.ap('done', 'Q-001');
  await spent('an answer');
  await p.ap('created', 'pr', '1');
  await spent('a pull request');
  await p.ap('created', 'pr', '1');
  assert.equal(await books(), false, 'recorded again is no result');
});

test('the follow-up check is a one-shot a few minutes ahead, never on :00 or :30', async (t) => {
  const p = project(t);
  await p.ap('on');
  assert.equal((await p.ap('next')).text, `cron: 3 12 22 12 *\nprompt: ${PROMPT}`);
  assert.equal(store.cronOnce(new Date(2026, 11, 31, 23, 57).getTime(), 3), '1 0 1 1 *');
  assert.equal(store.cronOnce(new Date(2026, 5, 1, 9, 27).getTime(), 3), '31 9 1 6 *');
  p.set({ followUpMinutes: null });
  const off = await p.ap('next');
  assert.equal(off.code, 0);
  assert.doesNotMatch(off.text, /cron:/);
});

test('RENEW JOB until this session recorded its job, and again after 6 days', async (t) => {
  const p = project(t);
  await p.ap('on');
  assert.match((await p.ap('tick')).text, /RENEW JOB\ncron: /);
  await p.ap('job');
  assert.doesNotMatch((await p.ap('tick')).text, /RENEW/);
  p.now += 6 * 24 * HOUR;
  assert.match((await p.ap('tick')).text, /RENEW JOB/);
  p.now += 40 * 24 * HOUR;
  p.session = 's2';
  await p.ap('job');
  assert.deepEqual(Object.keys(store.readJson(p.file('loop.json')).jobs), ['s2'], 'records of jobs that cannot exist any more are dropped');
});

test('the daily summary is due once per period, from its hour until the next one', async (t) => {
  const p = project(t);
  await p.ap('on');
  const due = async () => /DAILY SUMMARY DUE/.test((await p.ap('tick')).text);
  assert.equal(await due(), false, 'nothing to sum up at the start');
  p.now = NOON + 6 * HOUR - 1;
  assert.equal(await due(), false, 'before the hour');
  p.now = NOON + 6 * HOUR;
  assert.equal(await due(), true);
  assert.equal(await due(), true, 'until it is written');
  await p.add('Pick one');
  await p.say('daily', { text: 'Did things.' });
  assert.match(p.posts.at(-1).text, /Did things\.[\s\S]*Q-001: Pick one/);
  assert.equal(await due(), false);
  p.now = NOON + 29 * HOUR;
  assert.equal(await due(), false, 'the next day, before the hour');
  p.now = NOON + 47 * HOUR;
  assert.equal(await due(), true, 'a missed evening is still due the next morning');
  p.now = NOON + 48 * HOUR - 11.9 * HOUR; // just after midnight
  await p.say('daily', { text: 'Late.' });
  p.now = NOON + 54 * HOUR;
  assert.equal(await due(), true, 'one written after midnight does not cancel the evening');
  p.set({ dailyHour: null });
  assert.equal(await due(), false);
});

test('a check that runs only at 0 and 12 still writes the summary of 18:00', async (t) => {
  const p = project(t);
  await p.ap('on');
  p.set({ everyMinutes: 720 });
  let written = 0;
  for (let i = 1; i <= 14; i += 1) {
    p.now = NOON + i * 12 * HOUR;
    if (/DAILY SUMMARY DUE/.test((await p.ap('tick')).text)) { written += 1; await p.say('daily', { text: `${i}` }); }
  }
  assert.equal(written, 7);
});

test('codes go up and are never reused; an open title is not added twice', async (t) => {
  const p = project(t);
  await p.ap('on');
  assert.match((await p.add('One')).text, /Q-001 added\nQ-001: sent/);
  assert.match((await p.add('One')).text, /Q-001 is already open/);
  await p.ap('done', 'Q-001');
  assert.match((await p.add('One')).text, /Q-002 added/);
  assert.equal(p.posts.length, 2);
  assert.equal((await p.ap('done', 'Q-009')).code, 1);
  assert.match((await p.say('add', { title: 'x' })).text, /a title and a need/);
  assert.match((await p.say('add', { title: 'x', ned: 'y' })).text, /unknown field ned/);
  assert.match((await p.say('add', { title: 'x', need: 5 })).text, /need must be text/);
  assert.match((await p.ap('add')).text, /name a JSON file/);
  assert.match((await p.ap('add', 'missing.json')).text, /no file/);
});

test('text is taken from the file as it is; only the scratch file is removed, and only once used', async (t) => {
  const p = project(t);
  await p.ap('on');
  const need = 'Approve `git push origin main`, $(whoami) and "quotes"\nsecond line';
  await p.add('Shell text', { need });
  assert.equal(queue.readQueue(p.root).items[0].need, need);
  assert.equal(fs.existsSync(p.message()), false);
  await p.say('add', { title: 'no need' });
  assert.equal(fs.existsSync(p.message()), true, 'kept after an error');
  assert.equal(git(p.root, 'status', '--porcelain', '--', '.adf-autopilot'), '', 'git ignores it');
  const own = path.join(p.root, 'mine.json');
  fs.writeFileSync(own, JSON.stringify({ text: 'hi' }));
  assert.equal((await p.ap('note', 'mine.json')).code, 0);
  assert.equal(fs.existsSync(own), true);
});

test('an item too long for one message is refused, not kept unsendable', async (t) => {
  const p = project(t);
  await p.ap('on');
  const long = 'ế'.repeat(2900);
  assert.match((await p.add('x', { why: 'a'.repeat(3001) })).text, /why is longer than 3000/);
  assert.match((await p.add('t'.repeat(201))).text, /title is longer than 200/);
  assert.match((await p.add('x', { need: long, why: long, recommend: long, blocks: long })).text, /longer than 20000 bytes/);
  assert.match((await p.add('x', { need: '*'.repeat(3000), why: '*'.repeat(3000), recommend: '*'.repeat(3000) })).text, /longer than 20000 bytes/, 'measured as it is sent');
  assert.equal(queue.readQueue(p.root).items.length, 0);
  const open = Array.from({ length: 200 }, (_, i) => ({ id: `Q-${i}`, title: 'ế'.repeat(200) }));
  const text = render({ id: 'daily-1', kind: 'daily', text: long, created_at: new Date(NOON).toISOString(), ctx: { host: 'h' } }, { open, language: 'en' });
  assert.ok(Buffer.byteLength(text) < 32000);
});

test('a failed send is kept and sent later; a question is repeated once, a note never', async (t) => {
  const p = project(t);
  await p.ap('on');
  p.status = 'down';
  assert.match((await p.add('One')).text, /Q-001: failed \(network error\)/);
  p.status = 500;
  assert.match((await p.ap('flush')).text, /Q-001: failed \(HTTP 500\)/);
  p.status = 200;
  await p.say('note', { text: 'hello' });
  p.posts.length = 0;
  p.now += 24 * HOUR - 1;
  assert.match((await p.ap('flush')).text, /nothing to send/);
  p.now += 1;
  assert.match((await p.ap('flush')).text, /^Q-001 reminder: sent$/);
  p.now += 100 * HOUR;
  assert.match((await p.ap('flush')).text, /nothing to send/);
  assert.equal(p.posts.length, 1);
  await p.add('Two');
  p.set({ remindHours: null });
  p.now += 100 * HOUR;
  assert.match((await p.ap('flush')).text, /nothing to send/, 'reminders switched off');
});

test('without a webhook notes and summaries do not pile up; an unsent summary is replaced by the next', async (t) => {
  const p = project(t, { webhook: '' });
  await p.ap('on');
  assert.match((await p.say('note', { text: 'a' })).text, /not sent \(no webhook\)/);
  await p.say('daily', { text: 'b' });
  assert.match((await p.ap('list')).text, /no open items/);
  p.env.GOOGLE_CHAT_WEBHOOK_URL = HOOK;
  assert.match((await p.ap('flush')).text, /nothing to send/);
  p.status = 'down';
  await p.say('daily', { text: 'first' });
  await p.say('daily', { text: 'second' });
  p.status = 200;
  await p.ap('flush');
  assert.deepEqual(p.posts.map((x) => /first|second/.exec(x.text)?.[0]), ['second']);
});

test('without a webhook questions stay; the home .env is not used; another address is refused', async (t) => {
  const p = project(t, { webhook: '' });
  await p.ap('on');
  assert.match((await p.add('One')).text, /Q-001: not sent \(no webhook\)/);
  fs.mkdirSync(path.join(p.base, '.claude'));
  fs.writeFileSync(path.join(p.base, '.claude', '.env'), `GOOGLE_CHAT_WEBHOOK_URL=${HOOK}\n`);
  assert.match((await p.ap('flush')).text, /no webhook/);
  for (const url of ['https://example.com/v1?token=TOKENVALUE', 'http://chat.googleapis.com/v1', 'https://chat.googleapis.com.example.com/x', 'https://chat.googleapis.com@example.com/', 'nonsense']) {
    p.env.GOOGLE_CHAT_WEBHOOK_URL = url;
    const r = await p.ap('flush');
    assert.equal(r.code, 1, url);
    assert.match(r.text, /^kept, not sent: /);
    assert.ok(!r.text.includes(url), 'the value is not shown');
  }
  p.env.GOOGLE_CHAT_WEBHOOK_URL = HOOK;
  assert.match((await p.ap('flush')).text, /Q-001: sent/);
  assert.equal(p.posts[0].init.redirect, 'error');
  assert.equal(p.posts[0].url, HOOK);
});

test('the webhook never shows up in output or state', async (t) => {
  const p = project(t);
  let seen = (await p.ap('on')).text;
  for (const status of ['down', 500, 200]) { p.status = status; seen += (await p.add(`T ${status}`)).text; }
  for (const argv of [['status'], ['list', '--all']]) seen += (await p.ap(...argv)).text;
  for (const more of [{ need: `post to ${HOOK}` }, { link: HOOK }]) seen += (await p.add('x', more)).text;
  seen += (await p.say('note', { text: HOOK })).text;
  fs.unlinkSync(p.message());
  for (const f of fs.readdirSync(p.file(''))) seen += fs.readFileSync(p.file(f), 'utf8');
  assert.doesNotMatch(seen, /TOKENVALUE|spaces\/AAAA/);
  assert.doesNotMatch(seen + p.posts.map((x) => x.text).join(), /pw12345678/, 'nor the password in the remote');
});

test('text that looks like a secret is refused by rule name; ordinary links and paths pass', async (t) => {
  const p = project(t);
  await p.ap('on');
  const token = `ghp_${'a1B2'.repeat(10)}`;
  for (const [cmd, fields] of [['add', { title: 'x', need: `use ${token}` }], ['note', { text: `key ${token}` }], ['daily', { text: token }], ['add', { title: 'x', need: 'y', link: `https://x.example/?t=${token}` }]]) {
    const r = await p.say(cmd, fields);
    assert.equal(r.code, 1);
    assert.match(r.text, /looks like it holds a secret/);
    assert.ok(!r.text.includes(token));
  }
  assert.equal(p.posts.length, 0);
  const link = 'https://github.com/example-org/demo/actions/runs/20443322110/job/58741236541';
  assert.equal((await p.add('ok', { why: 'see /Users/someone/workspace/a-long-folder-name/with/more/parts', link })).code, 0);
  assert.ok(p.posts[0].text.includes(link));
  assert.equal((await p.add('bad link', { link: 'javascript:alert(1)' })).code, 1);
  git(p.root, 'checkout', '-q', '-b', `fix/${token}`);
  await p.add('masked branch');
  assert.match(p.posts.at(-1).text, /\(fix\/\[REDACTED:/);
  assert.ok(!p.posts.at(-1).text.includes(token));
  p.cwd = path.join(p.root, token);
  fs.mkdirSync(p.cwd);
  git(p.root, 'remote', 'set-url', 'origin', `https://github.com/example-org/${token}.git`);
  await p.add('masked folder and address');
  assert.ok(p.posts.at(-1).text.includes('masked folder and address'));
  assert.ok(!p.posts.at(-1).text.includes(token));
});

test('a message says where it comes from and how to answer, in the configured language', async (t) => {
  const p = project(t);
  const dir = path.join(p.base, 'claude', 'projects', 'x');
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 's1.jsonl'), ['{"type":"assistant","version":"9.9.9","message":{"model":"model-old"}}', '{"type":"assistant","version":"9.9.9","message":{"model":"model-new"}}', '{"type":"assistant","message":{"model":"<synthetic>"}}', 'cut off {'].join('\n'));
  await p.ap('on');
  await p.add('Pick', { why: 'W', recommend: 'R', blocks: 'B' });
  const { text } = p.posts[0];
  for (const part of ['[demo] Q-001: Pick', '*Needed from you:* choose A or B', '*Why:* W', '*Recommended:* R', '*Blocks:* B', '`Q-001 ok`', 'https://github.com/example-org/demo (main @ ', 'model-new, Claude Code 9.9.9', `cd ${p.root} && claude --resume s1`]) assert.ok(text.includes(part), `${part}\n${text}`);
  p.set({ language: 'Vietnamese' });
  await p.add('Chọn');
  assert.match(p.posts[1].text, /\*Cần bạn:\* choose A or B/);
  p.set({});
  fs.mkdirSync(path.join(p.root, '.claude', 'config'));
  fs.writeFileSync(path.join(p.root, '.claude', 'config', 'adf-config.json'), '{"locale":{"responseLanguage":"vi"}}');
  git(p.root, 'checkout', '-q', '--detach');
  p.session = 'no-transcript';
  await p.add('Chọn tiếp');
  assert.match(p.posts[2].text, /\*Cần bạn:\*[\s\S]*\(detached @ [\s\S]*không rõ, Claude Code không rõ/);
  assert.deepEqual(claudeFacts('missing', path.join(p.base, 'claude')), { model: '', version: '' });
});

test('Google Chat markup in item text is defused', () => {
  assert.doesNotMatch(plain('<users/all> <https://evil.example|here> *b* ~s~ `c` _i_'), /[<>*~`]|(^|\s)_|_(\s|$)/);
  assert.equal(plain('snake_case_name stays, 3 > 2'), 'snake_case_name stays, 3 › 2');
  assert.equal(plain('see https://x.example/_next/a_b_/c?d=~1 _now_'), 'see https://x.example/_next/a_b_/c?d=∼1 ‗now‗');
  const text = render({ id: 'Q-001', kind: 'question', title: '<users/all>', need: 'n', created_at: new Date(NOON).toISOString(), ctx: { host: 'h', user: 'u', root: '/a b/`x`', cwd: '/a', session: 's' } }, { open: [], language: 'en' });
  assert.ok(!text.includes('<users/all>'));
  assert.ok(text.includes("`cd '/a b/?x?' && claude --resume s`"));
});

test('a linked worktree uses the main queue and cannot switch autopilot on; a member repository keeps its own', async (t) => {
  const p = project(t);
  const wt = path.join(p.base, 'wt');
  git(p.root, 'worktree', 'add', '-q', '-b', 'feat/x', wt);
  p.cwd = wt;
  const refused = await p.ap('on');
  assert.equal(refused.code, 1);
  assert.ok(refused.text.includes(p.root));
  p.cwd = p.root;
  await p.ap('on');
  p.cwd = wt;
  assert.match((await p.add('From worktree')).text, /Q-001: sent/);
  assert.equal(queue.readQueue(p.root).items.length, 1);
  assert.equal(fs.existsSync(path.join(wt, '.claude')), false);
  assert.ok(p.posts[0].text.includes('(feat/x @ '));

  const member = path.join(p.root, 'services', 'api');
  fs.mkdirSync(path.join(member, '.claude'), { recursive: true });
  git(member, 'init', '-q');
  assert.deepEqual(store.findProject(path.join(member)), { root: member, linked: false });
  const bare = path.join(p.root, 'services', 'bare');
  fs.mkdirSync(bare);
  git(bare, 'init', '-q');
  git(bare, 'commit', '-q', '--allow-empty', '-m', 'first');
  const bareWt = path.join(p.base, 'bare-wt');
  git(bare, 'worktree', 'add', '-q', '-b', 'feat/y', bareWt);
  assert.deepEqual(store.findProject(bareWt), { root: p.root, linked: true }, 'a worktree of a member without .claude/ belongs to the workspace');
  fs.mkdirSync(path.join(p.root, 'pkg', '.claude'), { recursive: true });
  fs.mkdirSync(path.join(wt, 'pkg'));
  assert.equal(store.findProject(path.join(wt, 'pkg')).root, path.join(p.root, 'pkg'), 'an ignored .claude/ is found in the main worktree');
  const plainDir = path.join(p.root, 'services', 'web', 'src');
  fs.mkdirSync(plainDir, { recursive: true });
  assert.equal(store.findProject(plainDir).root, p.root);
  assert.throws(() => store.findProject(p.base, { home: p.base }), /no \.claude/, 'the home folder is not a project');
});

test('works in a folder without git', async (t) => {
  const p = project(t, { repo: false });
  await p.ap('on');
  assert.match((await p.add('One')).text, /sent/);
});

test('an item added while another is being sent is kept, and nothing is sent twice', async (t) => {
  const p = project(t);
  await p.ap('on');
  p.status = 500;
  await p.add('One');
  p.status = 200;
  const inner = [];
  const plainRequest = p.request;
  p.request = async (...a) => {
    p.request = plainRequest;
    inner.push(await p.add('Two'), await p.ap('done', 'Q-001'));
    return plainRequest(...a);
  };
  await p.ap('flush');
  assert.match(inner[0].text, /^Q-002 added\nQ-002: sent$/, 'the item in flight is left to its sender');
  const items = queue.readQueue(p.root).items;
  assert.deepEqual(items.map((i) => [i.id, i.status, Boolean(i.sent_at), i.sending_at]), [['Q-001', 'done', true, undefined], ['Q-002', 'open', true, undefined]]);
  assert.equal(p.posts.length, 3);
});

test('a claim left by a process that died expires', async (t) => {
  const p = project(t);
  await p.ap('on');
  p.status = 'down';
  await p.add('One');
  p.status = 200;
  store.update(p.root, 'queue', {}, (q) => { q.items[0].sending_at = new Date(p.now).toISOString(); });
  assert.match((await p.ap('flush')).text, /nothing to send/);
  p.now -= HOUR;
  assert.match((await p.ap('flush')).text, /Q-001: sent/, 'a claim from the future does not count');
  await p.add('Two');
  store.update(p.root, 'queue', {}, (q) => { delete q.items[1].sent_at; q.items[1].sending_at = new Date(p.now).toISOString(); });
  p.now += queue.CLAIM_MS;
  assert.match((await p.ap('flush')).text, /Q-002: sent/);
});

test('a held lock is an error, not an unlocked write; a broken queue is not overwritten, a broken loop holds back no question', async (t) => {
  const p = project(t);
  await p.ap('on');
  const lock = p.file('lock');
  fs.writeFileSync(lock, String(process.pid));
  fs.utimesSync(lock, new Date(Date.now() + HOUR), new Date(Date.now() + HOUR)); // never stale during the test
  const r = await p.add('One');
  assert.equal(r.code, 1);
  assert.match(r.text, /locked/);
  assert.equal(fs.existsSync(p.file('queue.json')), false);
  for (const argv of [['tick'], ['job'], ['created', 'pr', '1']]) assert.match((await p.ap(...argv)).text, /locked/, argv[0]);
  fs.unlinkSync(lock);
  fs.writeFileSync(p.file('queue.json'), '[]');
  assert.match((await p.add('One')).text, /queue\.json is not valid/);
  assert.equal(fs.readFileSync(p.file('queue.json'), 'utf8'), '[]');
  fs.unlinkSync(p.file('queue.json'));
  fs.writeFileSync(p.file('loop.json'), '[]');
  assert.match((await p.add('One')).text, /Q-001: sent/);
  assert.equal((await p.ap('next')).code, 1);
});

test('cleanup may touch only what autopilot made, and a branch only while nobody added to it', async (t) => {
  const p = project(t);
  await p.ap('on');
  const origin = path.join(p.base, 'origin.git');
  git(p.base, 'init', '-q', '--bare', origin);
  git(p.root, 'remote', 'set-url', 'origin', origin);
  git(p.root, 'push', '-q', 'origin', 'main');
  const mine = async (...a) => (await p.ap('mine', ...a)).code;
  const created = async (...a) => (await p.ap('created', ...a)).code;

  git(p.root, 'checkout', '-q', '-b', 'feat/mine');
  git(p.root, 'commit', '-q', '--allow-empty', '-m', 'work');
  assert.equal(await mine('branch', 'feat/mine'), 1, 'not recorded yet');
  assert.equal(await created('branch', 'feat/mine'), 0);
  assert.equal(await mine('branch', 'feat/mine'), 0, 'not pushed');
  git(p.root, 'push', '-q', 'origin', 'feat/mine');
  assert.equal(await mine('branch', 'feat/mine'), 0, 'pushed');

  const other = path.join(p.base, 'other');
  git(p.base, 'clone', '-q', '-b', 'feat/mine', origin, other);
  execFileSync('git', ['-C', other, '-c', 'user.name=o', '-c', 'user.email=other@example.com', 'commit', '-q', '--allow-empty', '-m', 'fix']);
  git(other, 'push', '-q', 'origin', 'feat/mine');
  assert.equal(await mine('branch', 'feat/mine'), 1, 'someone pushed to it');
  git(p.root, 'remote', 'rename', 'origin', 'github');
  assert.equal(await mine('branch', 'feat/mine'), 1, 'also with another remote name');
  git(p.root, 'remote', 'rename', 'github', 'origin');
  git(p.root, 'pull', '-q', 'origin', 'feat/mine');
  assert.match((await p.ap('created', 'branch', 'feat/mine')).text, /commits of someone else/);
  git(p.root, 'rebase', '-q', '--force-rebase', 'main');
  assert.match((await p.ap('created', 'branch', 'feat/mine')).text, /commits of someone else/, 'a rebase keeps the author');

  git(p.root, 'checkout', '-q', '-b', 'feat/two', 'main');
  assert.equal(await created('branch', 'feat/two'), 0);
  git(p.root, 'commit', '-q', '--allow-empty', '-m', 'more');
  assert.equal(await mine('branch', 'feat/two'), 1, 'moved since it was recorded');
  assert.equal(await created('branch', 'feat/two'), 0);
  git(p.root, 'remote', 'set-url', 'origin', path.join(p.base, 'gone.git'));
  assert.equal(await mine('branch', 'feat/two'), 1, 'the remote cannot be read');

  git(p.root, 'branch', 'release/1.0.0');
  for (const branch of ['main', 'release/1.0.0', 'no-such']) assert.equal(await created('branch', branch), 1, branch);
  assert.equal(await created('pr', '12'), 0);
  assert.equal(await mine('pr', '12'), 0);
  assert.equal(await mine('pr', '13'), 1);
  const wt = path.join(p.base, 'wt');
  git(p.root, 'worktree', 'add', '-q', '--detach', wt);
  assert.equal(await created('worktree', wt), 0);
  assert.equal(await mine('worktree', path.relative(p.root, wt)), 0);
  const member = path.join(p.root, 'services', 'b');
  fs.mkdirSync(member, { recursive: true });
  git(member, 'init', '-q');
  p.cwd = member;
  assert.equal(await mine('pr', '12'), 1, 'number 12 of another repository');
  p.cwd = p.root;
  git(p.root, 'worktree', 'remove', wt);
  assert.equal(await mine('worktree', wt), 1, 'gone');
  for (const folder of [p.root, other, path.join(p.base, 'nope')]) assert.equal(await created('worktree', folder), 1, folder);
  assert.equal(await created('database', 'x'), 1);
});

test('the real request: 200 is sent, a redirect is not followed, no failure names the address', async (t) => {
  const seen = [];
  const server = http.createServer((req, res) => {
    let body = '';
    req.on('data', (d) => { body += d; }).on('end', () => { seen.push([req.url, body]); res.writeHead(req.url === '/ok' ? 200 : 302, { location: '/ok' }).end(); });
  });
  await new Promise((resolve) => { server.listen(0, '127.0.0.1', resolve); });
  t.after(() => server.close());
  const base = `http://127.0.0.1:${server.address().port}`;
  assert.equal(await chat.post(`${base}/ok`, 'xin chào'), 'sent');
  assert.deepEqual(seen, [['/ok', '{"text":"xin chào"}']]);
  assert.equal(await chat.post(`${base}/moved`, 'x'), 'failed (network error)');
  assert.equal(seen.length, 2, 'the redirect target got nothing');
});

test('the webhook address is read from an env file whatever its quotes, comments and neighbours', () => {
  const N = chat.NAME;
  for (const [text, want] of [[`A=1\n${N}=x`, 'x'], [`${N}="a#b"\r\n`, 'a#b'], [`${N}='x'`, 'x'], [` ${N} = x # note`, 'x'], [`# ${N}=x`, ''], [`MY_${N}=x`, ''], [`${N}=x\n${N}=y`, 'y'], [`${N}=`, ''], ['', '']]) {
    assert.equal(chat.valueIn(text), want, text);
  }
});
