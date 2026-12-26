#!/usr/bin/env node
/**
 * PreToolUse hook (Bash): checks a `git commit` before it runs.
 *
 * - Secrets (on by default): asks the user when the commit would record a secret-looking
 *   file (.env, private keys) or an added line matching a known credential format, or holds
 *   a change the scan could not read. Files under commitGuard.allowSecretFiles are skipped.
 *   Values are never echoed, only rule names and file:line.
 * - Message format (git.enforcement, or the older commitGuard.messageFormat): a message that is
 *   not a conventional commit, runs past 72 characters, ends with a period or carries an AI
 *   attribution line; also a type that git.commit.pathTypes does not allow for the staged paths.
 * - Bulk staging (`git commit -a`, or a `git add -A` before the commit in the same directory, which
 *   git-flow-guard leaves to this hook so it shares one reason with the secret scan) and, on the
 *   main branch, a commit that could not be pushed straight there (git.directPush), at the same
 *   level; the direct-commit check at most asks.
 *
 * - A commit whose repository the command text does not prove (a directory taken from a variable or a
 *   command substitution, `cd -`, `GIT_DIR`, a loop that changes directory, a command the parser cannot
 *   read) or that the command creates (`git init`, `git clone`, `git worktree add`) is reported as not scanned: an unproven directory is
 *   never swapped for the session directory.
 *
 * Registered with `if: "Bash(git *)"`, like git-flow-guard (`Bash(git commit *)` does not match
 * `git -C <dir> commit`); the command is re-checked here, so other git commands exit at once.
 * Fail-open: any error lets the command through. Toggle: hooks.commit-guard=false.
 */

const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { isHookEnabled } = require('./lib/adf-config-utils.cjs');
const { isAuto } = require('./lib/adf-mode.cjs');
const { scanCommit, scanFailureCause } = require('./lib/commit-secret-scanner.cjs');
const { extractCommitMessage, checkCommitMessage, commitType, shellWords } = require('./lib/commit-message-parser.cjs');
const { PROJECT_RULES, getGitConfig, matchesAny } = require('./lib/git-flow-config.cjs');
const parser = require('./lib/git-command-parser.cjs');

const { isBulkAdd, bulkAddReason } = parser;

const RANK = { allow: 0, ask: 1, deny: 2 };
const MAX_LISTED = 10;
// Claude reads a deny reason: it names no remedy and sends the reader to the user. The one exception is RETRY_LINE.
const STOP_LINE = "Stop and tell the user; the remedies are a person's (No staged secrets in the project's git-workflow.md).";
// A commit refused only because its directory is unknown: written out, it is the same commit and is scanned like any
// other, so the remedy opens no way past the scan and Claude may apply it without a person
const RETRY_LINE = 'You may fix this refusal yourself, once: nothing in the refused command ran, so repeat its git add <path> and then its commit with the repository written out as an absolute path (git -C /absolute/path add <path>, git -C /absolute/path commit ...), not taken from a variable or a command substitution. The guard then scans it. Commit only in the repository the refused command meant. If the commit is refused again, stop and tell the user.';
// Commands that make the repository or work tree a later commit runs in: there is nothing to scan before they ran
const makersLine = (makers) => `Run ${makers.join(' and ')} in a command of its own first, then repeat the other steps of the refused command in their order (a branch switch, an edit), its git add and its commit last.`;

// git commit options whose value is the next word (`-m msg`, `--author name`)
const COMMIT_VALUE_OPTIONS = new Set(['--message', '--file', '--reuse-message', '--reedit-message', '--fixup',
  '--squash', '--author', '--date', '--cleanup', '--template', '--trailer', '--pathspec-from-file']);

/** Pathspecs given to `git commit` (`git commit a.js`, `git commit -m x -- a.js`), skipping option values. */
function commitPaths(args) {
  const paths = [];
  for (let i = 0; i < args.length; i++) {
    const arg = args[i];
    if (arg === '--') { paths.push(...args.slice(i + 1)); break; }
    if (COMMIT_VALUE_OPTIONS.has(arg) || /^-[a-zA-Z]*[mFCct]$/.test(arg)) i++;
    else if (!arg.startsWith('-')) paths.push(arg);
  }
  return paths;
}

const INIT_VALUE_OPTIONS = new Set(['-b', '--initial-branch', '--template', '--separate-git-dir', '--object-format', '--ref-format', '--shared']);
const WORKTREE_VALUE_OPTIONS = new Set(['-b', '-B', '--reason']);
const CLONE_VALUE_OPTIONS = new Set(['-b', '--branch', '-o', '--origin', '-u', '--upload-pack', '--reference', '--reference-if-able', '--depth', '--shallow-since',
  '--shallow-exclude', '-j', '--jobs', '--template', '--separate-git-dir', '-c', '--config', '--filter', '--server-option', '--bundle-uri', '--ref-format', '--revision']);

/** True when `arg` takes the next word as its value: `--branch`, `-b`, or a cluster that ends in one (`-qb`). */
function takesValue(arg, valueOptions) {
  if (valueOptions.has(arg)) return true;
  if (!/^-[a-zA-Z]+$/.test(arg)) return false;
  return [...arg.slice(1)].findIndex((c) => valueOptions.has(`-${c}`)) === arg.length - 2;
}

/** The entries of `values` (one per arg) whose arg is no option and no value of one. */
function operandsOf(args, valueOptions, values) {
  const operands = [];
  for (let i = 0; i < args.length; i++) {
    if (args[i] === '--') return [...operands, ...values.slice(i + 1)];
    if (takesValue(args[i], valueOptions)) i++;
    else if (!args[i].startsWith('-')) operands.push(values[i]);
  }
  return operands;
}

/** True for a path git can clone or add a work tree into: missing, or an empty folder. */
function isFree(dir) {
  try {
    return fs.readdirSync(dir).length === 0;
  } catch (err) {
    return err.code === 'ENOENT';
  }
}

/**
 * What `git init`, `git clone` or `git worktree add` creates. `unproven`: the command text does not say where.
 * `root` is null then, and when the target is in use: git refuses it, so a later commit runs in what is there now.
 * @returns {{ maker: string, root: string|null, unproven: boolean }|null} null for another command
 */
function madeBy(sub, args, values, dir) {
  const made = (maker, target, needsFree) => {
    const root = target ? path.resolve(dir, target) : null;
    return { maker, root: root && needsFree && !isFree(root) ? null : root, unproven: root === null };
  };
  if (sub === 'init') {
    const [target = '.'] = operandsOf(args, INIT_VALUE_OPTIONS, values);
    return made('git init', target, false);
  }
  if (sub === 'worktree' && args[0] === 'add') {
    return made('git worktree add', operandsOf(args.slice(1), WORKTREE_VALUE_OPTIONS, values.slice(1))[0], true);
  }
  if (sub === 'clone') {
    const [source, target] = operandsOf(args, CLONE_VALUE_OPTIONS, values);
    const named = target === undefined ? (source || '').replace(/\/+$/, '').replace(/\/?\.git$/, '').split(/[/:]/).pop() : target;
    return made('git clone', named, true);
  }
  return null;
}

/**
 * What the command stages on its way to each commit, as one scanCommit scope per directory a
 * commit runs in (an inline `cd` or `git -C` moves it): `git add .`/`-A` → tracked changes +
 * untracked files; `git add <paths>` and `git commit <paths>` → those paths; `git add -u` and
 * `git commit -a` → tracked changes; `git add -f` → ignored files too; otherwise only what is
 * already staged.
 * `bulkAdds` lists the args of each `git add -A`/`.` that runs before a commit in that directory.
 * A commit whose directory the parser could not prove, and a commit in a repository the command
 * creates with `git init`, `git clone` or `git worktree add` (unless it already has its `.git`), carries
 * `unknown` ('dir' or 'created') and is not scanned (`retry`: only its directory is unknown, so the same commit
 * written out can be scanned; `makers`: the creating commands to run before that); its `scope.bulkAdds` come from
 * its last known directory, where git-flow-guard believes it runs.
 * @returns {Array<{cwd: string, unknown?: 'dir'|'created', why?: string, retry?: boolean, makers?: string[], scope: {tracked: string, untracked: boolean, ignored: boolean, commitAll: boolean, bulkAdds: string[][], paths: string[]|null}}>}
 */
function stagingScopes(command, cwd) {
  const state = new Map();
  const commits = [];
  const created = [];
  const makers = new Set();
  const unproven = [];
  const moved = parser.assignsMovingGit(command);
  const stateFor = (dir) => {
    if (!state.has(dir)) state.set(dir, { tracked: 'cached', everything: false, untracked: false, ignored: false, paths: [], commitAll: false, bulkAdds: [], bulkAddsBeforeCommit: [] });
    return state.get(dir);
  };
  let parsed;
  try {
    parsed = parser.parseCommands(command, cwd);
  } catch {
    // A command the parser cannot read is a possible commit the guard cannot place, never a pass
    parsed = /git/i.test(command) ? [{ tool: 'git', cwd, sub: 'commit', args: [], dirKnown: false, opaque: true, why: 'the command could not be read' }] : [];
  }
  for (const { tool, cwd: dir, sub, args, values, dirKnown, why, opaque, repoMoved } of parsed) {
    if (tool !== 'git') continue;
    const made = madeBy(sub, args, values, dir);
    if (made) {
      makers.add(made.maker);
      if (made.unproven || !dirKnown) unproven.push(made);
      else if (made.root) created.push(made);
      continue;
    }
    const flags = args.filter((a) => a.startsWith('-'));
    const s = stateFor(dir);
    if (sub === 'add') {
      const operands = args.filter((a) => !a.startsWith('-'));
      const update = flags.includes('-u') || flags.includes('--update');
      s.tracked = 'head';
      s.ignored = s.ignored || flags.some((a) => a === '--force' || /^-[a-zA-Z]*f[a-zA-Z]*$/.test(a));
      if (isBulkAdd(args)) { s.everything = true; s.untracked = true; s.bulkAdds.push(args); }
      else if (operands.length) { s.paths.push(...operands); s.untracked = s.untracked || !update; }
      else if (update) s.everything = true;
    } else if (sub === 'commit') {
      // The innermost one is the repository the commit runs in
      const [inside] = dirKnown ? created.filter((c) => dir === c.root || dir.startsWith(c.root + path.sep)).sort((a, b) => b.root.length - a.root.length) : [];
      // A repository made at an unproven place may be this directory, unless it already is one; a clone or a
      // work tree cannot land in a folder that holds files
      const here = dirKnown && !fs.existsSync(path.join(dir, '.git')) ? unproven.find((m) => m.maker === 'git init' || isFree(dir)) : null;
      const root = inside || (here ? { ...here, root: dir } : null);
      const unknown = !dirKnown ? 'dir' : root && !fs.existsSync(path.join(root.root, '.git')) ? 'created' : null;
      const retry = !opaque && !repoMoved && !moved;
      const key = unknown ? `${unknown}:${retry}:${dir}:${why || ''}` : dir;
      if (!commits.some((c) => c.key === key)) commits.push({ key, dir, unknown, why: unknown === 'created' ? root.maker : why, retry, makers: [...makers] });
      s.bulkAddsBeforeCommit = [...s.bulkAdds];
      const named = commitPaths(args);
      if (flags.some((a) => a === '--all' || /^-[a-zA-Z]*a[a-zA-Z]*$/.test(a))) {
        s.tracked = 'head';
        s.everything = true;
        s.commitAll = true;
      } else if (named.length) {
        // `git commit <paths>` records the working-tree content of those paths, staged or not
        s.tracked = 'head';
        s.paths.push(...named);
      }
    }
  }
  return commits.map(({ dir, unknown, why, retry, makers: before }) => {
    const s = state.get(dir);
    return { cwd: dir, ...(unknown ? { unknown, why, retry, makers: before } : {}), scope: { tracked: s.tracked, untracked: s.untracked, ignored: s.ignored, commitAll: s.commitAll, bulkAdds: s.bulkAddsBeforeCommit, paths: s.everything || !s.paths.length ? null : s.paths } };
  });
}

/** Files the commit records: what is staged plus what the command stages on the way. */
function committedFiles(cwd, scope) {
  const git = (...args) => (spawnSync('git', args, { cwd, encoding: 'utf8' }).stdout || '').split('\n').filter(Boolean);
  const files = new Set(git('diff', '--cached', '--name-only'));
  if (scope.paths) for (const p of git('ls-files', '--modified', '--others', '--exclude-standard', '--', ...scope.paths)) files.add(p);
  else if (scope.tracked === 'head') for (const p of git('diff', 'HEAD', '--name-only')) files.add(p);
  if (scope.paths === null && scope.untracked) for (const p of git('ls-files', '--others', '--exclude-standard')) files.add(p);
  return [...files];
}

/** True when `cwd` is inside a git work tree; a missing directory or one outside any repo is not. */
function inWorkTree(cwd) {
  const r = spawnSync('git', ['rev-parse', '--is-inside-work-tree'], { cwd, encoding: 'utf8' });
  return r.status === 0 && r.stdout.trim() === 'true';
}

function currentBranch(cwd) {
  const r = spawnSync('git', ['symbolic-ref', '--quiet', '--short', 'HEAD'], { cwd, encoding: 'utf8' });
  return r.status === 0 ? r.stdout.trim() : null;
}

/** Workflow findings for the commit: [{level, reason}]. */
function workflowFindings(cwd, git, message, scope, remedy = true) {
  const out = [];
  const level = git.commit.formatLevel;
  if (level !== 'off' && message !== null) {
    const problems = checkCommitMessage(message, { types: git.commit.types, subjectMax: git.commit.subjectMax });
    if (problems.length) out.push({ level, reason: `Commit message rejected:\n- ${problems.join('\n- ')}\nRewrite the message and commit again.` });
  }
  // Only a commit that carries -a/--all itself counts, not an earlier `git add --all`
  if (git.enforcement !== 'off' && scope.commitAll) {
    out.push({ level: git.enforcement, reason: '"git commit -a" commits every tracked change. Stage the files by name (git add <path> ...), then commit.' });
  }
  if (git.enforcement !== 'off' && scope.bulkAdds.length) out.push({ level: git.enforcement, reason: bulkAddsReason(git.rulesFrom, scope.bulkAdds, remedy), rule: 'bulk-add' });
  const type = commitType(message);
  const prefixes = Object.keys(git.commit.pathTypes);
  if (git.enforcement !== 'off' && type && prefixes.length) {
    const files = committedFiles(cwd, scope);
    for (const prefix of prefixes) {
      const hit = files.filter((f) => f.startsWith(prefix));
      if (hit.length && !git.commit.pathTypes[prefix].includes(type)) {
        out.push({ level: git.enforcement, reason: `A ${type} commit may not touch ${prefix} (allowed there: ${git.commit.pathTypes[prefix].join(', ')}): ${hit.slice(0, 5).join(', ')}` });
      }
    }
  }
  if (git.enabled && git.enforcement !== 'off' && currentBranch(cwd) === git.mainBranch) {
    const outside = committedFiles(cwd, scope).filter((f) => !matchesAny(f, git.directPush.paths));
    if (outside.length || (type && !git.directPush.types.includes(type))) {
      out.push({ level: 'ask', reason: `This commits on ${git.mainBranch}, which only takes ${git.directPush.types.join('/')} commits on git.directPush.paths${outside.length ? ` (outside: ${outside.slice(0, 5).join(', ')})` : ''}. Commit on a branch and open a pull request instead.` });
    }
  }
  return out;
}

/** The bulk adds git-flow-guard left to this hook, under its header naming where the rules came from. */
const bulkAddsReason = (rulesFrom, adds, remedy = true) => `Git workflow (${rulesFrom || PROJECT_RULES}):\n${adds.map((a) => bulkAddReason(a, remedy)).join('\n')}`;

function decide(decision, reason) {
  console.log(JSON.stringify({
    hookSpecificOutput: { hookEventName: 'PreToolUse', permissionDecision: decision, permissionDecisionReason: reason },
  }));
}

/**
 * The reason for a secret finding. At `ask` the user reads it in the prompt, so it names the remedies a
 * person has; at `deny` (auto mode) Claude reads it, so it names none and sends the reader to the user.
 */
function secretReason(files, findings, unscanned, level) {
  const lines = [];
  if (files.length || findings.length) {
    lines.push('This commit would record secrets:');
    for (const file of files.slice(0, MAX_LISTED)) lines.push(`  - ${file} (secret file)`);
    for (const f of findings.slice(0, MAX_LISTED)) lines.push(`  - ${f.file}:${f.line} (${f.rule})`);
    const more = files.length + findings.length - Math.min(files.length, MAX_LISTED) - Math.min(findings.length, MAX_LISTED);
    if (more > 0) lines.push(`  … and ${more} more`);
  }
  if (unscanned.length) {
    lines.push('These changes could not be scanned for secrets:');
    for (const file of unscanned.slice(0, MAX_LISTED)) lines.push(`  - ${file}`);
    if (unscanned.length > MAX_LISTED) lines.push(`  … and ${unscanned.length - MAX_LISTED} more`);
  }
  if (level === 'deny') {
    lines.push(STOP_LINE);
    return lines.join('\n');
  }
  lines.push('Unstage them (git restore --staged <file>) and move the value to an untracked .env, or approve if these are fake values or you have checked them.');
  lines.push('Mark a known-fake line with the comment "adf-allow-secret" to skip it next time; list a fixture file in commitGuard.allowSecretFiles to skip the whole file.');
  return lines.join('\n');
}

/**
 * The reason for a commit that was not scanned. At `ask` the person reads it and learns what approving does;
 * at `deny` (auto mode) Claude reads it and is told to write the directory out, unless `stop`: the command
 * was also refused for something writing it out does not settle.
 */
function notScannedReason(level, { unknown, why, makers }, stop) {
  const cause = unknown === 'created'
    ? `the command creates the repository it commits in (${why})`
    : `the guard could not tell which directory it runs in (${why || 'the command does not say'})`;
  const lines = [`This commit was not scanned for secrets: ${cause}. Its commit message and that repository's git workflow rules were not checked either.`];
  if (level === 'deny') lines.push(stop ? STOP_LINE : `${makers.length ? `${makersLine(makers)} ` : ''}${RETRY_LINE}`);
  else lines.push('Approving runs the commit without a secret scan and without those checks. A commit whose directory is written out (for example git -C <dir> commit ...) is scanned.');
  return lines.join('\n');
}

function main() {
  if (!isHookEnabled('commit-guard')) return;
  const stdin = fs.readFileSync(0, 'utf8').trim();
  if (!stdin) return;
  const payload = JSON.parse(stdin);
  const command = String(payload.tool_input?.command || '');
  if (payload.tool_name !== 'Bash') return;
  const baseCwd = payload.cwd || process.cwd();
  // The parser decides what is a commit (it reads `git comm''it`, `git -C "my repo" commit` and inline cd);
  // a text filter in front of it would drop the forms it reads
  const scopes = stagingScopes(command, baseCwd);
  if (!scopes.length) return;

  const findings = [];
  // The secret scan never relaxes: in auto mode nobody can approve, so a secret is refused instead of asked
  const secretLevel = isAuto(baseCwd) ? 'deny' : 'ask';
  // git-flow-guard leaves a bulk add before a commit to this hook
  const reportBulkAdds = isHookEnabled('git-flow-guard');
  const check = (cwd, scope) => {
    // The rules of the repo being committed in, a workspace member's own included
    const config = getGitConfig(cwd);
    const found = workflowFindings(cwd, config, extractCommitMessage(command, cwd), reportBulkAdds ? scope : { ...scope, bulkAdds: [] }, secretLevel !== 'deny');
    if (config.commit.secrets) {
      let scan;
      try {
        scan = scanCommit(cwd, { ...scope, allowFiles: config.commit.allowSecretFiles });
      } catch (err) {
        // A repository whose scan failed is reported, never swapped for the session directory's repo
        // (in a workspace that is another repo, whose clean scan would let the member's commit through)
        if (!inWorkTree(cwd)) throw err;
        found.push(unchecked(`The staged changes in ${cwd} could not be scanned for secrets: ${scanFailureCause(err)}.`));
        return found;
      }
      const { files, findings: hits, unscanned } = scan;
      if (files.length || hits.length || unscanned.length) found.push({ level: secretLevel, rule: 'secret', reason: secretReason(files, hits, unscanned, secretLevel) });
    }
    return found;
  };
  const unchecked = (reason) => ({ level: secretLevel, rule: 'secret-unchecked', reason: `${reason}\n${secretLevel === 'deny' ? STOP_LINE : 'Check the staged files, then approve.'}` });
  const bulkAddFinding = (scope) => (reportBulkAdds && scope.bulkAdds.length ? [{ level: 'ask', reason: bulkAddsReason(null, scope.bulkAdds, secretLevel !== 'deny'), rule: 'bulk-add' }] : []);
  for (const { cwd, scope, unknown, why, retry, makers } of scopes) {
    if (unknown) {
      // Not scanned, and no workflow check against another repository's rules; a bulk add that ran before it still counts
      if (!findings.some((f) => f.unplaced && f.unplaced.unknown === unknown && f.unplaced.why === why && f.unplaced.retry === retry)) {
        findings.push({ level: secretLevel, rule: 'secret-unchecked', unplaced: { unknown, why, retry, makers } });
      }
      findings.push(...bulkAddFinding(scope));
      continue;
    }
    try {
      findings.push(...check(cwd, scope));
    } catch (err) {
      if (inWorkTree(cwd)) {
        findings.push(unchecked(`The commit in ${cwd} could not be checked for secrets: ${scanFailureCause(err)}.`));
        continue;
      }
      // The commit directory is not a work tree when the hook runs: report it, never scan the session directory instead
      findings.push(unchecked(`Could not work out which repository this commit runs in (${cwd}), so it was not scanned for secrets.`));
      findings.push(...bulkAddFinding(scope));
    }
  }
  const decision = findings.reduce((d, f) => (RANK[f.level] > RANK[d] ? f.level : d), 'allow');
  if (decision !== 'allow') {
    // One event per call: a secret finding names the call when several rules ask at once
    const top = findings.filter((f) => f.level === decision);
    const named = top.filter((f) => f.rule);
    const rule = (named.find((f) => f.rule !== 'bulk-add') || named[0] || {}).rule || 'workflow';
    try { require('./lib/telemetry/index.cjs').recordGuard('commit-guard', decision, rule, payload); } catch { /* telemetry never changes a decision */ }
    const stop = findings.some((f) => f.level === 'deny' && !f.unplaced?.retry);
    decide(decision, findings.map((f) => (f.unplaced ? notScannedReason(f.level, f.unplaced, stop) : f.reason)).join('\n\n'));
  }
}

if (require.main === module) {
  try {
    main();
  } catch {
    // Fail-open: a broken guard must not stop commits (not a git repo, git missing, bad JSON)
  }
  process.exit(0);
}

module.exports = { stagingScopes };
