'use strict';

/**
 * commit-ledger.cjs - which commits a person wrote while a session was open, and which of them were already sent from this computer.
 * A commit is known by its author time in seconds, which an amend, a rebase and a cherry-pick keep. A report holds what it saw as `seen`:
 * `{ "<author second>": [commits, first seen (ms), 1 when the HEAD of its own folder has or had it, else 0] }`.
 * The ledger (`state/sent-commits.json`, one per computer account) holds `{ "<author second>": <commits sent> }`. Nobody holds a commit
 * before it is sent: only an event that is written takes commits, under one lock (session-lock.cjs `commitLock`).
 * Neither file leaves the computer; an event carries one number.
 * @module commit-ledger
 */

const fs = require('node:fs');
const path = require('node:path');
const cfg = require('./telemetry-config.cjs');
const identity = require('./telemetry-identity.cjs');
const spool = require('./telemetry-spool.cjs');

const LEDGER = spool.SENT_COMMITS;
const DAY_MS = 24 * 3600 * 1000;
/** How far back a session looks for its commits. */
const READ_BACK_MS = 30 * DAY_MS;
/** How long the ledger remembers one: a report can list a commit of that age and wait until the age sweep takes it. */
const KEEP_MS = READ_BACK_MS + spool.MAX_AGE_MS + DAY_MS;
const READ_LIMIT_MS = 2000;
const GITHUB_COMMITTER = 'noreply@github.com';

/** The subjects per author second in the output of `git rev-list`; its `commit <sha>` lines have no tab. */
function subjectsBySecond(output, since) {
  const seconds = new Map();
  for (const line of String(output).split('\n')) {
    const [at, committer, ...subject] = line.split('\t');
    if (committer === undefined || !/^\d+$/.test(at) || Number(at) < since || committer === GITHUB_COMMITTER) continue;
    if (!seconds.has(at)) seconds.set(at, new Set());
    seconds.get(at).add(subject.join('\t'));
  }
  return seconds;
}

/**
 * The commits `email` wrote since `sinceMs` in the repository of `cwd`: in HEAD, at an earlier position of HEAD (its reflog), or on another
 * local branch. Merges and what GitHub committed (a squash merge) are left out. The author date decides, so older commits that a checkout,
 * a pull or a rebase brings along are not among them. The email is matched literally and whole: `<email>` as in the `Name <email>` ident.
 * Three git calls at most, which share READ_LIMIT_MS; `rev-list -g`, because `log -g` applies the project's mailmap and log settings.
 * @returns {{ [second: string]: [number, 0|1] }|null} commits and whether they are HEAD's own; null when unknown
 */
function readCommits(cwd, email, sinceMs, { run = identity.runGit, now = Date.now } = {}) {
  if (!email) return null;
  const since = Math.floor(sinceMs / 1000);
  const start = now();
  const read = (...revisions) => {
    const left = READ_LIMIT_MS - (now() - start);
    if (left <= 0) return new Map();
    return subjectsBySecond(run(cwd, ['rev-list', '--no-merges', '--format=%at%x09%ce%x09%s', `--since=@${since}`, '--fixed-strings', `--author=<${email}>`, ...revisions], left), since);
  };
  const orNone = (fn) => { try { return fn(); } catch { return new Map(); } };
  let head;
  try { head = read('--ignore-missing', 'HEAD'); } catch { return null; }
  const reflog = orNone(() => read('-g', 'HEAD'));
  const branches = orNone(() => read('--ignore-missing', '--branches', '--not', 'HEAD'));
  const found = {};
  for (const at of new Set([...head.keys(), ...reflog.keys(), ...branches.keys()])) {
    // the reflog also shows the earlier words of an amended commit, so it tells that there was one, not how many
    const subjects = new Set([...(head.get(at) || []), ...(branches.get(at) || [])]);
    found[at] = [subjects.size || 1, head.has(at) || reflog.has(at) ? 1 : 0];
  }
  return found;
}

/**
 * What a report holds after another read: the highest count, the first time a commit was seen, own once own. What git no longer shows
 * stays; what lies before `sinceMs` goes. Null while no read has worked.
 */
function mergeSeen(before, found, nowMs, sinceMs) {
  if (!before && !found) return null;
  const since = Math.floor(sinceMs / 1000);
  const seen = Object.fromEntries(Object.entries(before || {}).filter(([at]) => Number(at) >= since));
  for (const [at, [commits, own]] of Object.entries(found || {})) {
    const [most, first, was] = seen[at] || [0, nowMs, 0];
    seen[at] = [Math.max(most, commits), first, was || own ? 1 : 0];
  }
  return seen;
}

/**
 * What the other reports that wait to be sent have seen; one whose segment has ended waits for nothing. `goes()` tells whether one will be sent
 * at all (its folder can be gone, or switched off): asked only when its claim is the better one.
 */
function otherClaims(name, env) {
  const dir = spool.sub('state', env);
  return fs.readdirSync(dir).filter((other) => other.endsWith('.report.json') && other !== name)
    .filter((other) => !fs.existsSync(path.join(dir, other.replace(/\.report\.json$/, '.ended.json'))))
    .map((other) => {
      const report = spool.readStateFile(other, env) || {};
      let goes;
      return { name: other, seen: report.seen, goes: () => (goes ??= cfg.decide(cfg.answeringFolder(report.cwd, report, env), env).send) };
    })
    .filter(({ seen }) => seen && typeof seen === 'object');
}

/** Whether a claim comes before `mine`: own commits before those of another branch, then the one seen first, then the file name. */
const isBetter = (theirs, mine) => (theirs.own !== mine.own ? theirs.own > mine.own : theirs.first !== mine.first ? theirs.first < mine.first : theirs.name < mine.name);

/**
 * Under the commit lock: how many commits of `seen` the report `name` counts, entered in the ledger. A commit that was sent counts no more, nor
 * does one from before the last switch-off, which can have come since git was read; one that another waiting report has a better claim to is left
 * to that report.
 * @returns {{ count: number, restore: () => void }|null} `restore` gives the ledger its former content back; null when it cannot be written
 */
function take(seen, name, env, now = Date.now) {
  const before = spool.readStateFile(LEDGER, env) || {};
  // read after the ledger: a switch-off notes its time first and deletes the ledger then
  const since = Math.floor(spool.purgedAt(env) / 1000);
  const others = otherClaims(name, env);
  const oldest = (now() - KEEP_MS) / 1000;
  const after = Object.fromEntries(Object.entries(before).filter(([at]) => Number(at) >= oldest));
  let count = 0;
  for (const [at, [commits, first, own]] of Object.entries(seen)) {
    const left = commits - (before[at] || 0);
    if (left <= 0 || Number(at) < since) continue;
    if (others.some((other) => other.seen[at] && isBetter({ name: other.name, first: other.seen[at][1], own: other.seen[at][2] }, { name, first, own }) && other.goes())) continue;
    after[at] = (before[at] || 0) + left;
    count += left;
  }
  if (count === 0) return { count, restore: () => {} };
  if (!spool.writeStateFile(LEDGER, after, { env })) return null;
  return { count, restore: () => { spool.writeStateFile(LEDGER, before, { env }); } };
}

module.exports = { readCommits, mergeSeen, take, LEDGER, READ_BACK_MS, READ_LIMIT_MS };
