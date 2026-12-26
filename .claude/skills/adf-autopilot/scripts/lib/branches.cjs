'use strict';

/** Whose commits a branch holds, here and on the remote. When git cannot tell, the answer is "leave it alone". */

const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

const REMOTE_TIMEOUT_MS = 20000;

/** @returns {string|null} trimmed output, null when git fails or does not answer in time */
function run(dir, args, timeout = 5000) {
  try {
    return execFileSync('git', ['-C', dir, ...args], {
      encoding: 'utf8', timeout, windowsHide: true, stdio: ['ignore', 'pipe', 'ignore'], env: { ...process.env, GIT_TERMINAL_PROMPT: '0' },
    }).trim();
  } catch { return null; }
}

const tipOf = (dir, branch) => run(dir, ['rev-parse', '--verify', '--quiet', `refs/heads/${branch}`]) || '';

/** @returns {string[]|null} null when git cannot tell */
const remotesOf = (dir) => { const list = run(dir, ['remote']); return list === null ? null : list.split('\n').filter(Boolean); };

function isShared(dir, branch, mainBranch, remotes) {
  const heads = remotes.map((r) => (run(dir, ['symbolic-ref', '--quiet', '--short', `refs/remotes/${r}/HEAD`]) || '').slice(r.length + 1));
  return ['main', 'master', 'develop', mainBranch, ...heads].includes(branch) || branch.startsWith('release/');
}

/**
 * The branch's commit, once it is sure that every commit found only on this branch was written and committed with this checkout's git email
 * (a rebase changes the committer, not the author). Commits that are also on another remote branch (a merged base) are not the branch's own.
 * The person uses the same email, so this cannot tell their commits from autopilot's: SKILL.md says to record only branches it created.
 */
function ownTip(dir, branch, { mainBranch = '' } = {}) {
  const tip = tipOf(dir, branch);
  if (!tip) throw new Error(`no branch ${branch} here`);
  const remotes = remotesOf(dir);
  if (!remotes) throw new Error(`cannot tell whose commits ${branch} holds`);
  if (isShared(dir, branch, mainBranch, remotes)) throw new Error(`${branch} is a shared branch, not one autopilot made`);
  const email = run(dir, ['config', 'user.email']);
  const people = run(dir, ['log', '--format=%ae%n%ce', tip, '--not', ...remotes.map((r) => `--exclude=${r}/${branch}`), '--remotes']);
  if (!email || people === null) throw new Error(`cannot tell whose commits ${branch} holds`);
  if (people.split('\n').some((c) => c && c.toLowerCase() !== email.toLowerCase())) throw new Error(`${branch} holds commits of someone else`);
  return tip;
}

/** Still at the recorded commit, here and on every remote? A remote that cannot be read counts as changed. */
function isUnchanged(dir, branch, tip) {
  if (!tip || tipOf(dir, branch) !== tip) return false;
  const remotes = remotesOf(dir);
  return Boolean(remotes) && remotes.every((r) => {
    const found = run(dir, ['ls-remote', '--heads', r, `refs/heads/${branch}`], REMOTE_TIMEOUT_MS);
    return found !== null && (found === '' || found.split(/\s/)[0] === tip);
  });
}

const real = (p) => { try { return fs.realpathSync(p); } catch { return ''; } };

/** The repository `dir` belongs to, the same for all its worktrees. */
function repoOf(dir) {
  const common = run(dir, ['rev-parse', '--git-common-dir']);
  if (!common) throw new Error('not in a git repository');
  return real(path.resolve(dir, common));
}

/** The real path of a linked worktree of this repository (the main one does not count), '' when it is none. */
function worktreePath(dir, folder) {
  const target = real(path.resolve(dir, folder));
  const listed = (run(dir, ['worktree', 'list', '--porcelain']) || '').split('\n').filter((l) => l.startsWith('worktree '));
  return target && listed.slice(1).some((l) => real(l.slice(9).trim()) === target) ? target : '';
}

/** Does this repository have a commit with exactly this id? The id of a tag is none. */
const hasCommit = (dir, id) => run(dir, ['rev-parse', '--verify', '--quiet', `${id}^{commit}`]) === id;

module.exports = { ownTip, isUnchanged, repoOf, worktreePath, hasCommit };
