'use strict';

// A session that runs for days sends what it did on each day, and every commit is sent once from a computer, whatever session saw it.

const { describe, it } = require('node:test');
const assert = require('node:assert');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { world, clock, last, spool, facts, telemetry, ledger, A, B, C, LINK, DAY } = require('../lib/__tests__/fixtures/telemetry-transcripts/session-world.cjs');
const identity = require('../lib/telemetry/telemetry-identity.cjs');
const { transcriptStep } = require('../lib/telemetry/transcript-step.cjs');
const { enabledEmitter } = require('../telemetry-emit.cjs');

describe('a session that runs for days', () => {
  it('sends the work of each day with the first turn of a later one, dated at the last turn of that day', () => {
    const w = world();
    clock.at(1, 8); w.start(A); w.commit(2); w.link(A, LINK(1));
    clock.at(1, 10); w.stop(A);
    const [report] = w.files('report').map(w.read);
    w.edit(w.files('report')[0], (r) => ({ ...r, adf_version: '1.58.9', harness_version: '2.0.0', actor: { ...r.actor, host: 'day-one-host' } }));
    clock.at(2, 9); w.commit(1); w.link(A, LINK(1), LINK(2)); w.stop(A);
    const [part, more] = w.ends();
    assert.strictEqual(more, undefined, 'the work of the second day waits for its own end');
    assert.deepStrictEqual(part.attrs, { duration_s: Math.round((report.at - report.started_at) / 100) / 10, pr_links: [LINK(1)], events_dropped: 0, part: true, new_commits: 2 });
    assert.deepStrictEqual([part['session.id'], part.ts, part['adf.version'], part['harness.version'], part.actor.host], [A, new Date(report.at).toISOString(), '1.58.9', '2.0.0', 'day-one-host']);
    clock.at(3, 9); w.commit(3); w.stop(A); w.end(A, { reason: 'other' });
    assert.deepStrictEqual(w.told(A), ['day 1 part 2', 'day 2 part 1', 'day 3 end 3']);
    const end = w.ends(A)[2];
    assert.deepStrictEqual([end.attrs.reason, end.attrs.part, end.attrs.recovered, end.attrs.commits, end.attrs.pr_links], ['other', undefined, undefined, undefined, []]);
    assert.deepStrictEqual([w.files('report'), w.files('ended').length], [[], 1]);
    w.check();
  });

  it('that ends on a later day without another turn sends the part first', () => {
    const w = world();
    clock.at(1, 8); w.start(A); w.commit(2); w.stop(A);
    clock.at(2, 9); w.commit(1); w.end(A);
    assert.deepStrictEqual(w.told(A), ['day 1 part 2', 'day 2 end 1']);
    w.check();
  });

  it('one day is one end; a day ends at midnight UTC', () => {
    const w = world();
    clock.at(1, 0.01); w.start(A); w.commit(1); w.stop(A);
    clock.at(1, 23.9); w.commit(1); w.stop(A);
    assert.deepStrictEqual(w.told(A), []);
    clock.at(2, 0.01); w.stop(A); w.stop(A); w.end(A);
    assert.deepStrictEqual(w.told(A), ['day 1 part 2', 'day 2 end 0']);
    w.check();
  });

  it('a compact does not divide it, a clear ends it', () => {
    const w = world();
    clock.at(1, 8); w.start(A); w.commit(2); w.stop(A); w.start(A, 'compact'); w.commit(1); w.stop(A);
    clock.at(2, 9); w.start(A, 'compact'); w.commit(1); w.stop(A); w.end(A, { reason: 'clear' });
    w.start(B, 'clear'); w.commit(1); w.stop(B); w.end(B);
    assert.deepStrictEqual([w.told(A), w.told(B)], [['day 1 part 3', 'day 2 end 1'], ['day 2 end 1']]);
    w.check();
  });

  it('two Stops at once send one part, and a Stop next to the end counts nothing again', () => {
    const w = world();
    clock.at(1, 8); w.start(A); w.commit(2); w.stop(A);
    clock.at(2, 9); w.commit(1);
    const state = w.t.state(A);
    // the second Stop runs while the first one writes the part: the report is claimed and the commit lock is taken
    const during = (name, attrs, ctx) => { w.env.ADF_TELEMETRY_LOCK_TIMEOUT_MS = '1'; w.stop(A); delete w.env.ADF_TELEMETRY_LOCK_TIMEOUT_MS; return telemetry.record(name, attrs, ctx); };
    last.sendDue(A, state, w.env, { record: during });
    last.save(state, w.t.project, w.env, last.look(A, state, w.t.project, w.env));
    clock.at(2, 10); w.end(A);
    last.save(state, w.t.project, w.env, last.look(A, state, w.t.project, w.env));
    assert.deepStrictEqual(w.told(A), ['day 1 part 2', 'day 2 end 1']);
    clock.at(4, 9); w.start(B);
    assert.strictEqual(w.ends(A).length, 2);
    w.check();
  });

  it('keeps a commit that was seen once, whatever happens to it: amended, rebased, picked, its branch deleted', () => {
    const w = world();
    const { git, t: { project } } = w;
    clock.at(1, 8); w.start(A); w.commit(2); w.stop(A);
    clock.go(60000); git(project, ['commit', '-q', '--amend', '--allow-empty', '-m', 'new words']); w.stop(A);
    clock.at(2, 9); git(project, ['checkout', '-q', '-b', 'side', 'HEAD~2']); w.commit(1);
    git(project, ['rebase', '-q', '--keep-empty', 'main']); git(project, ['checkout', '-q', 'main']); git(project, ['cherry-pick', '--allow-empty', 'side']); w.stop(A);
    git(project, ['reset', '-q', '--hard', 'HEAD~1']); git(project, ['branch', '-q', '-D', 'side']); git(project, ['reflog', 'expire', '--expire=now', '--all']);
    clock.at(3, 9); w.stop(A); w.end(A);
    assert.deepStrictEqual(w.told(A), ['day 1 part 2', 'day 2 part 1', 'day 3 end 0']);
    w.check();
  });

  it('open for weeks, then silent for some days: its oldest commits are not sent again although another session went on meanwhile', () => {
    const w = world();
    clock.at(1, 8); w.start(A); w.commit(2); w.stop(A);
    for (const day of [2, 30]) { clock.at(day, 9); w.stop(A); } // on day 30 the report still lists the commits of day 1
    w.start(B);
    clock.at(33, 9); w.commit(1); w.stop(B);
    clock.at(34, 9); w.stop(B); // the list of commits sent is written, and shortened
    clock.at(34, 10); w.stop(A); w.end(A); w.end(B);
    assert.deepStrictEqual([w.told(A), w.told(B)], [['day 1 part 2', 'day 2 part 0', 'day 30 part 0', 'day 34 end 0'], ['day 33 part 1', 'day 34 end 0']]);
    w.check();
  });

  it('commits of a turn in which git failed come with the next part', () => {
    const w = world();
    clock.at(1, 8); w.start(A); w.commit(1); w.stop(A); w.commit(2);
    const { runGit } = identity;
    identity.runGit = () => { throw new Error('git failed'); };
    try { w.stop(A); } finally { identity.runGit = runGit; }
    clock.at(2, 9); w.commit(1); w.stop(A);
    clock.at(3, 9); w.stop(A); w.end(A);
    assert.deepStrictEqual(w.told(A), ['day 1 part 1', 'day 2 part 3', 'day 3 end 0']);
    w.check();
  });

  it('without a git email the count is unknown, never 0', () => {
    const w = world();
    clock.at(1, 8); w.start(A); w.edit(`${A}.json`, (s) => ({ ...s, actor: { ...s.actor, email: null } })); w.commit(2); w.stop(A);
    clock.at(2, 9); w.stop(A); w.end(A);
    assert.deepStrictEqual(w.told(A), ['day 1 part ?', 'day 2 end ?']);
    assert.ok(w.ends().every((e) => !('new_commits' in e.attrs)));
  });

  for (const startedIn of ['the worktree', 'the main checkout']) {
    it(`whose worktree is removed before the part goes, started in ${startedIn}: sent for the repository`, () => {
      const w = world();
      const tree = w.worktree('tree');
      clock.at(1, 8); w.start(A, 'startup', startedIn === 'the worktree' ? { cwd: tree } : {}); w.commit(2, tree); w.stop(A, { cwd: tree });
      w.git(w.t.project, ['worktree', 'remove', '--force', tree]);
      clock.at(2, 9); w.commit(1); w.stop(A); w.end(A);
      assert.deepStrictEqual(w.told(A), ['day 1 part 2', 'day 2 end 1']);
      assert.ok(w.ends().every((e) => e['project.id'] === 'https://github.com/example-org/example-repo'));
      w.check();
    });
  }

  it('a part whose folder switched telemetry off is dropped and counted, and the count goes on after it', () => {
    const w = world();
    const other = w.repository('other');
    clock.at(1, 8); w.start(A); w.commit(2, other); w.stop(A, { cwd: other });
    fs.mkdirSync(path.join(other, '.claude', 'config'), { recursive: true });
    fs.writeFileSync(path.join(other, '.claude', 'config', 'adf-config.json'), JSON.stringify({ telemetry: { enabled: false } }));
    clock.at(2, 9); w.commit(1); w.stop(A); w.end(A);
    assert.deepStrictEqual(w.told(A), ['day 2 end 1']);
    assert.strictEqual(w.ends(A)[0].attrs.events_dropped, 1);
    w.check({ lost: [1, 2] });
  });
});

describe('sessions side by side', () => {
  it('in one folder: the one that finishes a turn first gets the commit, nobody gets it twice', () => {
    const w = world();
    clock.at(1, 8); w.start(A); w.start(B); w.commit(2); w.stop(B); clock.go(1000); w.stop(A);
    clock.at(2, 9); w.commit(1); w.stop(A); clock.go(1000); w.stop(B);
    clock.at(3, 9); w.stop(B); w.stop(A); w.end(B); w.end(A);
    assert.deepStrictEqual([w.told(A), w.told(B)], [['day 1 part 0', 'day 2 part 1', 'day 3 end 0'], ['day 1 part 2', 'day 2 part 0', 'day 3 end 0']]);
    w.check();
  });

  it('in two worktrees: each gets its own commits, also when the other one saw them first or sends first', () => {
    const w = world();
    const tree = w.worktree('tree');
    clock.at(1, 8); w.start(A); w.start(B, 'startup', { cwd: tree }); w.commit(2, tree); w.commit(1); w.stop(A); clock.go(1000); w.stop(B, { cwd: tree });
    clock.at(2, 9); w.commit(1, tree); w.stop(A); w.stop(B, { cwd: tree });
    clock.at(3, 9); w.end(A); w.end(B, { cwd: tree });
    assert.deepStrictEqual([w.told(A), w.told(B)], [['day 1 part 1', 'day 2 part 0', 'day 3 end 0'], ['day 1 part 2', 'day 2 part 1', 'day 3 end 0']]);
    w.check();
  });

  it('in two worktrees: the commits of a turn that still runs go to the session that sends first; each counts once, not where it was made', () => {
    const w = world();
    const tree = w.worktree('tree');
    clock.at(1, 8); w.start(A); w.start(B, 'startup', { cwd: tree }); w.commit(3, tree); w.stop(A); w.end(A);
    w.commit(1, tree); w.stop(B, { cwd: tree }); w.end(B, { cwd: tree });
    assert.deepStrictEqual([w.told(A), w.told(B)], [['day 1 end 3'], ['day 1 end 1']]);
    w.check();
  });

  it('in a clone that is deleted together with its session: the commits go to the session that has pulled them', () => {
    const w = world();
    const clone = w.clone('clone');
    clock.at(1, 8); w.start(A); w.start(B, 'startup', { cwd: clone }); w.commit(2, clone); w.stop(B, { cwd: clone }); clock.go(1000);
    w.git(w.t.project, ['pull', '-q', '--ff-only', clone, 'main']); w.stop(A);
    fs.rmSync(clone, { recursive: true, force: true });
    clock.at(1, 10); w.end(A);
    assert.deepStrictEqual(w.told(A), ['day 1 end 2']);
    w.check();
  });

  it('in two clones: a commit that one pulls from the other counts once', () => {
    const w = world();
    const clone = w.clone('clone');
    clock.at(1, 8); w.start(A); w.start(B, 'startup', { cwd: clone }); w.commit(2, clone); w.stop(B, { cwd: clone }); clock.go(1000);
    w.git(w.t.project, ['pull', '-q', '--ff-only', clone, 'main']); w.commit(1); w.stop(A);
    clock.at(2, 9); w.stop(A); w.stop(B, { cwd: clone }); w.end(B, { cwd: clone }); w.end(A);
    assert.deepStrictEqual([w.told(A), w.told(B)], [['day 1 part 1', 'day 2 end 0'], ['day 1 part 2', 'day 2 end 0']]);
    w.check();
  });

  it('a session in which the model was never asked takes no commits of the one next to it', () => {
    const w = world();
    clock.at(1, 8); w.start(A); w.start(B); w.commit(2); w.end(B); w.stop(A);
    clock.at(2, 9); w.end(A);
    assert.deepStrictEqual([w.told(B), w.told(A)], [['day 1 end 0'], ['day 1 part 2', 'day 2 end 0']]);
    w.check();
  });

  it('one that was asked counts at its end without a Stop, also when a compact came after the read, and when the transcript was not read', () => {
    const w = world();
    const step = () => transcriptStep({ session_id: A, cwd: w.t.project, transcript_path: path.join(w.t.root, `${A}.jsonl`) }, enabledEmitter(telemetry), facts, spool, w.env, { final: false });
    clock.at(1, 8); w.start(A); w.ask(A); w.commit(2);
    step(); // a Stop that was killed after its read
    clock.go(60000); w.start(A, 'compact'); w.end(A);
    assert.deepStrictEqual(w.told(A), ['day 1 end 2']);
    clock.at(1, 9); w.whileLocked(() => w.start(A, 'resume'), A); w.commit(1); w.end(A);
    clock.at(1, 10); w.start(A, 'resume'); w.commit(1); w.end(A);
    assert.deepStrictEqual(w.told(A), ['day 1 end 2', 'day 1 end 0', 'day 1 end 0'], 'a request of the segment before does not count for the resumed one');
    w.start(B); w.ask(B); w.commit(1);
    w.whileLocked(() => w.end(B), B);
    assert.deepStrictEqual([w.told(B), w.ends(B)[0].attrs.transcript_unread], [['day 1 end 1'], true]);
    w.check({ lost: [3, 4] });
  });
});

describe('a killed session', () => {
  it('after a part: the rest is recovered by the next start, or sent when it is resumed', () => {
    for (const resumed of [false, true]) {
      const w = world();
      clock.at(1, 8); w.start(A); w.commit(2); w.stop(A);
      clock.at(2, 9); w.commit(1); w.stop(A);
      clock.at(3, 10); w.start(resumed ? A : B, resumed ? 'resume' : 'startup');
      assert.deepStrictEqual(w.told(A), ['day 1 part 2', 'day 2 recovered 1']);
      if (resumed) { w.commit(1); w.stop(A); w.end(A); assert.deepStrictEqual(w.told(A)[2], 'day 3 end 1'); }
      w.check();
    }
  });

  it('that was only silent goes on: each commit and link once', () => {
    const w = world();
    clock.at(1, 8); w.start(A); w.commit(2); w.link(A, LINK(1)); w.stop(A);
    clock.at(3, 9); w.start(B); w.stop(B);
    clock.at(3, 10); w.commit(2); w.link(A, LINK(1), LINK(2)); w.stop(A);
    clock.at(4, 9); w.stop(A); w.end(A); w.end(B);
    assert.deepStrictEqual(w.told(A), ['day 1 recovered 2', 'day 3 part 2', 'day 4 end 0']);
    w.check();
  });
});

describe('the commit lock', () => {
  it('git never runs while it is held', () => {
    const w = world();
    clock.at(1, 8); w.start(A); w.commit(2); w.stop(A);
    const { runGit } = identity;
    const seen = [];
    identity.runGit = (...args) => { seen.push(fs.readdirSync(path.join(w.t.dirs.spool, 'lock'))); return runGit(...args); };
    try { clock.at(2, 9); w.stop(A); w.end(A); } finally { identity.runGit = runGit; }
    assert.deepStrictEqual(seen, [[], [], [], [], [], []], 'three calls for the Stop, three for the end');
    assert.deepStrictEqual(fs.readdirSync(path.join(w.t.dirs.spool, 'lock')), []);
  });

  it('busy when a part is due: it goes with the next one, a day later', () => {
    const w = world();
    clock.at(1, 8); w.start(A); w.commit(2); w.stop(A);
    clock.at(2, 9); w.commit(1); w.whileLocked(() => w.stop(A));
    assert.deepStrictEqual([w.told(A), w.files('report').length], [[], 1]);
    clock.at(2, 10); w.stop(A);
    clock.at(3, 9); w.end(A);
    assert.deepStrictEqual(w.told(A), ['day 2 part 3', 'day 3 end 0']);
    w.check();
  });

  for (const [title, day] of [['on the same day', 1], ['with a part of the day before still unsent', 2]]) {
    it(`busy at the end, ${title}: a later session sends it, and the count of dropped events stays for the next one`, () => {
      const w = world();
      clock.at(1, 8); w.start(A); w.commit(2); w.stop(A);
      spool.addDropped(4, { env: w.env });
      clock.at(day, 12); w.commit(1); w.whileLocked(() => w.end(A));
      assert.deepStrictEqual([w.told(A), w.files('report').length, w.files('ended')], [[], 1, []]);
      clock.at(day + 2, 9); w.start(B); w.stop(B); w.end(B);
      assert.deepStrictEqual([w.told(A), w.told(B)], [[`day ${day} recovered 3`], [`day ${day + 2} end 0`]]);
      assert.deepStrictEqual([w.ends(A)[0].attrs.events_dropped, w.all('session.start', B)[0].attrs.spool_dropped], [0, 4]);
      w.check();
    });
  }

  it('busy during the scan: the scan stops and every report waits for the next one', () => {
    const w = world();
    [A, B].forEach((session, i) => { clock.at(1, 8 + i); w.start(session); w.commit(1); w.stop(session); });
    clock.at(3, 9);
    let tries = 0;
    const { openSync } = fs;
    fs.openSync = (file, ...rest) => { if (String(file).endsWith('commits.lock')) tries += 1; return openSync(file, ...rest); };
    try { w.whileLocked(() => last.recover(C, { started_at: Date.now() }, w.env, { record: () => assert.fail('nothing is sent') })); } finally { fs.openSync = openSync; }
    assert.deepStrictEqual([w.told(), w.files('report').length, tries], [[], 2, 1]);
    clock.at(3, 11); w.start(C);
    assert.deepStrictEqual([w.told(A), w.told(B)], [['day 1 recovered 1'], ['day 1 recovered 1']]);
    w.check();
  });

  it('a Stop waits three seconds for it; the end half a second for what is due and as long for its own event', () => {
    const w = world();
    clock.at(1, 8); w.older.start(A); w.older.stop(A);
    /** Each try takes a second. */
    const tries = (run) => {
      const { openSync } = fs;
      let n = 0;
      fs.openSync = (file, ...rest) => {
        if (!String(file).endsWith('commits.lock')) return openSync(file, ...rest);
        n += 1; clock.go(1000);
        throw Object.assign(new Error('busy'), { code: 'EEXIST' });
      };
      try { run(); } finally { fs.openSync = openSync; }
      return n;
    };
    clock.at(1, 9);
    const stop = tries(() => w.stop(A));
    clock.at(2, 9); // the older report and that of the day before are due
    assert.deepStrictEqual([w.files('last').length, w.files('report').length, stop, tries(() => w.end(A))], [1, 1, 3, 2]);
  });

  it('is one for the computer: the lock of a session does not stop another one', () => {
    const w = world();
    clock.at(1, 8); w.start(A); w.start(B); w.commit(1); w.stop(A);
    clock.at(2, 8); w.whileLocked(() => w.stop(A), B);
    assert.deepStrictEqual(w.told(A), ['day 1 part 1']);
  });
});

describe('a hook that can be killed at any moment', () => {
  /**
   * What a hook does up to the first commit it enters in the ledger, and what from there on. Two things take long: git, and the first event of a
   * process, which loads and compiles the masking rules.
   */
  const steps = (run) => {
    const done = [];
    const { runGit } = identity;
    const { randomUUID } = crypto;
    const { renameSync } = fs;
    identity.runGit = (...args) => { done.push('git'); return runGit(...args); };
    crypto.randomUUID = () => { done.push('event'); return randomUUID(); };
    fs.renameSync = (from, to) => { if (path.basename(to) === ledger.LEDGER) done.push('ledger'); return renameSync(from, to); };
    try { run(); } finally { identity.runGit = runGit; crypto.randomUUID = randomUUID; fs.renameSync = renameSync; }
    const first = done.indexOf('ledger');
    return { before: [...new Set(done.slice(0, first))].sort(), then: done.slice(first) };
  };
  const dayOne = () => { const w = world(); clock.at(1, 8); w.start(A); w.commit(2); w.stop(A); clock.at(2, 9); w.commit(1); return w; };

  it('an end does what takes long before it sends the part of the day before: nothing long lies between that part and the end', () => {
    const w = dayOne();
    assert.deepStrictEqual(steps(() => w.end(A)), { before: ['event', 'git'], then: ['ledger', 'event', 'ledger', 'event'] });
    assert.deepStrictEqual(w.told(A), ['day 1 part 2', 'day 2 end 1']);
    w.check();
  });

  it('nor between that part and the next report of a Stop', () => {
    const w = dayOne();
    assert.deepStrictEqual(steps(() => w.stop(A)), { before: ['event', 'git'], then: ['ledger', 'event'] });
    assert.deepStrictEqual([w.told(A), w.files('report').length], [['day 1 part 2'], 1]);
  });
});

describe('an event that cannot be written', () => {
  it('a part: the next turn sends it with everything since, and the ledger forgets the attempt', () => {
    const w = world();
    clock.at(1, 8); w.start(A); w.commit(2); w.stop(A);
    clock.at(2, 9); w.commit(1);
    const state = w.t.state(A);
    w.whileEndsFail(() => last.sendDue(A, state, w.env));
    assert.deepStrictEqual([w.files('report').length, w.files('recovered'), spool.readStateFile(ledger.LEDGER, w.env)], [1, [], {}]);
    w.stop(A); w.end(A);
    assert.deepStrictEqual(w.told(A), ['day 1 part 2', 'day 2 end 1']);
    w.check();
  });

  it('a second part: the marker keeps the time of the first', () => {
    const w = world();
    clock.at(1, 8); w.start(A); w.commit(1); w.stop(A);
    clock.at(2, 9); w.commit(1); w.stop(A);
    const marker = w.read(w.files('recovered')[0]);
    clock.at(3, 9); w.whileEndsFail(() => last.sendDue(A, w.t.state(A), w.env));
    assert.deepStrictEqual(w.read(w.files('recovered')[0]), marker);
    w.end(A);
    assert.deepStrictEqual(w.told(A), ['day 1 part 1', 'day 2 part 1', 'day 3 end 0']);
    w.check();
  });

  it('the end: a later session sends it, with the commits since the last Stop', () => {
    const w = world();
    clock.at(1, 8); w.start(A); w.commit(2); w.stop(A); w.commit(1);
    spool.addDropped(4, { env: w.env });
    w.whileEndsFail(() => w.end(A));
    assert.deepStrictEqual([w.files('ended'), w.files('report').length], [[], 1]);
    clock.at(3, 9); w.start(B); w.stop(B); w.end(B);
    assert.deepStrictEqual([w.told(A), w.told(B)], [['day 1 recovered 3'], ['day 3 end 0']]);
    assert.strictEqual(w.all('session.start', B)[0].attrs.spool_dropped, 4, 'taken once, given back once');
    w.check();
  });

  it('held by a project block: dropped and counted once, for a part and for the end', () => {
    const w = world();
    clock.at(1, 8); w.start(A); w.commit(1); w.stop(A);
    spool.writeStateFile('blocked-projects.json', { 'https://github.com/example-org/example-repo': Date.now() + 30 * DAY }, { env: w.env });
    clock.at(2, 9); w.stop(A);
    assert.strictEqual(w.files('recovered').length, 1, 'done with, not tried again');
    w.end(A);
    assert.deepStrictEqual([w.ends(), w.files('ended').length, w.files('report')], [[], 1, []]);
    assert.ok(spool.takeDropped(w.env) >= 2);
  });

  it('a ledger that cannot be written sends no count', { skip: process.platform === 'win32' || (process.getuid && process.getuid() === 0) }, () => {
    const w = world();
    clock.at(1, 8); w.start(A); w.commit(2); w.stop(A);
    const { take } = ledger;
    ledger.take = () => null;
    try { clock.at(2, 9); w.stop(A); w.end(A); } finally { ledger.take = take; }
    assert.deepStrictEqual([w.told(A), w.files('ended'), w.files('report').length], [[], [], 1]);
    clock.at(4, 9); w.start(B);
    assert.deepStrictEqual(w.told(A), ['day 2 recovered 2']);
    w.check();
  });
});

describe('telemetry switched off for a moment', () => {
  const switchOff = (w) => telemetry.sweep({ cwd: w.t.project, env: { ...w.env, ADF_TELEMETRY: '0' }, enabled: false, now: Date.now() });

  it('deletes the reports and the list of commits; what was committed before is not counted later', () => {
    const w = world();
    clock.at(1, 8); w.start(A); w.commit(2); w.stop(A);
    clock.at(2, 9); w.commit(1); w.stop(A); w.flush();
    clock.at(2, 12); switchOff(w);
    assert.deepStrictEqual([w.files('report'), w.files('recovered'), fs.existsSync(path.join(w.stateDir, ledger.LEDGER))], [[], [], false]);
    clock.at(2, 13); w.commit(1); w.stop(A);
    clock.at(3, 9); w.stop(A); w.end(A);
    assert.deepStrictEqual(w.told(A), ['day 1 part 2', 'day 2 part 1', 'day 3 end 0']);
    w.check({ lost: [3] });
  });

  it('while the end reads git: what was committed before is not counted, although git showed it', () => {
    const w = world();
    clock.at(1, 8); w.start(A); w.commit(2); w.stop(A);
    clock.at(2, 9); w.stop(A); w.flush(); w.commit(1);
    const { runGit } = identity;
    identity.runGit = (...args) => { identity.runGit = runGit; switchOff(w); return runGit(...args); };
    try { w.end(A); } finally { identity.runGit = runGit; }
    assert.deepStrictEqual(w.told(A), ['day 1 part 2', 'day 2 end 0']);
    w.check({ lost: [3] });
  });

  it('also when an older ADF deletes the time of the switch-off, which it does not know, after a week', () => {
    const w = world();
    clock.at(1, 8); w.start(A); w.commit(2); w.stop(A);
    clock.at(2, 9); w.commit(1); w.stop(A); w.flush();
    clock.at(2, 12); switchOff(w);
    for (const day of [3, 4]) { clock.at(day, 9); w.stop(A); }
    fs.unlinkSync(path.join(w.stateDir, spool.LAST_PURGE));
    for (const day of [10, 11]) { clock.at(day, 9); w.commit(1); w.stop(A); }
    w.end(A);
    assert.deepStrictEqual(w.told(A), ['day 1 part 2', 'day 3 part 0', 'day 4 part 0', 'day 10 part 1', 'day 11 end 1']);
    w.check({ lost: [3] });
  });

  it('a commit is no longer looked for after 30 days', () => {
    const w = world();
    clock.at(1, 8); w.start(A);
    const started = w.t.state(A).started_at;
    clock.at(20, 8);
    assert.strictEqual(last.sinceOf(A, w.t.state(A), w.env), started);
    clock.at(40, 8);
    assert.ok(Math.abs(last.sinceOf(A, w.t.state(A), w.env) - (Date.now() - 30 * DAY)) < 60000);
  });
});

describe('the update from an older version, in the middle of a session', () => {
  /** A session of the older version with three commits and one link, reported at 09:00 of the first day. */
  const olderSession = (w) => { clock.at(1, 8); w.older.start(A); w.commit(3); w.link(A, LINK(1)); clock.at(1, 9); w.older.stop(A); };
  const THREE = 'day 1 part 3 (older)';

  it('the report it left is sent at the first turn, on the same day too, and the new count starts there', () => {
    const w = world();
    olderSession(w);
    clock.at(1, 12); w.stop(A);
    const [older] = w.ends(A);
    assert.deepStrictEqual([w.told(A), older.attrs.pr_links, older['adf.version'], older.attrs.duration_s >= 3600], [[THREE], [LINK(1)], '1.57.0', true]);
    assert.deepStrictEqual([w.files('last'), w.files('report').length], [[], 1]);
    clock.at(1, 13); w.commit(2); w.link(A, LINK(1), LINK(2)); w.stop(A);
    clock.at(2, 9); w.commit(1); w.link(A, LINK(1), LINK(2), LINK(3)); w.stop(A); w.end(A);
    assert.deepStrictEqual([w.told(A), w.ends(A).map((e) => e.attrs.pr_links)], [[THREE, 'day 1 part 2', 'day 2 end 1'], [[LINK(1)], [LINK(2)], [LINK(3)]]]);
    w.check();
  });

  it('the commits of the turn in which it happens are not counted: nobody knows who counted them', () => {
    const w = world();
    olderSession(w);
    clock.at(1, 12); w.commit(2); w.stop(A);
    clock.at(2, 9); w.commit(1); w.end(A);
    assert.deepStrictEqual(w.told(A), [THREE, 'day 1 part 0', 'day 2 end 1']);
    w.check({ lost: [4, 5] });
  });

  for (const [title, first, lost] of [['the busy one goes on first', B, [11]], ['the idle one goes on first', A, []]]) {
    it(`two sessions in one folder, ${title}: nothing that was reported counts again`, () => {
      const w = world();
      clock.at(1, 8); w.older.start(A); w.older.stop(A);
      clock.at(1, 10); w.older.start(B); w.commit(5); w.older.stop(B);
      clock.at(2, 10); w.commit(5); w.older.stop(B);
      clock.at(2, 14); if (first === B) w.commit(1); w.stop(first);
      clock.at(2, 15); if (first === A) w.commit(1); w.stop(first === A ? B : A);
      clock.at(3, 9); w.stop(A); w.stop(B); w.end(A); w.end(B);
      assert.deepStrictEqual(w.told(B), ['day 2 part 10 (older)', 'day 2 part 0', 'day 3 end 0']);
      assert.deepStrictEqual(w.told(A), ['day 1 part 0 (older)', 'day 2 part 0', `day 3 end ${first === A ? 1 : 0}`]);
      w.check({ lost });
    });
  }

  it('nor what a session next to it had reported when it ended under the older version', () => {
    const w = world();
    clock.at(1, 8); w.older.start(A); w.older.stop(A);
    clock.at(1, 10); w.older.start(B); w.commit(5); w.older.stop(B); w.older.end(B);
    clock.at(2, 14); w.stop(A);
    clock.at(3, 9); w.end(A);
    assert.deepStrictEqual([w.told(A), w.told(B)], [['day 1 part 0 (older)', 'day 2 part 0', 'day 3 end 0'], ['day 1 end 5 (older)']]);
    w.check();
  });

  it('nor what the older version counted after a report it had sent for the session', () => {
    const w = world();
    olderSession(w);
    clock.at(3, 9); w.older.recover(A);
    clock.at(3, 10); w.commit(2); w.older.stop(A);
    clock.at(3, 12); w.stop(A);
    clock.at(4, 9); w.commit(1); w.end(A);
    assert.deepStrictEqual(w.told(A), ['day 1 recovered 3 (older)', 'day 3 part 2 (older)', 'day 3 part 0', 'day 4 end 1']);
    w.check();
  });

  it('the first run is its end', () => {
    const w = world();
    olderSession(w);
    clock.at(1, 12); w.end(A);
    assert.deepStrictEqual(w.told(A), [THREE, 'day 1 end 0']);
    w.check();
  });

  it('a version that left no report: the commits so far are missing, the links are not', () => {
    const w = world();
    olderSession(w);
    fs.unlinkSync(path.join(w.stateDir, w.files('last')[0]));
    clock.at(1, 12); w.stop(A);
    clock.at(2, 9); w.commit(1); w.end(A);
    assert.deepStrictEqual([w.told(A), w.ends(A)[0].attrs.pr_links], [['day 1 part 0', 'day 2 end 1'], [LINK(1)]]);
    w.check({ lost: [1, 2, 3] });
  });

  it('the lock of the session is busy at the first run: the count still starts there', () => {
    for (const event of ['stop', 'end']) {
      const w = world();
      olderSession(w);
      clock.at(1, 12); w.whileLocked(() => w[event](A), A);
      if (event === 'stop') { clock.at(1, 13); w.commit(1); w.stop(A); clock.at(2, 9); w.end(A); }
      assert.deepStrictEqual(w.told(A), event === 'stop' ? [THREE, 'day 1 part 1', 'day 2 end 0'] : [THREE, 'day 1 end 0']);
      w.check();
    }
  });

  it('resumed under this version while the lock of the session is busy', () => {
    const w = world();
    olderSession(w);
    clock.at(1, 12); w.whileLocked(() => w.start(A, 'resume'), A);
    clock.at(1, 13); w.commit(2); w.stop(A);
    clock.at(2, 9); w.commit(1); w.end(A);
    assert.deepStrictEqual(w.told(A), ['day 1 recovered 3 (older)', 'day 1 part 2', 'day 2 end 1']);
    w.check();
  });

  describe('the older report cannot be sent', () => {
    it('it goes before the next report of its session, and the count does not start anew', () => {
      const w = world();
      olderSession(w);
      clock.at(1, 12); w.whileEndsFail(() => w.stop(A));
      assert.deepStrictEqual([w.told(A), w.files('last').length, w.files('report').length], [[], 1, 1]);
      clock.at(1, 13); w.commit(2); w.stop(A);
      clock.at(2, 9); w.commit(1); w.end(A);
      assert.deepStrictEqual(w.told(A), [THREE, 'day 1 part 2', 'day 2 end 1']);
      w.check();
    });

    it('the own report of the day before waits behind it', () => {
      const w = world();
      olderSession(w);
      clock.at(1, 12); w.whileEndsFail(() => w.stop(A));
      clock.at(1, 13); w.commit(2); w.whileEndsFail(() => w.stop(A));
      clock.at(2, 9); w.commit(1); w.whileEndsFail(() => w.stop(A), 1); // the older one fails a third time, the next one would go
      assert.deepStrictEqual(w.told(A), []);
      clock.at(3, 9); w.end(A);
      assert.deepStrictEqual(w.told(A), [THREE, 'day 2 part 3', 'day 3 end 0']);
      w.check();
    });

    it('the end waits behind it too, and a later session sends both', () => {
      const w = world();
      olderSession(w);
      clock.at(1, 12); w.whileEndsFail(() => w.stop(A));
      clock.at(1, 13); w.commit(2); w.whileEndsFail(() => w.end(A), 1);
      assert.deepStrictEqual([w.told(A), w.files('ended')], [[], []]);
      clock.at(3, 9); w.start(B);
      assert.deepStrictEqual(w.told(A), ['day 1 recovered 3 (older)', 'day 1 recovered 2']);
      w.check();
    });

    it('nor the reports of a killed session, which left both kinds', () => {
      const killed = () => {
        const w = world();
        olderSession(w);
        clock.at(1, 12); w.whileLocked(() => w.stop(A));
        clock.at(1, 13); w.commit(2); w.whileLocked(() => w.stop(A));
        return w;
      };
      const BOTH = ['day 1 recovered 3 (older)', 'day 1 recovered 2'];
      const found = killed();
      clock.at(3, 9); found.whileEndsFail(() => found.start(B), 1); // the older one fails, the next one would go
      assert.deepStrictEqual([found.told(A), found.files('last').length, found.files('report').length], [[], 1, 1]);
      found.scanAgain(); found.start(C);
      assert.deepStrictEqual(found.told(A), BOTH);
      found.check();
      const resumed = killed();
      clock.at(1, 15); resumed.start(A, 'resume'); resumed.commit(1); resumed.stop(A);
      clock.at(2, 9); resumed.end(A);
      assert.deepStrictEqual(resumed.told(A), [...BOTH, 'day 1 part 1', 'day 2 end 0']);
      resumed.check();
    });
  });

  it('killed right after the older report went out: the marker knows where the count started', () => {
    const w = world();
    olderSession(w);
    clock.at(1, 12);
    const state = w.t.state(A);
    last.sendDue(A, state, w.env, { since: last.sinceOf(A, state, w.env) });
    assert.deepStrictEqual([w.told(A), w.files('report')], [[THREE], []]);
    clock.at(1, 13); w.commit(2); w.stop(A);
    clock.at(2, 9); w.end(A);
    assert.deepStrictEqual(w.told(A), [THREE, 'day 1 part 2', 'day 2 end 0']);
    w.check();
  });
});

describe('a branch from before the update is checked out for a while', () => {
  /** Each step works under the older version between two turns of this one. */
  const steps = {
    'a Stop there': (w) => { w.commit(1); w.older.stop(A); },
    'a compact and a Stop there': (w) => { w.older.start(A, 'compact'); w.commit(1); w.older.stop(A); },
    'nothing but a compact there': (w) => { w.older.start(A, 'compact'); w.commit(1); },
  };
  for (const [title, older] of Object.entries(steps)) {
    it(`${title}: every commit counts once, before and after a part, and at the end`, () => {
      const same = world();
      clock.at(1, 8); same.start(A); same.commit(2); same.stop(A);
      clock.at(1, 10); older(same);
      clock.at(1, 12); same.commit(1); same.stop(A);
      assert.deepStrictEqual([same.files('last'), same.told(A)], [[], []], 'what the older version counted is in the report of this one');
      clock.at(2, 9); same.end(A);
      assert.deepStrictEqual(same.told(A), ['day 1 part 4', 'day 2 end 0']);
      same.check();

      const later = world();
      clock.at(1, 8); later.start(A); later.commit(2); later.stop(A);
      clock.at(2, 9); later.commit(1); later.stop(A);
      clock.at(2, 10); older(later);
      clock.at(3, 9); later.commit(1); later.stop(A);
      clock.at(4, 9); later.end(A);
      assert.deepStrictEqual(later.told(A), ['day 1 part 2', 'day 2 part 1', 'day 3 part 2', 'day 4 end 0']);
      later.check();

      const atEnd = world();
      clock.at(1, 8); atEnd.start(A); atEnd.commit(2); atEnd.stop(A);
      clock.at(1, 10); older(atEnd);
      clock.at(1, 12); atEnd.commit(1); atEnd.end(A);
      assert.deepStrictEqual(atEnd.told(A), ['day 1 end 4']);
      atEnd.check();
    });
  }

  it('also in a session that began under the older version', () => {
    const w = world();
    clock.at(1, 8); w.older.start(A); w.commit(3); w.older.stop(A);
    clock.at(1, 12); w.stop(A); w.commit(1); w.stop(A);
    clock.at(1, 13); w.older.start(A, 'compact'); w.commit(1); w.older.stop(A);
    clock.at(1, 15); w.commit(1); w.stop(A);
    clock.at(2, 9); w.end(A);
    assert.deepStrictEqual(w.told(A), ['day 1 part 3 (older)', 'day 1 part 3', 'day 2 end 0']);
    w.check();
  });

  it('all turns of a session ran there, the resumed ones too: its end under this version counts them', () => {
    const w = world();
    clock.at(1, 8); w.start(A); w.commit(2); w.older.stop(A);
    clock.at(1, 10); w.end(A);
    clock.at(1, 12); w.start(A, 'resume'); w.commit(1); w.older.stop(A);
    clock.at(1, 13); w.end(A);
    assert.deepStrictEqual([w.told(A), w.files('last')], [['day 1 end 2', 'day 1 end 1'], []]);
    w.check();
  });

  it('killed there: the report of this version is the one that counts', () => {
    const w = world();
    clock.at(1, 8); w.start(A); w.commit(2); w.stop(A);
    clock.at(1, 10); w.commit(1); w.older.stop(A);
    clock.at(3, 9); w.start(B);
    assert.deepStrictEqual([w.told(A), w.files('last'), w.files('report')], [['day 1 recovered 2'], [], []]);
    w.check({ lost: [3] });
  });

  it('killed later, before the older report could be deleted: it is not sent on top', () => {
    const w = world();
    clock.at(1, 8); w.start(A); w.commit(2); w.stop(A);
    clock.at(1, 10); w.commit(1); w.older.stop(A);
    clock.at(1, 12); w.whileLocked(() => w.stop(A));
    assert.deepStrictEqual([w.files('last').length, w.files('report').length], [1, 1]);
    clock.at(3, 9); w.start(B);
    assert.deepStrictEqual([w.told(A), w.files('last')], [['day 1 recovered 3'], []]);
    w.check();
  });

  it('silent for a day afterwards, and an older ADF of another project reports it: what that one counted does not count again', () => {
    const w = world();
    clock.at(1, 8); w.start(A); w.commit(2); w.stop(A);
    clock.at(1, 15); w.commit(1); w.older.stop(A);
    clock.at(3, 9); w.older.recover(A);
    clock.at(3, 10); w.commit(1); w.stop(A);
    clock.at(4, 9); w.end(A);
    assert.deepStrictEqual(w.told(A), ['day 1 recovered 3 (older)', 'day 3 part 1', 'day 4 end 0']);
    w.check();
  });

  it('the same, reported by this version', () => {
    const w = world();
    clock.at(1, 8); w.start(A); w.commit(2); w.stop(A);
    clock.at(1, 15); w.commit(1); w.older.stop(A);
    clock.at(3, 9); w.start(B);
    clock.at(3, 10); w.commit(1); w.stop(A);
    clock.at(4, 9); w.end(A);
    assert.deepStrictEqual(w.told(A), ['day 1 recovered 2', 'day 3 part 2', 'day 4 end 0']);
    w.check();
  });

  it('an older ADF finds nothing of this version to report', () => {
    const w = world();
    clock.at(1, 8); w.start(A); w.commit(1); w.stop(A);
    clock.at(2, 9); w.stop(A); w.whileLocked(() => w.end(A));
    assert.deepStrictEqual([w.files('last'), w.files('report').length], [[], 1]);
  });
});
