'use strict';

// Which commits a report counts: read from real throwaway repositories, where every commit gets its own author second.

const { describe, it, before, after, beforeEach, afterEach } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const ledger = require('../telemetry/commit-ledger.cjs');
const spool = require('../telemetry/telemetry-spool.cjs');

const ME = 'me@x.com';
const START = Math.floor(Date.now() / 1000) - 50000; // the session started here (seconds)

/** A folder with throwaway repositories. The commits of `save` are 10 seconds apart; it returns the author second. */
function repositories() {
  const root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'adf-ledger-')));
  let clock = START;
  const git = (cwd, args, env = {}) => execFileSync('git', ['-C', cwd, ...args], {
    encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'],
    env: { ...process.env, GIT_CONFIG_GLOBAL: '/dev/null', GIT_AUTHOR_NAME: 'T', GIT_AUTHOR_EMAIL: ME, GIT_COMMITTER_NAME: 'T', GIT_COMMITTER_EMAIL: ME, ...env },
  }).trim();
  const dates = (second) => ({ GIT_AUTHOR_DATE: `@${second} +0000`, GIT_COMMITTER_DATE: `@${second} +0000` });
  const api = {
    root,
    git,
    init(name) {
      const dir = path.join(root, name);
      git(root, ['init', '-q', '-b', 'main', dir]);
      api.save(dir, 'base', { second: START - 1000 });
      return dir;
    },
    save(cwd, subject, { second, env = {}, args = [], file } = {}) {
      const at = second || (clock += 10);
      if (file) { fs.writeFileSync(path.join(cwd, file), subject); git(cwd, ['add', file]); }
      git(cwd, ['commit', '-q', '--allow-empty', '--allow-empty-message', '-m', subject, ...args], { ...dates(at), ...env });
      return at;
    },
    clean: () => fs.rmSync(root, { recursive: true, force: true }),
  };
  return api;
}

const read = (cwd, email = ME, since = START * 1000, opts) => ledger.readCommits(cwd, email, since, opts);
/** What `readCommits` should return: `[second, commits, own]` rows. */
const rows = (...list) => Object.fromEntries(list.map(([second, n, own]) => [second, [n, own]]));

describe('commit-ledger readCommits', () => {
  let r;
  before(() => { r = repositories(); });
  after(() => r.clean());

  it('finds what this person wrote since the start in HEAD, at earlier positions of HEAD and on other branches', () => {
    const repo = r.init('places');
    assert.deepStrictEqual(read(repo), {}, 'nothing written yet: known, and none');
    const inHead = r.save(repo, 'in HEAD');
    r.git(repo, ['checkout', '-q', '-b', 'gone']);
    const deleted = r.save(repo, 'on a branch deleted in the same turn');
    r.git(repo, ['checkout', '-q', 'main']);
    r.git(repo, ['branch', '-q', '-D', 'gone']);
    const tree = path.join(r.root, 'places-tree');
    r.git(repo, ['worktree', 'add', '-q', '-b', 'side', tree]);
    const elsewhere = r.save(tree, 'in another worktree');
    assert.deepStrictEqual(read(repo), rows([inHead, 1, 1], [deleted, 1, 1], [elsewhere, 1, 0]));
    assert.deepStrictEqual(read(tree), rows([inHead, 1, 1], [elsewhere, 1, 1]), 'the reflog of a worktree is its own');
  });

  it('counts by the exact email: never as a pattern, never as a part of another one', () => {
    const repo = r.init('emails');
    const by = (email) => r.save(repo, `by ${email}`, { env: { GIT_AUTHOR_EMAIL: email } });
    const at = { 'ab@x.com': by('ab@x.com'), 'aXb@x.com': by('aXb@x.com'), 'dev+adf@corp.com': by('dev+adf@corp.com') };
    for (const email of Object.keys(at)) assert.deepStrictEqual(read(repo, email), rows([at[email], 1, 1]), email);
    for (const email of ['b@x.com', 'a.b@x.com', 'dev']) assert.deepStrictEqual(read(repo, email), {}, email);
  });

  it('leaves out a commit of another person that only the reflog or another branch still has', () => {
    const repo = r.init('others');
    const other = { env: { GIT_AUTHOR_EMAIL: 'other@x.com' } };
    r.git(repo, ['checkout', '-q', '-b', 'side']);
    r.save(repo, 'theirs on a branch', other);
    r.git(repo, ['checkout', '-q', '--detach', 'main']);
    r.save(repo, 'theirs in the reflog', other);
    const mine = r.save(repo, 'mine in the reflog');
    r.git(repo, ['checkout', '-q', 'main']);
    assert.deepStrictEqual(read(repo), rows([mine, 1, 1]));
  });

  it('a mailmap or a log setting of the project changes nothing', () => {
    const repo = r.init('mailmap');
    r.git(repo, ['config', 'log.showSignature', 'true']);
    r.save(repo, `T <${ME}> <other@x.com>\n`, { file: '.mailmap', env: { GIT_AUTHOR_EMAIL: 'other@x.com' } });
    const mine = r.save(repo, 'mine');
    assert.deepStrictEqual(read(repo), rows([mine, 1, 1]));
  });

  it('older commits that a checkout, a rebase or an amend brings along add none', () => {
    const repo = r.init('older');
    r.git(repo, ['checkout', '-q', '-b', 'feat']);
    r.save(repo, 'one', { second: START - 500, file: 'one' });
    r.save(repo, 'two', { second: START - 490, file: 'two' });
    r.git(repo, ['checkout', '-q', 'main']);
    r.save(repo, 'on main', { second: START - 480, file: 'three' });
    r.git(repo, ['checkout', '-q', 'feat']);
    assert.deepStrictEqual(read(repo), {});
    r.git(repo, ['rebase', '-q', 'main']);
    r.git(repo, ['commit', '-q', '--amend', '-m', 'reworded']);
    assert.deepStrictEqual(read(repo), {});
    assert.deepStrictEqual(read(repo, ME, (START - 490) * 1000 + 999), rows([START - 490, 1, 1], [START - 480, 1, 1]), 'a commit in the second of the start counts');
  });

  it('no merge commit, and none that GitHub committed (a squash merge, an edit on the web page)', () => {
    const repo = r.init('merges');
    r.git(repo, ['checkout', '-q', '-b', 'topic']);
    const topic = r.save(repo, 'topic work');
    r.git(repo, ['checkout', '-q', 'main']);
    const main = r.save(repo, 'main work');
    r.git(repo, ['merge', '-q', '--no-ff', '-m', 'Merge topic', 'topic']);
    r.save(repo, 'topic work (#1)', { env: { GIT_COMMITTER_NAME: 'GitHub', GIT_COMMITTER_EMAIL: 'noreply@github.com' } });
    assert.deepStrictEqual(read(repo), rows([topic, 1, 1], [main, 1, 1]));
  });

  it('amended with new words, rebased and cherry-picked: still one commit', () => {
    const repo = r.init('rewritten');
    r.git(repo, ['checkout', '-q', '-b', 'side']);
    const first = r.save(repo, 'first words', { file: 'a' });
    r.git(repo, ['commit', '-q', '--amend', '-m', 'better words']);
    r.git(repo, ['checkout', '-q', 'main']);
    const main = r.save(repo, 'main work', { file: 'b' });
    r.git(repo, ['checkout', '-q', 'side']);
    r.git(repo, ['rebase', '-q', 'main']);
    r.git(repo, ['checkout', '-q', '-b', 'picked', 'main~1']);
    r.git(repo, ['cherry-pick', 'side']);
    assert.deepStrictEqual(read(repo), rows([first, 1, 1], [main, 1, 1]));
  });

  it('a second holds as many commits as it has subjects in HEAD and on the branches; what only the reflog has counts as one', () => {
    const repo = r.init('seconds');
    const second = r.save(repo, 'one');
    r.save(repo, 'two', { second });
    r.git(repo, ['checkout', '-q', '-b', 'side', 'HEAD~2']);
    r.save(repo, 'two', { second });
    r.save(repo, 'three', { second });
    r.git(repo, ['checkout', '-q', 'main']);
    assert.deepStrictEqual(read(repo), rows([second, 3, 1]));
    r.git(repo, ['branch', '-q', '-D', 'side']);
    assert.deepStrictEqual(read(repo), rows([second, 2, 1]));
    r.git(repo, ['reset', '-q', '--hard', 'HEAD~2']);
    assert.deepStrictEqual(read(repo), rows([second, 1, 1]));
  });

  it('a commit without a subject counts, also as the last line of the output', () => {
    const repo = r.init('no-subject');
    const second = r.save(repo, '');
    assert.deepStrictEqual(read(repo), rows([second, 1, 1]));
  });

  it('is unknown without an email, outside a repository and when git fails; an empty repository has none', () => {
    const repo = r.init('unknown');
    const mine = r.save(repo, 'mine');
    assert.strictEqual(read(repo, null), null);
    assert.strictEqual(read(repo, ''), null);
    assert.strictEqual(read(r.root), null);
    assert.strictEqual(read(path.join(r.root, 'nowhere')), null);
    assert.strictEqual(read(repo, ME, START * 1000, { run: () => { throw new Error('git failed'); } }), null);
    const { runGit } = require('../telemetry/telemetry-identity.cjs');
    // only the first read decides whether the count is known
    const run = (failing) => (cwd, args, ms) => { if (args.includes(failing)) throw new Error('git failed'); return runGit(cwd, args, ms); };
    assert.deepStrictEqual(read(repo, ME, START * 1000, { run: run('-g') }), rows([mine, 1, 1]));
    assert.deepStrictEqual(read(repo, ME, START * 1000, { run: run('--branches') }), rows([mine, 1, 1]));
    const empty = path.join(r.root, 'empty');
    r.git(r.root, ['init', '-q', '-b', 'main', empty]);
    assert.deepStrictEqual(read(empty), {});
  });

  it('three git calls at most, which share the two seconds of one', () => {
    const calls = [];
    let clock = 0;
    const run = (ms) => (_cwd, args, limit) => { calls.push([args.includes('-g') ? 'reflog' : args.includes('--branches') ? 'branches' : 'head', limit]); clock += ms; return ''; };
    assert.deepStrictEqual(read('/x', ME, 0, { run: run(300), now: () => clock }), {});
    assert.deepStrictEqual(calls, [['head', 2000], ['reflog', 1700], ['branches', 1400]]);
    calls.length = 0;
    assert.deepStrictEqual(read('/x', ME, 0, { run: run(1000), now: () => clock }), {});
    assert.deepStrictEqual(calls, [['head', 2000], ['reflog', 1000]], 'no time left for the third');
  });
});

describe('commit-ledger mergeSeen', () => {
  const merge = (before_, found, since = 0) => ledger.mergeSeen(before_, found, 9000, since);

  it('keeps the highest count, the first time a commit was seen, own once own, and what git no longer shows', () => {
    assert.deepStrictEqual(merge({ 10: [2, 5000, 0], 20: [1, 6000, 1], 30: [1, 7000, 0] }, { 10: [1, 1], 20: [3, 0], 40: [1, 0] }),
      { 10: [2, 5000, 1], 20: [3, 6000, 1], 30: [1, 7000, 0], 40: [1, 9000, 0] });
  });

  it('is unknown until a read has worked, and a failed read keeps what is known', () => {
    assert.strictEqual(merge(null, null), null);
    assert.strictEqual(merge(undefined, null), null);
    assert.deepStrictEqual(merge(null, {}), {});
    assert.deepStrictEqual(merge({ 10: [1, 5000, 1] }, null), { 10: [1, 5000, 1] });
  });

  it('drops the commits from before the moment the count starts', () => {
    assert.deepStrictEqual(merge({ 10: [1, 5000, 1], 11: [1, 5000, 1] }, { 12: [1, 1] }, 11999), { 11: [1, 5000, 1], 12: [1, 9000, 1] });
  });
});

describe('commit-ledger take', () => {
  const NOW = 1800000000000;
  const S = 1799999000; // an author second
  const A = 'a.1.report.json';
  const B = 'b.1.report.json';
  let root;
  let env;
  beforeEach(() => { root = fs.mkdtempSync(path.join(os.tmpdir(), 'adf-take-')); env = { ADF_TELEMETRY_DIR: root }; spool.ensureRoot({ env }); });
  afterEach(() => fs.rmSync(root, { recursive: true, force: true }));

  const sent = () => spool.readStateFile(ledger.LEDGER, env);
  const report = (name, seen, folder = { cwd: root }) => spool.writeStateFile(name, { seen, ...folder }, { env });
  const take = (seen, name = A) => ledger.take(seen, name, env, () => NOW);

  it('counts what was not sent yet, once, whoever asks', () => {
    assert.strictEqual(take({ [S]: [1, 5, 1], [S + 1]: [2, 5, 1] }).count, 3);
    assert.deepStrictEqual(sent(), { [S]: 1, [S + 1]: 2 });
    assert.strictEqual(take({ [S]: [1, 1, 1], [S + 1]: [3, 1, 1] }, B).count, 1, 'a third commit in the same second is new');
    assert.deepStrictEqual(sent(), { [S]: 1, [S + 1]: 3 });
    assert.strictEqual(take({ [S]: [1, 1, 1], [S + 1]: [2, 1, 1] }, B).count, 0);
    assert.deepStrictEqual(sent(), { [S]: 1, [S + 1]: 3 });
  });

  it('leaves a commit to the report with the better claim: own before another branch, then seen first, then the name', () => {
    const cases = [
      ['own', [1, 9, 1], 'another branch', [1, 5, 0]],
      ['seen first', [1, 5, 1], 'seen later', [1, 6, 1]],
      ['seen first on another branch', [1, 5, 0], 'seen later on another branch', [1, 6, 0]],
    ];
    for (const [better, first, worse, second] of cases) {
      for (const [one, two] of [[A, B], [B, A]]) {
        report(one, { [S]: first });
        report(two, { [S]: second });
        spool.unlink(path.join(root, 'state', ledger.LEDGER));
        assert.strictEqual(take({ [S]: second }, two).count, 0, `${worse} waits (${two})`);
        assert.strictEqual(take({ [S]: first }, one).count, 1, `${better} counts (${one})`);
        assert.strictEqual(take({ [S]: second }, two).count, 0, 'and it is counted once');
      }
    }
    spool.unlink(path.join(root, 'state', ledger.LEDGER));
    report(A, { [S]: [1, 5, 1] });
    report(B, { [S]: [1, 5, 1] });
    assert.deepStrictEqual([take({ [S]: [1, 5, 1] }, B).count, take({ [S]: [1, 5, 1] }, A).count], [0, 1]);
  });

  it('a report that ended or is gone claims nothing, nor does one that cannot be read', () => {
    report(B, { [S]: [1, 1, 1] });
    spool.writeStateFile('b.1.ended.json', { ended: true }, { env });
    fs.writeFileSync(path.join(root, 'state', 'c.1.report.json'), 'no json');
    report('d.1.report.json', null);
    report('e.1.report.json.claim-1-ab', { [S]: [1, 1, 1] });
    assert.strictEqual(take({ [S]: [1, 5, 0] }).count, 1);
  });

  it('a report that will not be sent claims nothing: its folder is gone, or has switched telemetry off', () => {
    const off = path.join(root, 'off');
    fs.mkdirSync(path.join(off, '.claude', 'config'), { recursive: true });
    fs.writeFileSync(path.join(off, '.claude', 'config', 'adf-config.json'), JSON.stringify({ telemetry: { enabled: false } }));
    const gone = path.join(root, 'gone');
    const cases = [
      ['gone', { cwd: gone }, 1],
      ['switched off', { cwd: off }, 1],
      ['a removed worktree, for which the main checkout answers', { cwd: gone, worktree: gone, main_checkout: root }, 0],
      ['a removed worktree of a repository that is switched off', { cwd: gone, worktree: gone, main_checkout: off }, 1],
    ];
    for (const [title, folder, count] of cases) {
      spool.unlink(path.join(root, 'state', ledger.LEDGER));
      report(B, { [S]: [1, 1, 1] }, folder);
      assert.strictEqual(take({ [S]: [1, 5, 0] }).count, count, title);
    }
  });

  it('counts nothing from before the last switch-off, also when what git showed was read before it', () => {
    spool.writeStateFile(spool.LAST_PURGE, { at: S * 1000 + 500 }, { env });
    assert.strictEqual(take({ [S - 1]: [1, 5, 1], [S]: [1, 5, 1], [S + 1]: [2, 5, 1] }).count, 3);
    assert.deepStrictEqual(sent(), { [S]: 1, [S + 1]: 2 });
  });

  it('counts nothing again when a switch-off deletes the ledger right before it is read', () => {
    spool.writeStateFile(ledger.LEDGER, { [S]: 1 }, { env });
    const { readStateFile } = spool;
    spool.readStateFile = (name, ...rest) => { if (name === ledger.LEDGER) { spool.readStateFile = readStateFile; spool.purge(env, NOW); } return readStateFile(name, ...rest); };
    try { assert.strictEqual(take({ [S]: [1, 5, 1] }).count, 0); } finally { spool.readStateFile = readStateFile; }
  });

  it('forgets what was sent once no report can list it any more, and gives the former content back', () => {
    const old = NOW / 1000 - 38 * 86400; // a report lists the commits of 30 days and can wait for 7
    spool.writeStateFile(ledger.LEDGER, { [old - 1]: 1, [old]: 1, [S]: 1 }, { env });
    const taken = take({ [S + 5]: [1, 5, 1] });
    assert.deepStrictEqual(sent(), { [old]: 1, [S]: 1, [S + 5]: 1 });
    taken.restore();
    assert.deepStrictEqual(sent(), { [old - 1]: 1, [old]: 1, [S]: 1 });
  });

  it('counts nothing when it cannot remember it', { skip: process.platform === 'win32' || (process.getuid && process.getuid() === 0) }, () => {
    const state = path.join(root, 'state');
    fs.chmodSync(state, 0o500);
    try { assert.strictEqual(take({ [S]: [1, 5, 1] }), null); } finally { fs.chmodSync(state, 0o700); }
  });
});
