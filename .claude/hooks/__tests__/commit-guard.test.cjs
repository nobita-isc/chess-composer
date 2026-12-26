'use strict';

const test = require('node:test');
const assert = require('node:assert');
const { spawnSync, execFileSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const { scanDiff, isSecretFile, matchLine } = require('../lib/commit-secret-scanner.cjs');
const { extractCommitMessage, checkCommitMessage } = require('../lib/commit-message-parser.cjs');

const HOOK = path.resolve(__dirname, '..', 'commit-guard.cjs');
// Built by concatenation so this file never contains a literal credential-shaped string
const FAKE_AWS = 'AKIA' + 'QWERTYUIOPASDFGH';
const FAKE_GITHUB = 'ghp_' + 'abcdefghijklmnopqrstuvwxyz0123456789AB';
// Hook runs write their logs under this folder; telemetry is off for every spawn, because it writes
// under $HOME/.claude and a HOME that is the system temp dir would turn that dir into a project root
const SCRATCH = fs.mkdtempSync(path.join(os.tmpdir(), 'commit-guard-scratch-'));

/** A repository with one commit on a side branch (so only the check under test speaks) at `dir`. */
function initRepoAt(dir, config) {
  const git = (...args) => execFileSync('git', args, { cwd: dir, stdio: 'ignore' });
  git('init', '--initial-branch=main');
  git('config', 'user.email', 'test@example.com');
  git('config', 'user.name', 'Test');
  if (config) {
    fs.mkdirSync(path.join(dir, '.claude', 'config'), { recursive: true });
    fs.writeFileSync(path.join(dir, '.claude', 'config', 'adf-config.json'), JSON.stringify(config));
  }
  fs.writeFileSync(path.join(dir, 'README.md'), '# repo\n');
  git('add', '.');
  git('commit', '-m', 'init');
  git('checkout', '-q', '-b', 'feat/test'); // off the main branch, so only the check under test speaks
  return git;
}

function makeRepo(config) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'commit-guard-'));
  return { dir, git: initRepoAt(dir, config) };
}

function runHook(dir, command, env = {}) {
  const result = spawnSync('node', [HOOK], {
    input: JSON.stringify({ hook_event_name: 'PreToolUse', tool_name: 'Bash', tool_input: { command }, cwd: dir }),
    encoding: 'utf8',
    cwd: dir,
    env: { ...process.env, HOME: dir, CLAUDE_PROJECT_DIR: '', CLAUDE_CONFIG_DIR: path.join(SCRATCH, 'claude'), ADF_HOOK_LOG_DIR: path.join(SCRATCH, 'logs'), ADF_TELEMETRY: '0', ...env },
  });
  assert.strictEqual(result.status, 0, result.stderr);
  return result.stdout.trim() ? JSON.parse(result.stdout).hookSpecificOutput : null;
}

test('scanDiff reports added credential lines with file and line, never the value', () => {
  const diff = [
    'diff --git a/src/a.js b/src/a.js', '--- a/src/a.js', '+++ b/src/a.js', '@@ -0,0 +3,2 @@', `+const k = "${FAKE_AWS}";`, '+const ok = 1;',
    'diff --git a/src/b.js b/src/b.js', '--- a/src/b.js', '+++ b/src/b.js', '@@ -1 +1 @@', '-old', `+t = "${FAKE_GITHUB}"`,
  ].join('\n');
  const findings = scanDiff(diff);
  assert.deepStrictEqual(findings, [
    { file: 'src/a.js', line: 3, rule: 'AWS access key' },
    { file: 'src/b.js', line: 1, rule: 'GitHub token' },
  ]);
  assert.ok(!JSON.stringify(findings).includes(FAKE_AWS));
});

test('a line marked adf-allow-secret is skipped', () => {
  assert.strictEqual(matchLine(`example ${FAKE_AWS} <!-- adf-allow-secret -->`), null);
  assert.strictEqual(matchLine(`key ${FAKE_AWS}`), 'AWS access key');
});

test('secret files are recognised, templates are not', () => {
  for (const file of ['.env', 'app/.env.local', 'certs/server.pem', 'id_ed25519', 'config/secrets.yml']) {
    assert.ok(isSecretFile(file), file);
  }
  for (const file of ['.env.example', '.env.local.example', 'app/.env.sample', 'id_ed25519.pub', 'src/env.js', 'keys.md']) {
    assert.ok(!isSecretFile(file), file);
  }
});

test('extractCommitMessage handles -m, repeated -m, -am, heredocs and -F', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'commit-msg-'));
  fs.writeFileSync(path.join(dir, 'msg.txt'), 'fix: from file\n');
  assert.strictEqual(extractCommitMessage(`git commit -m "feat: add x"`, dir), 'feat: add x');
  assert.strictEqual(extractCommitMessage(`git add . && git commit -am 'fix: y' -m "body"`, dir), 'fix: y\n\nbody');
  assert.strictEqual(extractCommitMessage(`git commit --message='docs: z'`, dir), 'docs: z');
  assert.strictEqual(extractCommitMessage(`git commit -m "$(cat <<'EOF'\nchore: heredoc\n\nbody line\nEOF\n)"`, dir), 'chore: heredoc\n\nbody line');
  assert.strictEqual(extractCommitMessage('git commit -F msg.txt', dir), 'fix: from file\n');
  assert.strictEqual(extractCommitMessage(`git commit -m "$(cat <<'EOF'\nfix: handle "a; b" case\nEOF\n)"`, dir), 'fix: handle "a; b" case');
  assert.strictEqual(extractCommitMessage(`git commit -m "$(generate-message)"`, dir), null, 'an unevaluable substitution is not judged');
  assert.strictEqual(extractCommitMessage('git commit', dir), null);
  assert.strictEqual(extractCommitMessage('git status', dir), null);
});

test('checkCommitMessage flags non-conventional subjects and AI attribution', () => {
  assert.deepStrictEqual(checkCommitMessage('feat(api)!: drop v1\n\nbody'), []);
  assert.deepStrictEqual(checkCommitMessage('Merge branch main'), []);
  assert.match(checkCommitMessage('Added stuff')[0], /not a conventional commit/);
  assert.match(checkCommitMessage('fix: x\n\nCo-Authored-By: Claude <noreply@anthropic.com>')[0], /AI attribution/);
  assert.deepStrictEqual(checkCommitMessage('docs: describe the Claude Code harness'), [], 'mentioning a product is not attribution');
});

test('hook asks before committing a staged secret and lists file:line only', () => {
  const { dir, git } = makeRepo();
  fs.writeFileSync(path.join(dir, 'config.js'), `const k = "${FAKE_AWS}";\n`);
  fs.writeFileSync(path.join(dir, '.env'), 'X=1\n');
  git('add', '-f', 'config.js', '.env');
  const out = runHook(dir, `git commit -m 'feat: config'`);
  assert.strictEqual(out.permissionDecision, 'ask');
  assert.match(out.permissionDecisionReason, /config\.js:1 \(AWS access key\)/);
  assert.match(out.permissionDecisionReason, /\.env \(secret file\)/);
  assert.ok(!out.permissionDecisionReason.includes(FAKE_AWS));
});

test('hook stays silent for clean commits and non-commit commands', () => {
  const { dir, git } = makeRepo();
  fs.writeFileSync(path.join(dir, 'a.js'), 'const a = 1;\n');
  git('add', 'a.js');
  assert.strictEqual(runHook(dir, `git commit -m 'feat: a'`), null);
  fs.writeFileSync(path.join(dir, 'b.js'), `const k = "${FAKE_AWS}";\n`);
  git('add', 'b.js');
  assert.strictEqual(runHook(dir, 'git status'), null);
  assert.strictEqual(runHook(dir, 'echo "git commit later"'), null, 'a quoted mention is not a commit');
});

test('a credential embedded in a manifest URL asks, naming file:line and the rule but not the value', () => {
  const { dir, git } = makeRepo();
  const cargo = (userinfo) => `[dependencies.vdax_libs]\ngit = "https://${userinfo}@github.com/acme/vdax-libs"\ntag = "v1"\n`;
  fs.writeFileSync(path.join(dir, 'Cargo.toml'), cargo(FAKE_GITHUB));
  git('add', 'Cargo.toml');
  const out = runHook(dir, `git commit -m 'feat: cargo'`);
  assert.strictEqual(out.permissionDecision, 'ask');
  assert.match(out.permissionDecisionReason, /Cargo\.toml:2 \(credential in URL\)/);
  assert.ok(!out.permissionDecisionReason.includes(FAKE_GITHUB));

  // A long bare userinfo is a credential too
  const bare = 'q'.repeat(52);
  fs.writeFileSync(path.join(dir, 'package.json'), `{"dependencies":{"x":"git+https://${bare}@github.com/acme/x.git"}}\n`);
  git('add', 'package.json');
  const second = runHook(dir, `git commit -m 'feat: pkg'`);
  assert.match(second.permissionDecisionReason, /package\.json:1 \(credential in URL\)/);
  assert.ok(!second.permissionDecisionReason.includes(bare));
});

test('placeholders and plain URLs in manifests do not trip the credential check', () => {
  const { dir, git } = makeRepo();
  fs.writeFileSync(path.join(dir, 'Cargo.toml'), 'git = "https://${TOKEN}@github.com/acme/x"\nb = "https://<user>:<token>@h.io"\nc = "https://github.com/acme/y"\nd = "git@github.com:acme/z.git"\n');
  git('add', 'Cargo.toml');
  assert.strictEqual(runHook(dir, `git commit -m 'feat: cargo'`), null);
  assert.deepStrictEqual(scanDiff(['diff --git a/a b/a', '--- a/a', '+++ b/a', '@@ -0,0 +1 @@', `+x = "https://${FAKE_GITHUB}@h.io" # adf-allow-secret`].join('\n')), []);
});

test('scanning many lines does not skip any because of regex state', () => {
  const line = `url = "https://${FAKE_GITHUB}@github.com/a/b"`;
  const diff = ['diff --git a/c b/c', '--- a/c', '+++ b/c', '@@ -0,0 +1,3 @@', `+${line}`, `+${line}`, `+${line}`].join('\n');
  assert.deepStrictEqual(scanDiff(diff).map((f) => f.line), [1, 2, 3]);
});

test('git add && git commit scans untracked files before they are staged', () => {
  const { dir } = makeRepo();
  fs.writeFileSync(path.join(dir, 'token.js'), `t = "${FAKE_GITHUB}"\n`);
  const out = runHook(dir, `git add . && git commit -m 'feat: token'`);
  assert.strictEqual(out.permissionDecision, 'ask');
  assert.match(out.permissionDecisionReason, /token\.js:1 \(GitHub token\)/);
});

test('message format follows git.enforcement, and the older messageFormat still decides when set', () => {
  assert.strictEqual(runHook(makeRepo().dir, `git commit -m 'Added stuff'`).permissionDecision, 'ask');
  assert.strictEqual(runHook(makeRepo({ git: { enforcement: 'off' } }).dir, `git commit -m 'Added stuff'`), null);
  assert.strictEqual(runHook(makeRepo({ commitGuard: { messageFormat: false } }).dir, `git commit -m 'Added stuff'`), null);
  assert.strictEqual(runHook(makeRepo({ git: { enforcement: 'deny' } }).dir, `git commit -m 'Added stuff'`).permissionDecision, 'deny');
  const on = makeRepo({ commitGuard: { messageFormat: true } });
  const out = runHook(on.dir, `git commit -m 'Added stuff'`);
  assert.strictEqual(out.permissionDecision, 'deny');
  assert.match(out.permissionDecisionReason, /not a conventional commit/);
  assert.strictEqual(runHook(on.dir, `git commit -m 'feat: added stuff'`), null);
});

test('hooks.commit-guard=false and commitGuard.secrets=false turn the checks off', () => {
  for (const config of [{ hooks: { 'commit-guard': false } }, { commitGuard: { secrets: false } }]) {
    const { dir, git } = makeRepo(config);
    fs.writeFileSync(path.join(dir, 'k.js'), `k = "${FAKE_AWS}"\n`);
    git('add', 'k.js');
    assert.strictEqual(runHook(dir, `git commit -m 'feat: k'`), null, JSON.stringify(config));
  }
});

test('an added line starting with "++" is content, not a file header', () => {
  const diff = ['diff --git a/a.txt b/a.txt', '--- a/a.txt', '+++ b/a.txt', '@@ -0,0 +1,2 @@', '+++ counter', `+k = "${FAKE_AWS}"`].join('\n');
  assert.deepStrictEqual(scanDiff(diff), [{ file: 'a.txt', line: 2, rule: 'AWS access key' }]);
});

test('secrets are found whatever the diff prefix and path quoting settings', () => {
  const { dir, git } = makeRepo();
  git('config', 'diff.noprefix', 'true');
  git('config', 'diff.mnemonicPrefix', 'true');
  fs.writeFileSync(path.join(dir, 'café.js'), `k = "${FAKE_AWS}"\n`);
  git('add', 'café.js');
  const out = runHook(dir, `git commit -m 'feat: x'`);
  assert.match(out.permissionDecisionReason, /café\.js:1 \(AWS access key\)/);
});

test('git add <paths> scans only those paths, not every untracked file', () => {
  const { dir } = makeRepo();
  fs.writeFileSync(path.join(dir, 'clean.js'), 'const a = 1;\n');
  fs.writeFileSync(path.join(dir, 'fixture.js'), `k = "${FAKE_AWS}"\n`);
  assert.strictEqual(runHook(dir, `git add clean.js && git commit -m 'feat: clean'`), null);
  assert.strictEqual(runHook(dir, `git add fixture.js && git commit -m 'feat: f'`).permissionDecision, 'ask');
});

test('the message check accepts heredoc messages with quotes when enabled', () => {
  const { dir } = makeRepo({ commitGuard: { messageFormat: true } });
  assert.strictEqual(runHook(dir, `git commit -m "$(cat <<'EOF'\nRevert "feat: x"\n\nbody\nEOF\n)"`), null);
});

test('git add -f scans ignored files the force-add records', () => {
  const { dir, git } = makeRepo();
  fs.writeFileSync(path.join(dir, '.gitignore'), '.env\n');
  git('add', '.gitignore');
  git('commit', '-m', 'ignore env');
  fs.writeFileSync(path.join(dir, '.env'), 'X=1\n');
  assert.strictEqual(runHook(dir, `git add .env && git commit -m 'feat: env'`), null, 'git add without -f refuses an ignored file');
  assert.match(runHook(dir, `git add -f .env && git commit -m 'feat: env'`).permissionDecisionReason, /\.env \(secret file\)/);
});

test('git commit <paths> scans the unstaged changes of those paths', () => {
  const { dir } = makeRepo();
  fs.appendFileSync(path.join(dir, 'README.md'), `k = "${FAKE_AWS}"\n`);
  for (const command of [`git commit README.md -m 'docs: x'`, `git commit -m 'docs: x' -- README.md`]) {
    assert.match(runHook(dir, command).permissionDecisionReason, /README\.md:2 \(AWS access key\)/, command);
  }
  assert.strictEqual(runHook(dir, `git commit -m 'docs: README.md'`), null, 'the message is not a path');
});

test('stagingScopes skips option values when reading commit paths', () => {
  const { stagingScopes } = require('../commit-guard.cjs');
  const cwd = path.resolve('/tmp/repo');
  assert.deepStrictEqual(stagingScopes(`git commit --author 'A <a@b.c>' -m msg src/a.js`, cwd),
    [{ cwd, scope: { tracked: 'head', untracked: false, ignored: false, commitAll: false, bulkAdds: [], paths: ['src/a.js'] } }]);
  assert.deepStrictEqual(stagingScopes(`git commit -m msg`, cwd), [{ cwd, scope: { tracked: 'cached', untracked: false, ignored: false, commitAll: false, bulkAdds: [], paths: null } }]);
  assert.deepStrictEqual(stagingScopes(`cd pkg && git add a.js && git commit -m msg`, cwd).map((e) => e.cwd), [path.join(cwd, 'pkg')]);
  assert.deepStrictEqual(stagingScopes(`git add -A && git commit -m a && git add . && git commit -m b && git add :/`, cwd)[0].scope.bulkAdds, [['-A'], ['.']]);
});

test('file names with spaces are reported without git\'s trailing tab', () => {
  const diff = ['diff --git a/my file.js b/my file.js', '--- /dev/null', '+++ b/my file.js\t', '@@ -0,0 +1 @@', `+k = "${FAKE_AWS}"`].join('\n');
  assert.deepStrictEqual(scanDiff(diff), [{ file: 'my file.js', line: 1, rule: 'AWS access key' }]);
});

test('subject length, trailing period, path types, commit -a and direct commits on main', () => {
  const { dir, git } = makeRepo({ git: { commit: { pathTypes: { 'lib/': ['feat', 'fix'] } } } });
  const long = 'feat: ' + 'x'.repeat(80);
  assert.match(runHook(dir, `git commit -m '${long}'`).permissionDecisionReason, /86 characters; keep it within 72/);
  assert.match(runHook(dir, `git commit -m 'fix: a thing.'`).permissionDecisionReason, /ends with a period/);

  fs.mkdirSync(path.join(dir, 'lib'));
  fs.writeFileSync(path.join(dir, 'lib', 'x.js'), '1\n');
  git('add', 'lib/x.js');
  assert.match(runHook(dir, `git commit -m 'docs: x'`).permissionDecisionReason, /A docs commit may not touch lib\/ \(allowed there: feat, fix\): lib\/x\.js/);
  assert.strictEqual(runHook(dir, `git commit -m 'feat: x'`), null);

  fs.appendFileSync(path.join(dir, 'README.md'), 'more\n');
  assert.match(runHook(dir, `git commit -am 'feat: x'`).permissionDecisionReason, /"git commit -a" commits every tracked change/);

  git('checkout', '-q', 'main');
  const onMain = runHook(dir, `git commit -m 'feat: x'`);
  assert.strictEqual(onMain.permissionDecision, 'ask');
  assert.match(onMain.permissionDecisionReason, /commits on main[\s\S]*outside: lib\/x\.js/);
  git('reset', '-q');
  fs.mkdirSync(path.join(dir, 'docs'));
  fs.writeFileSync(path.join(dir, 'docs', 'a.md'), '# a\n');
  git('add', 'docs/a.md');
  assert.strictEqual(runHook(dir, `git commit -m 'chore(docs): add a'`), null);
});

test('an inline cd or git -C does not hide a secret from the scan', () => {
  const { dir } = makeRepo();
  fs.mkdirSync(path.join(dir, 'pkg', 'src'), { recursive: true });
  fs.writeFileSync(path.join(dir, 'pkg', 'src', 'config.ts'), `const k = "${FAKE_AWS}";\n`);
  for (const command of [
    `git add pkg/src/config.ts && git commit -m 'feat: x'`,
    `cd pkg && git add src/config.ts && git commit -m 'feat: x'`,
    `git -C pkg add src/config.ts && git -C pkg commit -m 'feat: x'`,
    `(cd pkg && git add . && git commit -m 'feat: x')`,
  ]) {
    const out = runHook(dir, command);
    assert.ok(out, command);
    assert.strictEqual(out.permissionDecision, 'ask', command);
    assert.match(out.permissionDecisionReason, /config\.ts:1 \(AWS access key\)/, command);
  }
});

test('git -C commit still has its message checked', () => {
  const { dir } = makeRepo();
  const out = runHook(dir, `git -C ${dir} commit --allow-empty -m 'Added stuff'`);
  assert.match(out.permissionDecisionReason, /not a conventional commit/);
});

test('a cd target the text resolves is scanned, one it does not is reported as not scanned', () => {
  const { dir } = makeRepo();
  fs.writeFileSync(path.join(dir, 'config.js'), `const k = "${FAKE_AWS}";\n`);
  require('node:child_process').execFileSync('git', ['add', 'config.js'], { cwd: dir });
  for (const command of [`cd "$PWD" && git commit -m 'feat: x'`, `cd \`pwd\` && git commit -m 'feat: x'`]) {
    const out = runHook(dir, command);
    assert.ok(out, command);
    assert.strictEqual(out.permissionDecision, 'ask', command);
    assert.match(out.permissionDecisionReason, /config\.js:1 \(AWS access key\)/, command);
  }
  for (const command of [
    `cd "$(git rev-parse --show-toplevel)" && git commit -m 'feat: x'`,
    `cd ~ && cd - && git commit -m 'feat: x'`,
    `cd $SOME_DIR && git commit -m 'feat: x'`,
  ]) {
    const out = runHook(dir, command);
    assert.ok(out, command);
    assert.strictEqual(out.permissionDecision, 'ask', command);
    assert.match(out.permissionDecisionReason, /not scanned for secrets/, command);
    assert.doesNotMatch(out.permissionDecisionReason, /config\.js/, command);
  }
});

test('~ and $HOME in a cd target move the scan to the home directory', () => {
  const os = require('node:os');
  const { parseCommands } = require('../lib/git-command-parser.cjs');
  assert.strictEqual(parseCommands('cd ~/repo && git commit -m x', '/w')[0].cwd, path.join(os.homedir(), 'repo'));
  assert.strictEqual(parseCommands('cd $HOME/repo && git commit -m x', '/w')[0].cwd, path.join(os.homedir(), 'repo'));
  assert.strictEqual(parseCommands('cd sub && cd $PWD/x && git commit -m x', '/w')[0].cwd, path.join('/w', 'sub', 'x'));
});

test('an unscannable commit directory asks instead of passing silently', () => {
  const missing = path.join(os.tmpdir(), 'commit-guard-missing-' + process.pid);
  const here = fs.mkdtempSync(path.join(os.tmpdir(), 'commit-guard-here-'));
  cleanup.push(here);
  const out = runHook(here, `cd ${missing} && git commit -m 'feat: x'`);
  assert.ok(out);
  assert.strictEqual(out.permissionDecision, 'ask');
  assert.match(out.permissionDecisionReason, /not scanned for secrets/);
});

/** Stages a key line and over 32 MB of plain text, more than the scanner reads in one diff. */
function stageKeyAndHugeDiff(dir) {
  const git = (...args) => execFileSync('git', args, { cwd: dir, stdio: 'ignore' });
  fs.writeFileSync(path.join(dir, 'key.txt'), `aws = "${FAKE_AWS}"\n`);
  fs.writeFileSync(path.join(dir, 'dump.sql'), 'INSERT INTO t VALUES (1, \'filler filler filler\');\n'.repeat(700 * 1024));
  git('add', 'key.txt', 'dump.sql');
}

test('a repository whose scan fails is reported with the cause, at the secret level', () => {
  const { dir } = makeRepo({ commitGuard: { messageFormat: true } });
  cleanup.push(dir);
  stageKeyAndHugeDiff(dir);
  const ask = runHook(dir, `git commit -m 'feat: dump'`);
  assert.strictEqual(ask.permissionDecision, 'ask');
  assert.match(ask.permissionDecisionReason, /could not be scanned for secrets: the staged text changes are larger than the scanner can read at once \(32 MB\)/);
  assert.doesNotMatch(ask.permissionDecisionReason, /Could not work out which repository/);

  const deny = runHook(dir, `git commit -m 'feat: dump'`, { ADF_MODE: 'auto' });
  assert.strictEqual(deny.permissionDecision, 'deny');
  assert.match(deny.permissionDecisionReason, /^Stop and tell the user; the remedies are a person's/m);
  assert.doesNotMatch(deny.permissionDecisionReason, /approve/, 'Claude reads the deny reason: no remedy it could apply itself');

  const message = runHook(dir, `git commit -m 'Dump.'`);
  assert.strictEqual(message.permissionDecision, 'deny', 'the workflow checks still run when the scan fails');
  assert.match(message.permissionDecisionReason, /Commit message rejected/);
  assert.match(message.permissionDecisionReason, /could not be scanned for secrets/);
});

test('a nested repository whose scan fails is not swapped for the session repository', () => {
  const { dir: root } = makeRepo();
  cleanup.push(root);
  fs.writeFileSync(path.join(root, '.gitignore'), 'services/\n');
  const member = path.join(root, 'services', 'api');
  fs.mkdirSync(path.join(member, 'src'), { recursive: true });
  const git = (...args) => execFileSync('git', args, { cwd: member, stdio: 'ignore' });
  git('init', '--initial-branch=main');
  git('config', 'user.email', 'test@example.com');
  git('config', 'user.name', 'Test');
  git('checkout', '-q', '-b', 'feat/x');
  stageKeyAndHugeDiff(member);
  for (const command of [`git -C services/api commit -m 'feat: x'`, `cd services/api && git commit -m 'feat: x'`, `cd services/api/src && git commit -m 'feat: x'`]) {
    for (const [env, level] of [[{}, 'ask'], [{ ADF_MODE: 'auto' }, 'deny']]) {
      const out = runHook(root, command, env);
      assert.ok(out, `${command} ${level}: the clean session repo must not stand in for the member`);
      assert.strictEqual(out.permissionDecision, level, command);
      assert.match(out.permissionDecisionReason, new RegExp(`staged changes in ${member.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(/src)? could not be scanned`), command);
    }
  }
});

test('git -C with a quoted path that has spaces is still guarded', () => {
  const { dir } = makeRepo();
  const spaced = path.join(dir, 'my repo');
  fs.mkdirSync(spaced);
  const git = (...args) => execFileSync('git', args, { cwd: spaced, stdio: 'ignore' });
  git('init', '--initial-branch=main');
  git('config', 'user.email', 'test@example.com');
  git('config', 'user.name', 'Test');
  git('checkout', '-q', '-b', 'feat/x');
  fs.writeFileSync(path.join(spaced, 'k.js'), `k = "${FAKE_AWS}"\n`);
  git('add', 'k.js');
  const out = runHook(dir, `git -C "my repo" commit -m 'feat: x'`);
  assert.ok(out);
  assert.match(out.permissionDecisionReason, /k\.js:1 \(AWS access key\)/);
});

test('pushd and --git-dir move the scan to the repository they name', () => {
  const { dir } = makeRepo();
  try {
    const inner = path.join(dir, 'pkg');
    fs.mkdirSync(inner);
    const git = (...args) => execFileSync('git', args, { cwd: inner, stdio: 'ignore' });
    git('init', '--initial-branch=main');
    git('config', 'user.email', 'test@example.com');
    git('config', 'user.name', 'Test');
    git('checkout', '-q', '-b', 'feat/x');
    fs.writeFileSync(path.join(inner, 'k.js'), `k = "${FAKE_AWS}"\n`);
    git('add', 'k.js');
    for (const command of [
      `pushd pkg && git commit -m 'feat: x'`,
      `git --git-dir=pkg/.git commit -m 'feat: x'`,
    ]) {
      const out = runHook(dir, command);
      assert.ok(out, command);
      assert.match(out.permissionDecisionReason, /k\.js:1 \(AWS access key\)/, command);
    }
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('an earlier git add --all is reported as a bulk add, not as git commit -a', () => {
  const { dir } = makeRepo({ git: { commit: { pathTypes: { 'lib/': ['feat', 'fix'] } } } });
  try {
    fs.appendFileSync(path.join(dir, 'README.md'), 'more\n');
    for (const add of ['--all', '-A']) {
      const reason = runHook(dir, `git add ${add} && git commit -m 'feat: x'`).permissionDecisionReason;
      assert.match(reason, new RegExp(`^Git workflow \\(docs/conventions/git-workflow\\.md\\):\n"git add ${add}" stages everything`));
      assert.doesNotMatch(reason, /"git commit -a"/);
    }
    assert.match(runHook(dir, `git commit --all -m 'feat: x'`).permissionDecisionReason, /"git commit -a"/);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('a bulk add before the commit shares one reason with the secret scan', () => {
  const { dir } = makeRepo();
  try {
    fs.writeFileSync(path.join(dir, 'k.js'), `const k = "${FAKE_AWS}";\n`);
    const out = runHook(dir, `git add -A && git commit -m 'feat: x'`);
    assert.strictEqual(out.permissionDecision, 'ask');
    assert.match(out.permissionDecisionReason, /"git add -A" stages everything/);
    assert.match(out.permissionDecisionReason, /This commit would record secrets:\n {2}- k\.js:1 \(AWS access key\)/);
    assert.ok(!out.permissionDecisionReason.includes(FAKE_AWS));
    assert.doesNotMatch(runHook(dir, `git commit -m 'feat: x' && git add -A`)?.permissionDecisionReason || '', /stages everything/, 'an add after the commit is git-flow-guard\'s');
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('the bulk add follows the level in auto mode, and stays with git-flow-guard when that hook is off', () => {
  const cases = [
    [undefined, { ADF_MODE: 'auto' }, false], // auto turns the ask level off
    [{ git: { enforcement: 'deny' } }, { ADF_MODE: 'auto' }, true], // a deny stays, in the one reason
    [{ hooks: { 'git-flow-guard': false } }, {}, false],
  ];
  for (const [config, env, reported] of cases) {
    const { dir } = makeRepo(config);
    try {
      fs.writeFileSync(path.join(dir, 'k.js'), `const k = "${FAKE_AWS}";\n`);
      const out = runHook(dir, `git add -A && git commit -m 'feat: x'`, env);
      const label = JSON.stringify([config, env]);
      assert.strictEqual(out.permissionDecision, env.ADF_MODE ? 'deny' : 'ask', label);
      assert.match(out.permissionDecisionReason, /k\.js:1 \(AWS access key\)/);
      assert.strictEqual(/stages everything/.test(out.permissionDecisionReason), reported, label);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  }
});

const cleanup = [SCRATCH];
// A hook run with HOME at the system temp dir writes `.claude/` there, which every fixture then reads as its project root
test.after(() => assert.ok(!fs.existsSync(path.join(os.tmpdir(), '.claude')), 'a test wrote .claude/ into the system temp dir'));
test.after(() => cleanup.forEach((d) => fs.rmSync(d, { recursive: true, force: true })));

test('--work-tree is reported as not scanned: the commit may record another work tree', () => {
  const { dir, git } = makeRepo();
  try {
    fs.writeFileSync(path.join(dir, 'config.js'), `k = "${FAKE_AWS}"\n`);
    git('add', 'config.js');
    const elsewhere = fs.mkdtempSync(path.join(os.tmpdir(), 'commit-guard-tree-'));
    cleanup.push(elsewhere);
    execFileSync('git', ['init', '-q', elsewhere]); // another repository, which git does not consult here
    for (const command of [
      `git --work-tree=${elsewhere} commit -m 'feat: x'`,
      `git --work-tree ${elsewhere} commit -m 'feat: x'`,
      `git --git-dir pkg/.git --work-tree pkg commit -m 'feat: x'`,
    ]) {
      const out = runHook(dir, command);
      assert.ok(out, command);
      assert.match(out.permissionDecisionReason, /not scanned for secrets.*--work-tree/s, command);
    }
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

// A commit in a workspace member follows the member's rules, whichever directory the session started in
test('a commit in a workspace member follows the member rules, not the workspace rules', () => {
  const { memberGitWorkspace, setManifestMember, writeAdfConfig } = require('./fixtures/member-git-fixtures.cjs');
  const t = { after: (fn) => process.on('exit', fn) };
  const ws = memberGitWorkspace(t);
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'commit-guard-home-'));
  process.on('exit', () => fs.rmSync(home, { recursive: true, force: true }));
  const run = (cwd, command, projectDir = ws.root) => {
    const result = spawnSync('node', [HOOK], {
      input: JSON.stringify({ hook_event_name: 'PreToolUse', tool_name: 'Bash', tool_input: { command }, cwd }),
      encoding: 'utf8', cwd, env: { ...process.env, HOME: home, CLAUDE_PROJECT_DIR: projectDir, ADF_TELEMETRY: '0', ADF_HOOK_LOG_DIR: path.join(SCRATCH, 'logs') },
    });
    assert.strictEqual(result.status, 0, result.stderr);
    return result.stdout.trim() ? JSON.parse(result.stdout).hookSpecificOutput : null;
  };
  const order = ws.members.order;
  const stage = (rel, content) => {
    fs.mkdirSync(path.dirname(path.join(order, rel)), { recursive: true });
    fs.writeFileSync(path.join(order, rel), content);
    execFileSync('git', ['add', rel], { cwd: order, stdio: 'ignore' });
  };
  // The workspace turns the commit checks off; the member (no config, manifest flow off, enforcement ask) keeps them
  writeAdfConfig(ws.root, { git: { flow: 'trunk', enforcement: 'off' } });

  const all = run(ws.root, `git -C services/order commit -a -m 'feat: x'`);
  assert.strictEqual(all.permissionDecision, 'ask');
  assert.match(all.permissionDecisionReason, /"git commit -a" commits every tracked change/);
  assert.strictEqual(run(order, `git commit -a -m 'feat: x'`, order).permissionDecision, 'ask', 'same rules from a session launched in the member');
  const bulk = run(ws.root, `git -C services/order add -A && git -C services/order commit -m 'feat: x'`);
  assert.match(bulk.permissionDecisionReason, /^Git workflow \(member order: [^\n]*\):\n"git add -A" stages everything/m, 'the member rules label');

  stage('deploy.pem', '-----BEGIN PRIVATE KEY-----\nabc\n-----END PRIVATE KEY-----\n'); // adf-allow-secret
  const secret = run(ws.root, `git -C services/order commit -m 'feat: x'`);
  assert.strictEqual(secret.permissionDecision, 'ask');
  assert.match(secret.permissionDecisionReason, /deploy\.pem \(secret file\)/);
  execFileSync('git', ['restore', '--staged', 'deploy.pem'], { cwd: order, stdio: 'ignore' });

  // Member config with a release-train: commits on main only go through on the member's direct-push paths
  writeAdfConfig(order, { git: { flow: 'release-train', mainBranch: 'main', directPush: { paths: ['notes/**'] } } });
  stage('notes/a.md', '# a\n');
  assert.strictEqual(run(ws.root, `git -C services/order commit -m 'chore: add notes'`), null);
  execFileSync('git', ['restore', '--staged', 'notes/a.md'], { cwd: order, stdio: 'ignore' });
  stage('README.md', '# order\n');
  const outside = run(ws.root, `git -C services/order commit -m 'chore: readme'`);
  assert.strictEqual(outside.permissionDecision, 'ask');
  assert.match(outside.permissionDecisionReason, /commits on main[\s\S]*outside: README\.md/);

  // Manifest rules are used when the member has no config of its own
  fs.rmSync(path.join(order, '.claude'), { recursive: true });
  setManifestMember(ws.root, 'order', { git: { flow: 'trunk', enforcement: 'ask', mainBranch: 'main' } });
  stage('src/app.js', 'x\n');
  assert.match(run(ws.root, `git -C services/order commit -m 'chore: app'`).permissionDecisionReason, /commits on main[\s\S]*outside: src\/app\.js/);
});

test('commitGuard.secrets of the repo being committed in decides, not the session project', () => {
  const { memberGitWorkspace, writeAdfConfig } = require('./fixtures/member-git-fixtures.cjs');
  const t = { after: (fn) => process.on('exit', fn) };
  const ws = memberGitWorkspace(t);
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'commit-guard-home-'));
  process.on('exit', () => fs.rmSync(home, { recursive: true, force: true }));
  const run = (cwd, command, projectDir) => {
    const result = spawnSync('node', [HOOK], {
      input: JSON.stringify({ hook_event_name: 'PreToolUse', tool_name: 'Bash', tool_input: { command }, cwd }),
      encoding: 'utf8', cwd, env: { ...process.env, HOME: home, CLAUDE_PROJECT_DIR: projectDir, ADF_TELEMETRY: '0', ADF_HOOK_LOG_DIR: path.join(SCRATCH, 'logs') },
    });
    assert.strictEqual(result.status, 0, result.stderr);
    return result.stdout.trim() ? JSON.parse(result.stdout).hookSpecificOutput : null;
  };
  const order = ws.members.order;
  fs.writeFileSync(path.join(order, 'deploy.pem'), '-----BEGIN PRIVATE KEY-----\nabc\n-----END PRIVATE KEY-----\n'); // adf-allow-secret
  execFileSync('git', ['add', 'deploy.pem'], { cwd: order, stdio: 'ignore' });
  const commit = `git -C services/order commit -m 'feat: x'`;

  writeAdfConfig(ws.root, { commitGuard: { secrets: false } });
  assert.match(run(ws.root, commit, ws.root).permissionDecisionReason, /deploy\.pem \(secret file\)/, 'the workspace setting does not switch off a member scan');
  writeAdfConfig(ws.root, {});
  writeAdfConfig(order, { commitGuard: { secrets: false } });
  assert.strictEqual(run(ws.root, commit, ws.root), null, "the member's own setting applies from a workspace session");
});

test('files under commitGuard.allowSecretFiles are skipped, names and lines, staged or untracked', () => {
  const { dir, git } = makeRepo({ commitGuard: { allowSecretFiles: ['test/fixtures/**', 'certs/dev.pem'] } });
  fs.mkdirSync(path.join(dir, 'test', 'fixtures'), { recursive: true });
  fs.mkdirSync(path.join(dir, 'certs'));
  fs.writeFileSync(path.join(dir, 'test', 'fixtures', 'keys.js'), `k = "${FAKE_AWS}"\n`);
  fs.writeFileSync(path.join(dir, 'test', 'fixtures', '.env'), 'X=1\n');
  fs.writeFileSync(path.join(dir, 'certs', 'dev.pem'), 'pem\n');
  git('add', '-f', 'test', 'certs');
  assert.strictEqual(runHook(dir, `git commit -m 'test: fixtures'`), null);
  fs.writeFileSync(path.join(dir, 'test', 'fixtures', 'more.js'), `k = "${FAKE_GITHUB}"\n`);
  assert.strictEqual(runHook(dir, `git add test/fixtures/more.js && git commit -m 'test: more'`), null, 'untracked files under the allowlist pass too');
  fs.writeFileSync(path.join(dir, 'real.js'), `k = "${FAKE_AWS}"\n`);
  git('add', 'real.js');
  assert.match(runHook(dir, `git commit -m 'feat: real'`).permissionDecisionReason, /real\.js:1 \(AWS access key\)/);
});

test('a -diff file and a type change are scanned, a binary gets the name check only', () => {
  const { dir, git } = makeRepo();
  fs.writeFileSync(path.join(dir, '.gitattributes'), '*.dat -diff\n');
  fs.writeFileSync(path.join(dir, 'blob.dat'), `k = "${FAKE_AWS}"\n`);
  fs.writeFileSync(path.join(dir, 'real.bin'), Buffer.concat([Buffer.from([0, 1, 2]), Buffer.from(`k = "${FAKE_AWS}"\n`)]));
  fs.writeFileSync(path.join(dir, 'server.pem'), Buffer.from([0, 1, 2, 3]));
  git('add', '.gitattributes', 'blob.dat', 'real.bin', 'server.pem');
  const out = runHook(dir, `git commit -m 'feat: blobs'`);
  assert.match(out.permissionDecisionReason, /blob\.dat:1 \(AWS access key\)/, 'found from the staged blob');
  assert.match(out.permissionDecisionReason, /server\.pem \(secret file\)/);
  assert.doesNotMatch(out.permissionDecisionReason, /real\.bin/);

  git('reset', '-q');
  for (const file of ['blob.dat', 'real.bin', 'server.pem', '.gitattributes']) fs.rmSync(path.join(dir, file));
  fs.symlinkSync('README.md', path.join(dir, 'link'));
  git('add', 'link');
  git('commit', '-q', '-m', 'add link');
  fs.rmSync(path.join(dir, 'link'));
  fs.writeFileSync(path.join(dir, 'link'), `k = "${FAKE_GITHUB}"\n`);
  git('add', 'link');
  assert.match(runHook(dir, `git commit -m 'fix: link'`).permissionDecisionReason, /link:1 \(GitHub token\)/, 'symlink to file is a type change');
});

test('a staged binary over the diff buffer does not make auto mode deny', () => {
  const { dir, git } = makeRepo();
  fs.writeFileSync(path.join(dir, 'big.bin'), Buffer.alloc(40 * 1024 * 1024));
  git('add', 'big.bin');
  assert.strictEqual(runHook(dir, `git commit -m 'feat: big'`, { ADF_MODE: 'auto' }), null);
  assert.strictEqual(runHook(dir, `git commit -m 'feat: big'`), null);
});

test('a name no scan covered is listed as not scanned, and git add of a new file is not', () => {
  const { hidingGitEnv } = require('./fixtures/diff-header-hiding-git.cjs');
  const { dir, git } = makeRepo();
  fs.writeFileSync(path.join(dir, 'hidden.js'), 'const a = 1;\n');
  git('add', '-A');
  const hide = hidingGitEnv('hidden.js');
  const ask = runHook(dir, `git commit -m 'feat: odd'`, hide);
  assert.strictEqual(ask.permissionDecision, 'ask');
  assert.match(ask.permissionDecisionReason, /could not be scanned for secrets/);
  assert.match(ask.permissionDecisionReason, /adf-allow-secret/, 'the user reads the remedies at ask');

  const deny = runHook(dir, `git commit -m 'feat: odd'`, { ...hide, ADF_MODE: 'auto' });
  assert.strictEqual(deny.permissionDecision, 'deny');
  assert.match(deny.permissionDecisionReason, /could not be scanned for secrets/);
  assert.match(deny.permissionDecisionReason, /^Stop and tell the user; the remedies are a person's/m);
  assert.doesNotMatch(deny.permissionDecisionReason, /adf-allow-secret|commitGuard|--no-verify/, 'Claude reads the deny reason: no remedy it could apply itself');

  git('reset', '-q');
  fs.rmSync(path.join(dir, 'hidden.js'));
  fs.writeFileSync(path.join(dir, 'fresh.js'), 'const b = 2;\n');
  assert.strictEqual(runHook(dir, `git add fresh.js && git commit -m 'feat: fresh'`), null, 'untracked names are read from disk, never unscanned');
});

test('a secret reason at deny level lists findings and names no remedy', () => {
  const { dir, git } = makeRepo();
  fs.writeFileSync(path.join(dir, 'k.js'), `k = "${FAKE_AWS}"\n`);
  git('add', 'k.js');
  const deny = runHook(dir, `git commit -m 'feat: k'`, { ADF_MODE: 'auto' });
  assert.match(deny.permissionDecisionReason, /k\.js:1 \(AWS access key\)/);
  assert.doesNotMatch(deny.permissionDecisionReason, /adf-allow-secret|commitGuard|--no-verify|uninstall/);
  assert.match(deny.permissionDecisionReason, /Stop and tell the user/);
  const ask = runHook(dir, `git commit -m 'feat: k'`);
  assert.match(ask.permissionDecisionReason, /adf-allow-secret/);
  assert.match(ask.permissionDecisionReason, /commitGuard\.allowSecretFiles/);
});

test('a -diff file is read from its first megabyte of the staged blob', () => {
  const { dir, git } = makeRepo();
  fs.writeFileSync(path.join(dir, '.gitattributes'), '*.dat -diff\n');
  const filler = 'x'.repeat(99) + '\n';
  fs.writeFileSync(path.join(dir, 'head.dat'), `k = "${FAKE_AWS}"\n${filler.repeat(30000)}`);
  fs.writeFileSync(path.join(dir, 'tail.dat'), `${filler.repeat(30000)}k = "${FAKE_GITHUB}"\n`);
  git('add', '.gitattributes', 'head.dat', 'tail.dat');
  const reason = runHook(dir, `git commit -m 'feat: dat'`).permissionDecisionReason;
  assert.match(reason, /head\.dat:1 \(AWS access key\)/, 'the partial read keeps the first megabyte');
  assert.doesNotMatch(reason, /tail\.dat/, 'a value past the first megabyte is outside the limit untracked files have');
});

test('the scan holds when git reads pathspecs literally, and from a subdirectory with diff.relative', () => {
  const { dir, git } = makeRepo();
  fs.writeFileSync(path.join(dir, 'k.js'), `k = "${FAKE_AWS}"\n`);
  git('add', 'k.js');
  for (const name of ['GIT_LITERAL_PATHSPECS', 'GIT_GLOB_PATHSPECS', 'GIT_NOGLOB_PATHSPECS', 'GIT_ICASE_PATHSPECS']) {
    const out = runHook(dir, `git commit -m 'feat: k'`, { [name]: '1' });
    assert.match(out.permissionDecisionReason, /k\.js:1 \(AWS access key\)/, name);
  }
  git('reset', '-q');
  git('config', 'diff.relative', 'true');
  fs.mkdirSync(path.join(dir, 'sub'));
  fs.writeFileSync(path.join(dir, 'sub', 'b.js'), `k = "${FAKE_GITHUB}"\n`);
  git('add', 'k.js', 'sub/b.js');
  const reason = runHook(dir, `cd sub && git commit -m 'feat: k'`).permissionDecisionReason;
  assert.match(reason, /k\.js:1 \(AWS access key\)/, 'a file above the directory is scanned');
  assert.match(reason, /sub\/b\.js:1 \(GitHub token\)/, 'names are relative to the top level');
});

test('work-tree files over a megabyte are read as far as the cap, never skipped', () => {
  const { dir, git } = makeRepo();
  const filler = 'x'.repeat(99) + '\n';
  fs.writeFileSync(path.join(dir, '.gitattributes'), '*.dat -diff\n');
  fs.writeFileSync(path.join(dir, 'f.dat'), 'clean\n');
  git('add', '.gitattributes', 'f.dat');
  git('commit', '-q', '-m', 'add dat');
  fs.writeFileSync(path.join(dir, 'f.dat'), `k = "${FAKE_AWS}"\n${filler.repeat(12000)}`);
  assert.match(runHook(dir, `git commit -am 'fix: dat'`).permissionDecisionReason, /f\.dat:1 \(AWS access key\)/, 'a tracked -diff file, unstaged');
  const auto = runHook(dir, `git commit -am 'fix: dat'`, { ADF_MODE: 'auto' });
  assert.strictEqual(auto.permissionDecision, 'deny', 'auto mode refuses it');
  assert.match(auto.permissionDecisionReason, /f\.dat:1 \(AWS access key\)/);
  git('checkout', '--', 'f.dat');
  fs.writeFileSync(path.join(dir, 'big-new.txt'), `k = "${FAKE_GITHUB}"\n${filler.repeat(12000)}`);
  assert.match(runHook(dir, `git add big-new.txt && git commit -m 'feat: big'`).permissionDecisionReason, /big-new\.txt:1 \(GitHub token\)/, 'a new file');
  assert.strictEqual(runHook(dir, `git add big-new.txt && git commit -m 'feat: big'`, { ADF_MODE: 'auto' }).permissionDecision, 'deny');
});

test('hundreds of clean untracked files are allowed, in auto mode too', () => {
  const { dir } = makeRepo();
  fs.mkdirSync(path.join(dir, 'gen'));
  for (let i = 0; i < 300; i++) fs.writeFileSync(path.join(dir, 'gen', `f${i}.txt`), `${i}\n`);
  assert.strictEqual(runHook(dir, `git add gen/ && git commit -m 'feat: gen'`), null);
  assert.strictEqual(runHook(dir, `git add gen/ && git commit -m 'feat: gen'`, { ADF_MODE: 'auto' }), null);
  fs.writeFileSync(path.join(dir, 'gen', 'k.txt'), `k = "${FAKE_AWS}"\n`);
  assert.match(runHook(dir, `git add gen/ && git commit -m 'feat: gen'`).permissionDecisionReason, /gen\/k\.txt:1 \(AWS access key\)/);
});

test('several -diff files of different sizes are read in one pass and each found', () => {
  const { dir, git } = makeRepo();
  const filler = 'x'.repeat(99) + '\n';
  fs.writeFileSync(path.join(dir, '.gitattributes'), '*.dat -diff\n');
  fs.writeFileSync(path.join(dir, 'a.dat'), `k = "${FAKE_AWS}"\n`);
  fs.writeFileSync(path.join(dir, 'b.dat'), `k = "${FAKE_GITHUB}"\n${filler.repeat(30000)}`);
  fs.writeFileSync(path.join(dir, 'c.dat'), 'clean\n');
  fs.writeFileSync(path.join(dir, 'd.dat'), '');
  fs.writeFileSync(path.join(dir, 'e with space.dat'), `k = "${FAKE_AWS}"\n`);
  git('add', '.gitattributes', 'a.dat', 'b.dat', 'c.dat', 'd.dat', 'e with space.dat');
  const reason = runHook(dir, `git commit -m 'feat: dat'`).permissionDecisionReason;
  assert.match(reason, /a\.dat:1 \(AWS access key\)/);
  assert.match(reason, /b\.dat:1 \(GitHub token\)/);
  assert.match(reason, /e with space\.dat:1 \(AWS access key\)/);
  assert.doesNotMatch(reason, /c\.dat|d\.dat|could not be scanned/);
});

test('a textconv driver neither hides staged lines nor makes a clean commit fail', () => {
  const { dir, git } = makeRepo();
  // A driver that prints nothing would hide every staged line from a converted diff
  fs.mkdirSync(path.join(dir, '.git', 'info'), { recursive: true });
  fs.writeFileSync(path.join(dir, '.git', 'info', 'attributes'), '* diff=nul\n*.sec diff=crypt\n');
  git('config', 'diff.nul.textconv', 'true');
  fs.writeFileSync(path.join(dir, 'k.js'), `k = "${FAKE_AWS}"\n`);
  git('add', 'k.js');
  assert.match(runHook(dir, `git commit -m 'feat: k'`).permissionDecisionReason, /k\.js:1 \(AWS access key\)/, 'the staged line is scanned, not the driver output');
  git('reset', '-q');
  fs.rmSync(path.join(dir, 'k.js'));
  // A driver that cannot decrypt a clean file would make git diff fail
  git('config', 'diff.crypt.textconv', 'false');
  fs.writeFileSync(path.join(dir, 'a.sec'), 'clean\n');
  git('add', 'a.sec');
  assert.strictEqual(runHook(dir, `git commit -m 'feat: a'`), null);
});


// ---------------------------------------------------------------------------------------------
// A commit whose repository the command text does not prove is reported, never scanned elsewhere
// ---------------------------------------------------------------------------------------------

const STOP_TEXT = /Stop and tell the user; the remedies are a person's/;
const RETRY_TEXT = /You may fix this refusal yourself, once: nothing in the refused command ran, so repeat its git add <path> .*git -C \/absolute\/path commit .* If the commit is refused again, stop and tell the user\./;
const API_FINDING = /config\.js:1 \(AWS access key\)/;
const ROOT_FINDING = /root\.js:1 \(AWS access key\)/;

/**
 * A session repository that ignores `services/`, a nested repository `services/api` and a plain folder
 * `services/new`. The key is staged in the nested repository (`keyIn: 'nested'`, also written to
 * `services/new/config.js`) or in the session repository (`keyIn: 'session'`).
 */
function nestedFixture(keyIn) {
  const { dir, git } = makeRepo();
  cleanup.push(dir);
  fs.writeFileSync(path.join(dir, '.gitignore'), 'services/\n');
  git('add', '.gitignore');
  git('commit', '-m', 'ignore services');
  const api = path.join(dir, 'services', 'api');
  fs.mkdirSync(api, { recursive: true });
  const apiGit = initRepoAt(api);
  fs.mkdirSync(path.join(dir, 'services', 'new'));
  const keyLine = `const k = "${FAKE_AWS}";\n`;
  if (keyIn === 'nested') {
    fs.writeFileSync(path.join(api, 'config.js'), keyLine);
    apiGit('add', 'config.js');
    fs.writeFileSync(path.join(dir, 'services', 'new', 'config.js'), keyLine);
  } else {
    fs.writeFileSync(path.join(dir, 'root.js'), keyLine);
    git('add', 'root.js');
  }
  return { dir, api };
}

const HEREDOC_MESSAGE = `git commit -m "$(cat <<'EOF'\nfeat: add login (#12)\n\nIt's a body with (parentheses), "quotes" and \`ticks\`.\nEOF\n)"`;

test('forms whose directory the text proves are scanned in that directory', async (t) => {
  const { dir, api } = nestedFixture('nested');
  for (const command of [
    `D=services/api; cd $D && git commit -m 'feat: x'`,
    `cd "$(pwd)/services/api" && git commit -m 'feat: x'`,
    `builtin cd services/api && git commit -m 'feat: x'`,
    `{ cd services/api; git commit -m 'feat: x'; }`,
    `cd services/api && git commit -m 'feat: x'`,
    `cd $PWD/services/api && git commit -m 'feat: x'`,
    `git -C services/api commit -m 'feat: x'`,
    `pushd services/api && git commit -m 'feat: x'`,
    `cd $UNSET_DIR && cd ${api} && git commit -m 'feat: x'`,
    `env -C services/api git commit -m 'feat: x'`,
    `git init services/api && cd services/api && git commit -m 'feat: x'`,
  ]) {
    await t.test(command, () => {
      const out = runHook(dir, command);
      assert.ok(out, 'allowed with no output');
      assert.strictEqual(out.permissionDecision, 'ask');
      assert.match(out.permissionDecisionReason, API_FINDING);
      assert.doesNotMatch(out.permissionDecisionReason, /not scanned for secrets/);
    });
  }
});

const NOT_SCANNED_FORMS = [
  `cd - && git commit -m 'feat: x'`,
  `command cd services/api && git commit -m 'feat: x'`, // zsh runs `command cd` as the external cd: the directory differs by shell
  `cd "$(git rev-parse --show-toplevel)/services/api" && git commit -m 'feat: x'`,
  `D=a; D=services/api; cd $D && git commit -m 'feat: x'`,
  `(D=services/api); cd $D && git commit -m 'feat: x'`,
  `cd $UNSET_DIR && git commit -m 'feat: x'`,
  `cd services/new && git init && git add . && git commit -m 'feat: x'`,
  `for d in services/api; do cd $d && git commit -m 'feat: x'; done`,
  `if true; then cd services/api; fi; git commit -m 'feat: x'`,
  `git -C "$UNSET_DIR/.." commit -m 'feat: x'`,
  `GIT_DIR=services/api/.git git commit -m 'feat: x'`,
  `cd ~nobody/x && git commit -m 'feat: x'`,
  `git add -A && sh -c "cd services/api && git commit -m 'feat: x'"`,
  `git status && bash -lc "cd services/api && git commit -m 'feat: x'"`,
  `git status && env -S 'git commit -m x'`,
  `git submodule foreach 'git commit -m x'`,
  `git rebase -x 'git commit --amend --no-edit' HEAD~1`,
  `git status && find services -name api -exec sh -c 'cd {} && git commit -m x' \\;`,
  `cat > f <<'END MSG'\ncd services/api\nEND MSG\ngit commit -m 'feat: x'`,
];

// Not a question of the directory: a commit written out as `git -C <dir> commit` would be a different commit
const NO_RETRY_FORMS = new Set(NOT_SCANNED_FORMS.filter((c) => /GIT_DIR=|env -S|submodule foreach|rebase -x|find services/.test(c)));

test('a commit whose repository or index is set apart from its directory, or that cannot be read, gets no remedy at deny', () => {
  const { dir } = nestedFixture('nested');
  assert.strictEqual(NO_RETRY_FORMS.size, 5);
  for (const command of [
    `export GIT_INDEX_FILE=/tmp/i; git add a.js; git commit -m 'feat: x'`,
    `cd $UNSET_DIR && GIT_DIR=x git commit -m 'feat: x'`,
    `git --work-tree=services/api commit -m 'feat: x'`,
    `git --git-dir="$UNSET_DIR" commit -m 'feat: x'`,
    `git status; python3 -c 'print("how to git commit")'`,
    `cd $UNSET_DIR && git commit -m 'feat: x'; git rebase -x 'git commit --amend --no-edit' HEAD~1`,
  ]) {
    const deny = runHook(dir, command, { ADF_MODE: 'auto' });
    assert.strictEqual(deny.permissionDecision, 'deny', command);
    assert.match(deny.permissionDecisionReason, STOP_TEXT, command);
    assert.doesNotMatch(deny.permissionDecisionReason, RETRY_TEXT, command);
  }
});

test('forms whose directory the text does not prove are reported as not scanned, at ask and at deny', async (t) => {
  const { dir } = nestedFixture('nested');
  for (const command of NOT_SCANNED_FORMS) {
    await t.test(command, () => {
    const ask = runHook(dir, command);
    assert.ok(ask, command);
    assert.strictEqual(ask.permissionDecision, 'ask', command);
    assert.match(ask.permissionDecisionReason, /This commit was not scanned for secrets: (?:the guard could not tell which directory it runs in \(.+\)|the command creates the repository it commits in \(git init\))\./, command);
    assert.match(ask.permissionDecisionReason, /commit message and that repository's git workflow rules were not checked either/, command);
    assert.match(ask.permissionDecisionReason, /Approving runs the commit without a secret scan/, command);
    assert.doesNotMatch(ask.permissionDecisionReason, API_FINDING, command);

    const deny = runHook(dir, command, { ADF_MODE: 'auto' });
    assert.ok(deny, command);
    assert.strictEqual(deny.permissionDecision, 'deny', command);
    assert.match(deny.permissionDecisionReason, /not scanned for secrets/, command);
    const stops = NO_RETRY_FORMS.has(command);
    assert.match(deny.permissionDecisionReason, stops ? STOP_TEXT : RETRY_TEXT, command);
    assert.doesNotMatch(deny.permissionDecisionReason, stops ? RETRY_TEXT : STOP_TEXT, command);
    assert.doesNotMatch(deny.permissionDecisionReason, /Approving|adf-allow-secret|commitGuard|--no-verify/, command);
    });
  }
});

test('the not-scanned reason names what made the directory unknown', () => {
  const { dir } = nestedFixture('nested');
  const reason = (command) => runHook(dir, command).permissionDecisionReason;
  assert.match(reason(`cd - && git commit -m 'feat: x'`), /\(cd -\)/);
  assert.match(reason(`cd $UNSET_DIR && git commit -m 'feat: x'`), /variable or command substitution/);
  assert.match(reason(`GIT_DIR=services/api/.git git commit -m 'feat: x'`), /GIT_DIR/);
  assert.match(reason(`cd services/new && git init && git commit -m 'feat: x'`), /creates the repository it commits in \(git init\)/);
});

test('the bulk add that ran before an unknown commit is still reported', () => {
  const { dir } = nestedFixture('nested');
  const ask = runHook(dir, `git add -A && cd $UNSET_DIR && git commit -m 'Bad message.'`);
  assert.strictEqual(ask.permissionDecision, 'ask');
  assert.match(ask.permissionDecisionReason, /not scanned for secrets/);
  assert.match(ask.permissionDecisionReason, /git add -A" stages everything/);
  assert.doesNotMatch(ask.permissionDecisionReason, /Commit message rejected/, 'the message is not judged against another repository');
  const deny = runHook(dir, `git add -A && cd $UNSET_DIR && git commit -m 'Bad message.'`, { ADF_MODE: 'auto' });
  assert.strictEqual(deny.permissionDecision, 'deny');
  assert.match(deny.permissionDecisionReason, /not scanned for secrets/);
});

test('a git init in a directory that already has its repository is scanned there', () => {
  const { dir } = nestedFixture('nested');
  const out = runHook(dir, `git init services/api && cd services/api && git commit -m 'feat: x'`);
  assert.match(out.permissionDecisionReason, API_FINDING);
});

const SESSION_KEY_FORMS = [
  `time git commit -m 'feat: x'`,
  `timeout 30 git commit -m 'feat: x'`,
  `command git commit -m 'feat: x'`,
  `! git commit -m 'feat: x'`,
  `for i in 1; do git commit -m 'feat: x'; done`,
  `(cd services/api && git status); git commit -m 'feat: x'`,
  `# don't skip the check\ngit commit -m 'feat: x'`,
  `git status # it's clean\ngit commit -m 'feat: x'`,
  `cat <<'EOF' | git commit -F -\nfeat: x\nEOF`,
  `cat > notes.txt <<'EOF' && git commit -m 'feat: x'\nbody\nEOF`,
  `cat > f <<'END-MSG'\ncd services/api\nEND-MSG\ngit commit -m 'feat: x'`,
];

test('a commit behind a wrapper, loop, subshell, comment or heredoc line is scanned in the session repository', async (t) => {
  const { dir } = nestedFixture('session');
  for (const command of SESSION_KEY_FORMS) {
    await t.test(command, () => {
      const out = runHook(dir, command);
      assert.ok(out, 'allowed with no output');
      assert.strictEqual(out.permissionDecision, 'ask');
      assert.match(out.permissionDecisionReason, ROOT_FINDING);
    });
  }
});

const COMMON_SHAPES = [
  HEREDOC_MESSAGE,
  `git commit -m "feat: x (#12)"`,
  `git commit -m "fix: call foo()"`,
  `echo $(date) && git commit -m 'feat: x'`,
  `(cd services/api && git commit -m "feat: x (y)")`,
  `git commit -m "feat: a" -m "b"`,
  `git commit -m 'feat: it'\\''s $HOME and \`ticks\`'`,
  `git -C ROOT commit -m "feat: x"`,
  `git add a.js b.js && git commit -m "feat: x"`,
  `cd ROOT && git commit -m "feat: x"`,
  `# 1) commit\ngit commit -m 'feat: x'`,
  `# now git commit the change\ngit commit -m 'feat: x'`,
  `git commit -F - <<'EOF'\nfeat: x\nEOF`,
];

test('ordinary commit shapes are scanned and are not refused', async (t) => {
  const keyed = nestedFixture('session');
  const clean = makeRepo();
  cleanup.push(clean.dir);
  fs.mkdirSync(path.join(clean.dir, 'services', 'api'), { recursive: true });
  initRepoAt(path.join(clean.dir, 'services', 'api'));
  fs.writeFileSync(path.join(clean.dir, '.gitignore'), 'services/\n');
  clean.git('add', '.gitignore');
  fs.writeFileSync(path.join(clean.dir, 'a.js'), 'const a = 1;\n');
  fs.writeFileSync(path.join(clean.dir, 'b.js'), 'const b = 1;\n');
  clean.git('add', 'a.js', 'b.js', '.gitignore');
  const keyedRoot = keyed.dir;
  for (const shape of COMMON_SHAPES) {
    await t.test(shape, () => {
      // `(cd services/api && ...)` commits in the clean nested repository: nothing to find there
      if (shape.startsWith('(cd services/api')) {
        assert.strictEqual(runHook(keyedRoot, shape), null);
      } else {
        const asks = runHook(keyedRoot, shape.replace(/ROOT/g, keyedRoot));
        assert.ok(asks, 'allowed with no output');
        assert.strictEqual(asks.permissionDecision, 'ask');
        assert.match(asks.permissionDecisionReason, ROOT_FINDING);
        assert.doesNotMatch(asks.permissionDecisionReason, /not scanned for secrets/);
      }
      assert.strictEqual(runHook(clean.dir, shape.replace(/ROOT/g, clean.dir)), null, 'a clean commit is not refused');
    });
  }
});

test('commands that only mention git commit, or run it on another machine, are not refused', () => {
  const { dir } = nestedFixture('session');
  for (const command of [
    `git log --oneline | grep "git commit"`,
    `git status && echo "now run git commit"`,
    `git status && printf 'git commit\\n'`,
    `git status && rg "git commit" docs`,
    `git push && gh pr create --body "run git commit first"`,
    `git status && ssh host "cd repo && git commit -m x"`,
    `git log --grep "git commit"`,
  ]) {
    assert.strictEqual(runHook(dir, command), null, command);
  }
});

// ---------------------------------------------------------------------------------------------
// The parser: which directory a command proves, and what it cannot read
// ---------------------------------------------------------------------------------------------

const { parseCommands } = require('../lib/git-command-parser.cjs');

const commitsOf = (command) => parseCommands(command, '/w').filter((c) => c.tool === 'git' && c.sub === 'commit');
/** [dirKnown, cwd] of each commit */
const where = (command) => commitsOf(command).map((c) => [c.dirKnown, c.cwd]);
const HOME_DIR = os.homedir();

test('a directory is known when the command text proves it', () => {
  for (const [command, dir] of [
    [`git commit -m x`, '/w'],
    [`cd a && git commit -m x`, '/w/a'],
    [`cd a/../b && git commit -m x`, '/w/b'],
    [`cd '$D' && git commit -m x`, '/w/$D'],
    [`cd ~/x && git commit -m x`, path.join(HOME_DIR, 'x')],
    [`cd $HOME/x && git commit -m x`, path.join(HOME_DIR, 'x')],
    [`cd \${HOME} && git commit -m x`, HOME_DIR],
    [`cd && git commit -m x`, HOME_DIR],
    [`cd a && cd $PWD/b && git commit -m x`, '/w/a/b'],
    [`cd "\${PWD}/b" && git commit -m x`, '/w/b'],
    [`cd "$(pwd)/b" && git commit -m x`, '/w/b'],
    [`cd \`pwd\`/b && git commit -m x`, '/w/b'],
    [`pushd a && git commit -m x`, '/w/a'],
    [`cd -P a && git commit -m x`, '/w/a'],
    [`cd a >/dev/null 2>&1 && git commit -m x`, '/w/a'],
    [`git -C a commit -m x`, '/w/a'],
    [`git -C a -C b commit -m x`, '/w/a/b'],
    [`git -C /abs commit -m x`, '/abs'],
    [`git --git-dir a/.git commit -m x`, '/w/a'],
    [`git --git-dir=/abs/r/.git commit -m x`, '/abs/r'],
    [`cd a && git -C .. commit -m x`, '/w'],
    [`env -C d git commit -m x`, '/w/d'],
    [`env --chdir=d git commit -m x`, '/w/d'],
    [`env FOO=1 -i git commit -m x`, '/w'],
    [`builtin cd a && git commit -m x`, '/w/a'],
    [`do_it; { cd a; git commit -m x; }`, '/w/a'],
    [`cd a && (cd b && git status); git commit -m x`, '/w/a'],
    [`(cd a && git commit -m x)`, '/w/a'],
    [`cd a | cat; git commit -m x`, '/w'],
    [`cd /abs && for i in 1; do git commit -m x; done`, '/abs'],
    [`for i in 1; do cd /abs; git commit -m x; done`, '/abs'],
    [`cd /abs/a; cd ..; git commit -m x`, '/abs'],
  ]) {
    assert.deepStrictEqual(where(command), [[true, dir]], command);
  }
});

test('a directory the text does not prove is unknown, and a later absolute one is known again', () => {
  for (const command of [
    `cd $(git rev-parse --show-toplevel) && git commit -m x`,
    `cd "$(git rev-parse --show-toplevel)/api" && git commit -m x`,
    `cd $UNSET && git commit -m x`,
    `cd "$UNSET/.." && git commit -m x`,
    `cd ~user && git commit -m x`,
    `cd - && git commit -m x`,
    `popd && git commit -m x`,
    `pushd && git commit -m x`,
    `true || cd a; git commit -m x`,
    `cd a b && git commit -m x`,
    `cd a* && git commit -m x`,
    `cd {a,b} && git commit -m x`,
    `cd $PWD/x && git commit -m x`.replace('cd $PWD', 'cd $UNSET_BASE'),
    `GIT_DIR=a/.git git commit -m x`,
    `GIT_WORK_TREE=a git commit -m x`,
    `export GIT_DIR=a/.git; git commit -m x`,
    `GIT_DIR=a/.git; git commit -m x`,
    `env GIT_DIR=a/.git git commit -m x`,
    `git --work-tree=a commit -m x`,
    `git --work-tree a commit -m x`,
    `git -c core.worktree=/x commit -m x`,
    `git --git-dir a/x commit -m x`,
    `git -C "$D/.." commit -m x`,
    `for d in a; do cd $d; git commit -m x; done`,
    `for i in 1; do cd a; git commit -m x; done`,
    `for i in 1; do git commit -m x; cd /abs; done`,
    `if true; then cd /abs; fi; git commit -m x`,
    `while true; do cd /abs; break; done; git commit -m x`,
    `cd a && f() { :; }; git commit -m x`,
    `function f { cd a; }; git commit -m x`,
    `cat | cd a; git commit -m x`,
    `cat <<'END MSG'\nbody\nEND MSG\ngit commit -m x`,
    `command cd a && git commit -m x`,
    `HOME=a; cd; git commit -m x`,
    `CDPATH=a; cd b; git commit -m x`,
    `(cd a; git status; git commit -m x`,
    `git status ); git commit -m x`,
  ]) {
    const found = commitsOf(command);
    assert.ok(found.length > 0, command);
    assert.ok(found.every((c) => c.dirKnown === false && typeof c.why === 'string' && c.why), command);
  }
  assert.deepStrictEqual(where(`cd $UNSET && cd /abs && git commit -m x`), [[true, '/abs']]);
  assert.deepStrictEqual(where(`cd - && git -C /abs commit -m x`), [[true, '/abs']]);
  assert.deepStrictEqual(where(`cd $UNSET && cd rel && git commit -m x`), [[false, '/w']], 'a relative change after an unknown directory stays unknown');
  assert.strictEqual(commitsOf(`cd - && git commit -m x`)[0].cwd, '/w', 'cwd stays the last known directory');
});

test('a variable is literal only when assigned once, in plain sight, before its use', () => {
  const known = (command) => where(command)[0][0];
  for (const command of [
    `D=a; cd $D && git commit -m x`,
    `D=a; cd \${D} && git commit -m x`,
    `D=a && cd $D && git commit -m x`,
    `D='$x'; cd $D && git commit -m x`,
    `export D=a; cd $D && git commit -m x`,
    `D=a\ncd $D\ngit commit -m x`,
    `D=/abs/a; cd $D/b && git commit -m x`,
  ]) assert.strictEqual(known(command), true, command);
  for (const command of [
    `D=a; D=b; cd $D && git commit -m x`,
    `D=a; cd $D; D=b; git commit -m x; cd $D`,
    `cd $D && git commit -m x; D=a`,
    `if true; then D=a; fi; cd $D && git commit -m x`,
    `if true; then :; else D=a; fi; cd $D && git commit -m x`,
    `(D=a); cd $D && git commit -m x`,
    `echo $(D=a); cd $D && git commit -m x`,
    `{ D=a; }; cd $D && git commit -m x`,
    `for i in 1; do D=a; done; cd $D && git commit -m x`,
    `false && D=a; cd $D; git commit -m x`,
    `D=a | cat; cd $D; git commit -m x`,
    `D=a; D+=/b; cd $D && git commit -m x`,
    `D=a; read D; cd $D && git commit -m x`,
    `D=a; for D in b; do :; done; cd $D && git commit -m x`,
    `D=a; unset D; cd $D && git commit -m x`,
    `D=a; local D=b; cd $D && git commit -m x`,
    `D=a; declare D=b; cd $D && git commit -m x`,
    `D=a; typeset D=b; cd $D && git commit -m x`,
    `D=a; export D=$X; cd $D && git commit -m x`,
    `D=$X; cd $D && git commit -m x`,
    `D=$(pwd); cd $D && git commit -m x`,
    `D="a b"; cd $D && git commit -m x`,
    `D='a*'; cd $D && git commit -m x`,
    `D=a; eval D=b; cd $D && git commit -m x`,
    `D=a; printf -v D b; cd $D && git commit -m x`,
    `D=a; ((D=1)); cd $D && git commit -m x`,
    `D=a cd $D && git commit -m x`,
    `D=a; D2=$D; cd $D2 && git commit -m x`,
  ]) assert.strictEqual(known(command), false, command);
});

test('parentheses, quotes and substitutions in an ordinary commit do not make it unreadable', () => {
  for (const command of [
    `git commit -m "feat: x (#12)"`,
    `git commit -m "fix: call foo()"`,
    `git commit -m 'it'\\''s (fine)'`,
    `echo $(date) && git commit -m x`,
    `echo "$(date +%s)" && git commit -m x`,
    `git commit -m "$(cat <<'EOF'\nfeat: x (#12)\n\nIt's (a) body "quoted" and \`ticked\`.\nEOF\n)"`,
    `git commit -m "feat: a" -m "b"`,
    `git commit -m x # note (with) 'quotes`,
    `git commit -m x\n# it's a comment\n`,
    `git commit -m "a; b && c || d | e"`,
  ]) assert.deepStrictEqual(where(command), [[true, '/w']], command);
  assert.deepStrictEqual(where(`(cd a && git commit -m "x (y)")`), [[true, '/w/a']]);
  assert.deepStrictEqual(commitsOf(`git commit -m "$(cat <<'EOF'\nfeat: x\nEOF\n)"`)[0].args[1], `$(cat <<'EOF'\nfeat: x\nEOF\n)`);
});

test('a command that could hold a commit and is not read comes back as an opaque commit', () => {
  for (const command of [
    `git status && xargs git commit`,
    `git status && sudo git commit -m x`,
    `git status && env -S 'git commit -m x'`,
    `git status && eval "git commit -m x"`,
    `git status && bash script.sh "git commit"`,
    `git status && node -e "execSync('git commit -m x')"`,
    `git status && node -e "execFileSync('git', ['commit', '-m', 'x'])"`,
    `git status && find . -exec sh -c 'git commit -m x' \\;`,
    `git status && find . -exec git commit -m x {} \\;`,
    `git submodule foreach 'git commit -m x'`,
    `git rebase -x 'git commit --amend --no-edit' HEAD~1`,
    `git -c alias.ci='!git commit' ci`,
    `echo "git commit -m x" | sh`,
    `printf 'git commit\\n' | bash`,
    `bash <<'EOF'\ngit commit -m x\nEOF`,
    `python3 <<'EOF'\nsubprocess.run(["git", "commit"])\nEOF`,
    `git status && $GIT commit -m x`,
    `git status && sh -c 'sh -c "sh -c \\"sh -c \\\\\\"git commit -m x\\\\\\"\\""'`,
    `git status && echo $(echo "git commit")  | sh`,
    `git status && su -c "git commit -m x"`,
    `echo $(xargs git commit)`,
    `git commit -m "unclosed $(git commit -m x`,
    `git status && node -e 'execSync("git commit)`,
  ]) {
    const found = commitsOf(command);
    assert.ok(found.some((c) => c.opaque === true && c.dirKnown === false), command);
  }
});

test('commands that only mention a commit, or run it elsewhere, hold no opaque commit', () => {
  for (const command of [
    `git log --grep commit`,
    `git log --grep "git commit"`,
    `git log --oneline | grep "git commit"`,
    `git status && echo "now run git commit"`,
    `git status && printf 'git commit\\n'`,
    `git status && rg "git commit" docs`,
    `git push && gh pr create --body "run git commit first"`,
    `git status && ssh host "cd repo && git commit -m x"`,
    `git status && cat .git/hooks/commit-msg`,
    `git status && ls docs/git-commit-guide.md`,
    `git status && cat commit.txt`,
    `git commit-graph write`,
    `git commit -m "not a git commit -m inside"`.replace('git commit -m "not', 'git status -s "not'),
    `git status && echo "unterminated`,
    `git commit -m "unterminated`,
  ]) {
    const found = commitsOf(command);
    assert.ok(found.every((c) => !c.opaque), command);
  }
  assert.strictEqual(commitsOf(`echo $(git commit -m x)`).length, 1, 'a group inside an exempt segment is still read');
  assert.strictEqual(commitsOf(`echo $(git commit -m x)`)[0].dirKnown, true);
});

test('shells started with a command string are read, their directory is unknown', () => {
  for (const command of [
    `bash -c "git commit -m x"`,
    `bash -lc "git commit -m x"`,
    `bash -ec "git commit -m x"`,
    `sh -o pipefail -c "git commit -m x"`,
    `zsh -ic 'git commit -m x'`,
    `bash --norc --noprofile -c 'git commit -m x'`,
    `dash -c 'cd /abs && git commit -m x'`,
  ]) {
    const found = commitsOf(command);
    assert.strictEqual(found.length, 1, command);
    assert.strictEqual(found[0].dirKnown, false, command);
    assert.ok(!found[0].opaque, `${command}: read, not opaque`);
  }
  const deep = commitsOf(`git status && sh -c 'sh -c "sh -c \\"sh -c \\\\\\"git commit -m x\\\\\\"\\""'`);
  assert.strictEqual(deep.length, 1, 'nesting beyond three levels fails closed with one opaque commit');
  assert.strictEqual(deep[0].opaque, true);
});

test('heredoc bodies are data: the rest of the opening line is kept, the body is never read', () => {
  assert.deepStrictEqual(where(`cat <<'EOF' | git commit -F -\nmessage\nEOF`), [[true, '/w']]);
  assert.deepStrictEqual(where(`cat > notes.txt <<'EOF' && git commit -m x\nbody\nEOF`), [[true, '/w']]);
  assert.deepStrictEqual(where(`git commit -F - <<'EOF'\nmessage\nEOF`), [[true, '/w']]);
  assert.deepStrictEqual(where(`cat <<'END-MSG'\ncd a\nEND-MSG\ngit commit -m x`), [[true, '/w']], 'a dash in the delimiter is accepted');
  assert.deepStrictEqual(where(`cat <<-EOF\n\tcd a\n\tEOF\ngit commit -m x`), [[true, '/w']], '<<- strips tabs');
  assert.deepStrictEqual(where(`cat <<A <<B\ncd a\nA\ncd b\nB\ngit commit -m x`), [[true, '/w']], 'two heredocs on one line');
  assert.deepStrictEqual(where(`cat <<<"cd a"; git commit -m x`), [[true, '/w']], 'a here-string is not a heredoc');
  assert.strictEqual(where(`cat <<'END MSG'\ncd a\nEND MSG\ngit commit -m x`)[0][0], false, 'a delimiter with a space leaves the directory unknown');
  assert.strictEqual(where(`cat <<EOF\ncd a\ngit commit -m x`).length, 0, 'a body that never closes is not read as commands');
  assert.strictEqual(where(`cat <<EOF; git commit -m x\nbody`)[0][0], false);
  assert.strictEqual(commitsOf(`cat <<EOF\n$(git commit -m x)\nEOF`).length, 1, 'an unquoted delimiter lets the body run substitutions');
  assert.strictEqual(commitsOf(`cat <<'EOF'\n$(git commit -m x)\nEOF`).length, 0, 'a quoted delimiter does not');
});

test('comments end at the line and do not open quotes or count parentheses', () => {
  assert.deepStrictEqual(where(`# don't skip the check\ngit commit -m x`), [[true, '/w']]);
  assert.deepStrictEqual(where(`git status # it's clean\ngit commit -m x`).length, 1);
  assert.deepStrictEqual(where(`# 1) commit\ngit commit -m x`), [[true, '/w']]);
  assert.deepStrictEqual(where(`# now git commit the change\ngit commit -m x`), [[true, '/w']]);
  assert.deepStrictEqual(where(`cd a # ) (\ngit commit -m x`), [[true, '/w/a']]);
  assert.deepStrictEqual(where(`git commit -m "a # not a comment" && cd b # c\ngit commit -m y`), [[true, '/w'], [true, '/w/b']]);
  assert.strictEqual(parseCommands('gh issue view #12', '/w')[0].args.length, 0, 'a # at the start of a word is a comment');
});

test('an unclosed quote or group runs to the end; it adds a commit only when the swallowed text holds one', () => {
  assert.strictEqual(commitsOf(`git commit -m "unterminated`).length, 1);
  assert.ok(!commitsOf(`git commit -m "unterminated`)[0].opaque);
  assert.strictEqual(commitsOf(`git status && echo "unclosed git commit -m x`).filter((c) => c.opaque).length, 1);
  assert.strictEqual(commitsOf(`git status && echo 'unclosed text`).length, 0);
  assert.strictEqual(commitsOf(`git status && echo $(unclosed`).length, 0);
  assert.strictEqual(commitsOf(`git status && echo $(git commit -m x`).filter((c) => c.opaque).length, 1);
});

test('prefixes read: wrappers with their operands, exec, !, keywords, in any order', () => {
  for (const command of [
    `time git commit -m x`, `time -p git commit -m x`, `timeout 30 git commit -m x`, `timeout -k 5 -s KILL 30 git commit -m x`,
    `timeout --foreground 30 git commit -m x`, `nice git commit -m x`, `nice -n 5 git commit -m x`, `nice -5 git commit -m x`,
    `nohup git commit -m x`, `stdbuf -oL git commit -m x`, `stdbuf -o L -e0 git commit -m x`, `command git commit -m x`, `command -p git commit -m x`,
    `noglob git commit -m x`, `exec git commit -m x`, `! git commit -m x`, `time nice timeout 3 command git commit -m x`,
    `FOO=1 time BAR=2 git commit -m x`, `env FOO=1 git commit -m x`, `env -i -u X git commit -m x`, `if git commit -m x; then :; fi`,
    `while ! git commit -m x; do :; done`, `until git commit -m x; do :; done`, `for i in 1; do git commit -m x; done`,
    `if true; then git commit -m x; elif true; then :; else :; fi`, `{ git commit -m x; }`, `( git commit -m x )`, `/usr/bin/git commit -m x`,
    `\\git commit -m x`, `'git' "commit" -m x`,
  ]) {
    assert.deepStrictEqual(where(command), [[true, '/w']], command);
  }
  assert.deepStrictEqual(where(`do_x\nwhile true\ndo\n  cd a\n  git commit -m x\n  break\ndone`).map((w) => w[0]), [false], 'a relative cd in a loop');
  assert.deepStrictEqual(parseCommands('timeout --bogus 3 git commit -m x', '/w').filter((c) => c.opaque).length, 1, 'an option it cannot read fails closed');
});

test('commands in a group are returned and their cd does not leak', () => {
  assert.deepStrictEqual(where(`echo $(cd a && git commit -m x); git commit -m y`), [[true, '/w/a'], [true, '/w']]);
  assert.deepStrictEqual(where(`echo \`cd a; git commit -m x\`; git commit -m y`), [[true, '/w/a'], [true, '/w']]);
  assert.deepStrictEqual(where(`cat <(cd a; git commit -m x); git commit -m y`), [[true, '/w/a'], [true, '/w']]);
  assert.deepStrictEqual(where(`x="$(cd a; git commit -m x)"; git commit -m y`), [[true, '/w/a'], [true, '/w']]);
  assert.deepStrictEqual(where(`(cd a; git commit -m x); git commit -m y`), [[true, '/w/a'], [true, '/w']]);
  assert.deepStrictEqual(where(`git push origin $(git branch --show-current)`), []);
  assert.deepStrictEqual(parseCommands('git push origin $(git branch --show-current)', '/w').find((c) => c.sub === 'push').args, ['origin', '$(git branch --show-current)']);
});

// ---- commits the parser cannot place, and forms the prefilter used to drop ----------------------

const opaqueCount = (command) => commitsOf(command).filter((c) => c.opaque).length;

test('a git segment whose subcommand cannot be read is a possible commit', () => {
  for (const command of [
    `git $OPTS commit -m 'feat: x'`,
    `git --attr-source HEAD commit -m 'feat: x'`.replace('--attr-source HEAD', '--no-such-option'),
    `git -c alias.ci=commit ci -m 'feat: x'`,
    `git -c alias.ci='commit -a' ci`,
    `git --config-env=alias.ci=ALIAS_ENV ci`,
    `git -c "$ALIAS" ci -m 'feat: x'`,
  ]) assert.ok(opaqueCount(command) >= 1, command);
  // Options it knows are read: the commit is found in place, not opaque
  for (const command of [`git --attr-source HEAD commit -m 'feat: x'`, `git --no-pager commit -m 'feat: x'`, `git --namespace=a -C . commit -m 'feat: x'`, `git >/dev/null commit -m 'feat: x'`]) {
    assert.deepStrictEqual(where(command), [[true, '/w']], command);
    assert.strictEqual(opaqueCount(command), 0, command);
  }
  assert.strictEqual(opaqueCount(`git --no-such-option status`), 0, 'no commit word, nothing to refuse');
  assert.strictEqual(opaqueCount(`git -c alias.st=status st`), 0);
  // Only a key built at run time can hide an alias: a variable in a value of a plain key is read
  for (const command of [`git -c user.name="$NAME" -c user.email="$EMAIL" commit -m x`, `git -c "user.name=$NAME" commit -m x`, `git -c core.editor=true commit -m x`]) {
    assert.strictEqual(opaqueCount(command), 0, command);
    assert.deepStrictEqual(where(command), [[true, '/w']], command);
  }
  for (const command of [`git -c "alias.$X=commit" ci`, `git -c alias.ci="$V" ci -m x`]) assert.ok(opaqueCount(command) >= 1, command);
});

test('exporting a variable that moves the repository makes later commits unknown, in every spelling', () => {
  for (const name of ['GIT_DIR', 'GIT_WORK_TREE', 'GIT_INDEX_FILE', 'GIT_COMMON_DIR', 'GIT_NAMESPACE', 'GIT_CONFIG_COUNT', 'GIT_CONFIG_KEY_0', 'GIT_CONFIG_VALUE_0', 'GIT_CONFIG_GLOBAL', 'GIT_CONFIG_SYSTEM']) {
    for (const command of [
      `export ${name}=/x; git commit -m 'feat: x'`, `declare -x ${name}=/x; git commit -m 'feat: x'`, `typeset -x ${name}=/x; git commit -m 'feat: x'`,
      `${name}=/x git commit -m 'feat: x'`, `${name}=/x; git commit -m 'feat: x'`,
    ]) assert.deepStrictEqual(where(command), [[false, '/w']], command);
  }
  for (const harmless of ['GIT_AUTHOR_NAME', 'GIT_COMMITTER_DATE', 'OTHER', 'GIT_CONFIG_NOSYSTEM']) assert.deepStrictEqual(where(`export ${harmless}=/x; ${harmless}=y git commit -m 'feat: x'`), [[true, '/w']], harmless);
  for (const name of ['GIT_CONFIG_GLOBAL', 'GIT_CONFIG_SYSTEM']) {
    assert.deepStrictEqual(where(`${name}=/dev/null git commit -m x`), [[true, '/w']], `${name} set to no file`);
    assert.deepStrictEqual(where(`export ${name}=; git commit -m x`), [[true, '/w']], `${name} empty`);
    assert.deepStrictEqual(where(`${name}=/tmp/real.cfg git commit -m x`), [[false, '/w']], `${name} set to a file`);
  }
});

test('a backgrounded cd does not move the directory, and a glued redirection leaves the cd readable', () => {
  assert.deepStrictEqual(where(`cd a & git commit -m x`), [[true, '/w']]);
  // bash backgrounds the whole list, zsh only its last command: after a list that changed the directory the shells disagree
  assert.deepStrictEqual(where(`cd a && git commit -m x & git commit -m y`), [[true, '/w/a'], [false, '/w/a']]);
  for (const command of [`cd a && true & git commit -m x`, `cd a && git log -1 & git commit -m x`, `cd a || true & git commit -m x`]) {
    assert.deepStrictEqual(where(command), [[false, '/w/a']], command);
  }
  assert.deepStrictEqual(where(`cd a; git commit -m x & git commit -m y`), [[true, '/w/a'], [true, '/w/a']], 'a ; ends the list');
  assert.deepStrictEqual(where(`cd a & cd b & git commit -m x`), [[true, '/w']]);
  // A `;` inside a brace group or a body does not end the list
  for (const command of [
    `cd a && { true; } & git commit -m x`, `{ cd a; } && true & git commit -m x`, `cd a && if true; then true; fi & git commit -m x`,
    `cd a && { npm test; npm run lint; } & git commit -m x`, `cd a && for i in 1; do true; done & git commit -m x`,
  ]) assert.strictEqual(commitsOf(command).at(-1).dirKnown, false, command);
  assert.deepStrictEqual(where(`{ cd a; }; git commit -m x & git commit -m y`), [[true, '/w/a'], [true, '/w/a']], 'a ; after the group ends the list');
  // A cd inside a closed subshell never reaches the outer shell, backgrounded or not
  assert.deepStrictEqual(where(`(cd a && npm test) & wait; git commit -m x`), [[true, '/w']]);
  assert.deepStrictEqual(where(`(cd a && true) & git commit -m x`), [[true, '/w']]);
  assert.deepStrictEqual(where(`cd b && (cd a) & git commit -m x`), [[false, '/w/b']], 'a cd outside the subshell still counts');
  assert.deepStrictEqual(where(`cd>/dev/null a; git commit -m x`), [[true, '/w/a']]);
  assert.deepStrictEqual(where(`cd>/dev/null a && git commit -m x`), [[true, '/w/a']]);
  assert.deepStrictEqual(where(`cd 2>/dev/null a && git commit -m x`), [[true, '/w/a']]);
});

test('an eval that holds a directory change leaves later commits unknown, and a commit fed to eval, source or a shell is refused', () => {
  for (const command of [`eval 'cd a'; git commit -m x`, `eval "$X"; git commit -m x`, `eval 'export GIT_DIR=x'; git commit -m x`]) {
    assert.deepStrictEqual(where(command), [[false, '/w']], command);
  }
  // A cd inside a sourced file is not in the command text: a documented gap, so these stay scanned
  for (const command of [`. ./env.sh; git commit -m x`, `source .venv/bin/activate && git commit -m x`, `eval "$(ssh-agent -s)" && git commit -m x`]) {
    assert.deepStrictEqual(where(command), [[true, '/w']], command);
  }
  for (const command of [
    `eval "git commit -m x"`, `. <(echo "git commit -m x")`, `source <(echo "git commit -m x")`, `bash <(echo "git commit -m x")`,
    `. /dev/stdin <<'EOF'\ngit commit -m x\nEOF`, `eval "$(cat <<'EOF'\ngit commit -m x\nEOF\n)"`, `bash <<EOF\ngit commit -m x\nEOF`, `sh <<< "git commit -m x"`,
  ]) assert.ok(opaqueCount(command) >= 1, command);
  assert.strictEqual(opaqueCount(`eval "ls"; echo ok`), 0);
  // The same text fed to source or quoted inside eval is in front of the guard
  for (const command of [
    `source /dev/stdin <<< 'cd a'; git commit -m x`, `. /dev/stdin <<'EOF'\ncd a\nEOF\ngit commit -m x`, `source <(echo cd a); git commit -m x`,
    `echo 'cd a' | source /dev/stdin; git commit -m x`, `. /dev/fd/0 <<< 'cd a'; git commit -m x`, `. /proc/self/fd/0 <<< 'cd a'; git commit -m x`, `. - <<< 'cd a'; git commit -m x`,
    `eval 'c"d" a'; git commit -m x`, `eval 'c\\\nd a'; git commit -m x`, `eval "c\\d a"; git commit -m x`, `eval "$(echo c''d a)"; git commit -m x`, `eval 'g"i"t commit -m x'; git commit -m y`,
  ]) assert.strictEqual(commitsOf(command).at(-1).dirKnown, false, command);
  for (const command of [`git status; eval 'git com\\\nmit -m x'`, `git status; eval 'git comm""it -m x'`, `git status; eval 'g"i"t commit -m x'`, `eval "git comm\\it -m x"`]) assert.ok(opaqueCount(command) >= 1, command);
  assert.deepStrictEqual(where(`source .venv/bin/activate && git commit -m x`), [[true, '/w']], 'a plain file stays read as before');
});

test('a commit written in a form the text filter used to drop is still found', () => {
  for (const command of [`git comm''it -m 'feat: x'`, `git "com"mit -m x`, `git commit\\\n -m x`, `git com\\\nmit -m x`, `g''it commit -m x`]) {
    assert.strictEqual(commitsOf(command).length >= 1, true, command);
  }
  const { dir } = nestedFixture('session');
  for (const command of [`git comm''it -m 'feat: x'`, `git com\\\nmit -m 'feat: x'`]) {
    const out = runHook(dir, command);
    assert.ok(out && out.permissionDecision === 'ask' && ROOT_FINDING.test(out.permissionDecisionReason), command);
  }
  assert.strictEqual(runHook(dir, `git status`), null);
});

test('a commit with a here-string is scanned, not asked', () => {
  const { dir } = nestedFixture('session');
  const out = runHook(dir, `git commit -m 'feat: x' <<< ''`);
  assert.match(out.permissionDecisionReason, ROOT_FINDING);
  assert.doesNotMatch(out.permissionDecisionReason, /not scanned/);
});

test('a command the parser throws on is reported as a commit the guard could not place', () => {
  const parser = require('../lib/git-command-parser.cjs');
  const { stagingScopes } = require('../commit-guard.cjs');
  const real = parser.parseCommands;
  parser.parseCommands = () => { throw new Error('injected'); };
  try {
    const scopes = stagingScopes(`git commit -m 'feat: x'`, '/w');
    assert.strictEqual(scopes.length, 1);
    assert.strictEqual(scopes[0].unknown, 'dir');
    assert.match(scopes[0].why, /could not be read/);
    assert.deepStrictEqual(stagingScopes(`ls -la`, '/w'), [], 'a command without git is not a commit');
  } finally {
    parser.parseCommands = real;
  }
});

test('the remedy named at deny leads to a scan: the written-out commit is checked and a secret stops the run', () => {
  const { dir, api } = nestedFixture('nested');
  const first = runHook(dir, `cd $UNSET_DIR && git commit -m 'feat: x'`, { ADF_MODE: 'auto' });
  assert.match(first.permissionDecisionReason, RETRY_TEXT);
  const again = runHook(dir, `git -C ${api} commit -m 'feat: x'`, { ADF_MODE: 'auto' });
  assert.strictEqual(again.permissionDecision, 'deny');
  assert.match(again.permissionDecisionReason, API_FINDING);
  assert.match(again.permissionDecisionReason, STOP_TEXT);
  assert.doesNotMatch(again.permissionDecisionReason, RETRY_TEXT);
});

test('a repository the command creates: the remedy at deny puts git init in its own command', () => {
  const { dir } = nestedFixture('nested');
  const deny = runHook(dir, `cd services/new && git init && git commit -m 'feat: x'`, { ADF_MODE: 'auto' });
  assert.match(deny.permissionDecisionReason, /Run git init in a command of its own first, then repeat the other steps .* its commit last\. You may fix/);
  const other = runHook(dir, `cd $UNSET_DIR && git commit -m 'feat: x'`, { ADF_MODE: 'auto' });
  assert.doesNotMatch(other.permissionDecisionReason, /git init/);
});

test('a work tree or clone the command makes first: the remedy at deny puts that command on its own', () => {
  const { dir } = nestedFixture('session');
  const out = path.join(path.dirname(dir), `${path.basename(dir)}-made`);
  for (const [command, maker] of [
    [`git worktree add ${out} -b x && cd ${out} && git commit -m 'feat: x'`, 'git worktree add'],
    [`git worktree add -b x ${out} && git -C ${out} commit -m 'feat: x'`, 'git worktree add'],
    [`git clone ${dir} ${out} && cd ${out}/services && git commit -m 'feat: x'`, 'git clone'],
    [`cd services && git clone --depth 1 https://example.com/o/lib.git && cd lib && git commit -m 'feat: x'`, 'git clone'],
    [`cd services && git clone git@example.com:lib.git && cd lib && git commit -m 'feat: x'`, 'git clone'],
    [`cd services && git clone /srv/lib/.git && cd lib && git commit -m 'feat: x'`, 'git clone'],
    [`cd $UNSET_DIR && git init && git commit -m 'feat: x'`, 'git init'],
    [`WT=${out}; git worktree add "$WT" -b x && cd "$WT" && git commit -m 'feat: x'`, 'git worktree add'],
    [`git worktree add "$PWD/../${path.basename(out)}" -b x && cd ${out} && git commit -m 'feat: x'`, 'git worktree add'],
    [`git clone -qb main ${dir} ${out} && cd ${out} && git commit -m 'feat: x'`, 'git clone'],
  ]) {
    const deny = runHook(dir, command, { ADF_MODE: 'auto' });
    assert.strictEqual(deny.permissionDecision, 'deny', command);
    assert.match(deny.permissionDecisionReason, new RegExp(`Run ${maker} in a command of its own first, then repeat the other steps .* its commit last\\. You may fix`), command);
    assert.doesNotMatch(deny.permissionDecisionReason, ROOT_FINDING, `${command}: the session repository is not scanned in its place`);
    assert.strictEqual(runHook(dir, command).permissionDecision, 'ask', command);
  }
});

test('a clone into an empty folder of the session repository is not judged by that repository', () => {
  const { dir } = nestedFixture('session');
  for (const command of [
    `git clone https://example.com/o/lib.git services/new && cd services/new && git commit -m 'feat: x'`,
    `D=services/new; git clone https://example.com/o/lib.git $D && cd $D && git commit -m 'feat: x'`,
    `git clone -qb main https://example.com/o/lib.git services/new && cd services/new && git commit -m 'feat: x'`,
    `git init && git clone https://example.com/o/lib.git services/new && cd services/new && git commit -m 'feat: x'`,
  ]) {
    const deny = runHook(dir, command, { ADF_MODE: 'auto' });
    assert.match(deny.permissionDecisionReason, /creates the repository it commits in \(git clone\)/, command);
    assert.doesNotMatch(deny.permissionDecisionReason, ROOT_FINDING, command);
  }
});

test('a new repository whose place the text does not prove is never taken for the clean session repository', () => {
  const { dir } = nestedFixture('nested');
  const made = path.join(dir, 'services', 'new');
  fs.rmSync(path.join(made, 'config.js'));
  for (const command of [
    `export HOME=/tmp/h; cd ${made} && git init . && git commit -m 'feat: x'`,
    `HOME=/tmp/h git init services/new && cd ${made} && git commit -m 'feat: x'`,
    `export HOME=/tmp/h; git clone https://example.com/o/lib.git services/new; cd ${made} && git commit -m 'feat: x'`,
    `git init $UNSET_DIR; cd services/new && git commit -m 'feat: x'`,
    `git clone $UNSET_URL; cd services/new && git commit -m 'feat: x'`,
    `(cd $UNSET_DIR && git init); cd services/new && git commit -m 'feat: x'`,
    `git -C services clone u "$PWD/services/new"; cd services/new && git commit -m 'feat: x'`,
  ]) {
    assert.strictEqual(runHook(dir, command)?.permissionDecision, 'ask', command);
    assert.strictEqual(runHook(dir, command, { ADF_MODE: 'auto' })?.permissionDecision, 'deny', command);
  }
  assert.strictEqual(runHook(dir, `git clone $UNSET_URL ../elsewhere; git commit -m 'feat: x'`), null, 'the session repository itself is still scanned');
});

test('a clone or work tree at an unproven place does not stop a commit in a folder that holds files', () => {
  for (const keyIn of ['nested', 'session']) {
    const { dir } = nestedFixture(keyIn);
    fs.writeFileSync(path.join(dir, 'services', 'new', 'used.txt'), 'x');
    for (const command of [
      `git clone "$UNSET_URL"; cd services/new && git commit -m 'feat: x'`,
      `git worktree add "$UNSET_DIR" -b x; cd services/new && git commit -m 'feat: x'`,
    ]) {
      const out = runHook(dir, command, { ADF_MODE: 'auto' });
      if (keyIn === 'nested') assert.strictEqual(out, null, command);
      else assert.match(out.permissionDecisionReason, ROOT_FINDING, command);
    }
    assert.match(runHook(dir, `git init "$UNSET_DIR"; git clone "$UNSET_URL"; cd services/new && git commit -m 'feat: x'`).permissionDecisionReason,
      /creates the repository it commits in \(git init\)/, 'git init takes a folder that holds files');
  }
});

test('a work tree or clone git would refuse to make leaves the commit where it is, and its secret is named', () => {
  const { dir } = nestedFixture('session');
  fs.writeFileSync(path.join(dir, 'services', 'new', 'used.txt'), 'x');
  for (const command of [
    `git worktree add services/new -b x; cd services/new && git commit -m 'feat: x'`,
    `git clone https://example.com/o/lib.git services/new; cd services/new && git commit -m 'feat: x'`,
    `git worktree add ${path.dirname(dir)} -b x; git commit -m 'feat: x'`,
  ]) {
    const ask = runHook(dir, command);
    assert.strictEqual(ask.permissionDecision, 'ask', command);
    assert.match(ask.permissionDecisionReason, ROOT_FINDING, command);
  }
});

test('a work tree that already exists is scanned there, and a directory nothing makes gets no remedy', () => {
  const { dir, api } = nestedFixture('nested');
  const scanned = runHook(dir, `git worktree add ${api} -b x; cd ${api} && git commit -m 'feat: x'`, { ADF_MODE: 'auto' });
  assert.match(scanned.permissionDecisionReason, API_FINDING);
  for (const command of [`cd services/gone && git commit -m 'feat: x'`, `git worktree add ../other -b x && cd services/gone && git commit -m 'feat: x'`]) {
    const gone = runHook(dir, command, { ADF_MODE: 'auto' });
    assert.match(gone.permissionDecisionReason, STOP_TEXT, command);
    assert.doesNotMatch(gone.permissionDecisionReason, RETRY_TEXT, command);
  }
});

test('a GIT_ variable set inside a nested string or a function withdraws the remedy', () => {
  const { dir } = nestedFixture('nested');
  for (const command of [
    `bash -c 'export GIT_INDEX_FILE=/tmp/i; cd $UNSET_DIR; git commit -m "feat: x"'`,
    `eval 'export GIT_INDEX_FILE=/tmp/i'; cd $UNSET_DIR && git commit -m 'feat: x'`,
    `function f { export GIT_DIR=/tmp/i; }; f; cd $UNSET_DIR; git commit -m 'feat: x'`,
    `f() { export GIT_DIR=/tmp/i; }; f; cd $UNSET_DIR; git commit -m 'feat: x'`,
    `bash -c 'export GIT_CONFIG_GLOBAL="/tmp/c"; cd $UNSET_DIR; git commit -m x'`,
  ]) {
    const deny = runHook(dir, command, { ADF_MODE: 'auto' });
    assert.strictEqual(deny.permissionDecision, 'deny', command);
    assert.match(deny.permissionDecisionReason, STOP_TEXT, command);
    assert.doesNotMatch(deny.permissionDecisionReason, RETRY_TEXT, command);
  }
  for (const command of [`GIT_CONFIG_NOSYSTEM=1 bash -c 'cd $UNSET_DIR; git commit -m "feat: x"'`, `cd $UNSET_DIR && git commit -m 'docs: explain GIT_DIR=/x'`]) {
    assert.match(runHook(dir, command, { ADF_MODE: 'auto' }).permissionDecisionReason, RETRY_TEXT, command);
  }
});

test('a secret in the same command withdraws the remedy, whichever commit comes first', () => {
  const { dir } = nestedFixture('session');
  for (const command of [
    `git commit -m 'feat: a' && cd $UNSET_DIR && git commit -m 'feat: b'`,
    `(cd $UNSET_DIR && git commit -m 'feat: b'); git commit -m 'feat: a'`,
  ]) {
    const deny = runHook(dir, command, { ADF_MODE: 'auto' });
    assert.strictEqual(deny.permissionDecision, 'deny', command);
    assert.match(deny.permissionDecisionReason, ROOT_FINDING, command);
    assert.match(deny.permissionDecisionReason, /not scanned for secrets/, command);
    assert.match(deny.permissionDecisionReason, STOP_TEXT, command);
    assert.doesNotMatch(deny.permissionDecisionReason, RETRY_TEXT, command);
  }
});

test('a workflow deny in the same command withdraws the remedy too', () => {
  const { dir } = makeRepo({ git: { enforcement: 'deny' } });
  cleanup.push(dir);
  const deny = runHook(dir, `git commit -m 'Added stuff'; cd $UNSET_DIR && git commit -m 'feat: b'`, { ADF_MODE: 'auto' });
  assert.strictEqual(deny.permissionDecision, 'deny');
  assert.match(deny.permissionDecisionReason, /Commit message rejected/);
  assert.match(deny.permissionDecisionReason, STOP_TEXT);
  assert.doesNotMatch(deny.permissionDecisionReason, RETRY_TEXT);
});

test('a bulk add before an unplaced commit is named at deny without its own remedy', () => {
  const { dir } = nestedFixture('nested');
  for (const [command, text] of [[`git add -A && cd $UNSET_DIR && git commit -m 'feat: x'`, RETRY_TEXT], [`git add -A && git -c alias.ci=commit ci -m 'feat: x'`, STOP_TEXT]]) {
    const deny = runHook(dir, command, { ADF_MODE: 'auto' });
    assert.strictEqual(deny.permissionDecision, 'deny', command);
    assert.match(deny.permissionDecisionReason, /git add -A" stages everything/, command);
    assert.match(deny.permissionDecisionReason, text, command);
    assert.doesNotMatch(deny.permissionDecisionReason, /Stage the files by name|Approving/, command);
  }
  const ask = runHook(dir, `git add -A && cd $UNSET_DIR && git commit -m 'feat: x'`);
  assert.match(ask.permissionDecisionReason, /Stage the files by name/, 'a person approving is told the remedy');
});

