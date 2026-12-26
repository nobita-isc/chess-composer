'use strict';

// checks/check-secrets.sh must hand gitleaks its config path as one argument, and must not call a
// scan that failed a found secret. gitleaks exits 1 both when it finds something and when it stops
// early (a bad config, for example), so the report file decides: a failed scan leaves no finding in
// it. The report folder can be reused between runs, so a report from an earlier run must not count.

const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const CHECK = path.resolve(__dirname, '..', 'checks', 'check-secrets.sh');
const which = (tool) => {
  const out = spawnSync('sh', ['-c', `command -v ${tool}`], { encoding: 'utf8' });
  return out.status === 0 ? out.stdout.trim() : '';
};
const BASH = which('bash');
const canRun = process.platform !== 'win32' && BASH && which('git');
const skip = !canRun && 'bash/git not available';

// Variables that change what the check scans or where it writes.
const DROPPED = /^(ADF_|CLAUDE_|QUALITY_GATES_|CI$|GITHUB_ACTIONS$|GITLAB_CI$|BASE_SHA$)/;
const CONFIG_PATH = 'my configs/gitleaks.toml';
const FINDING = '[{"RuleID":"generic-api-key","File":"a.txt","StartLine":1}]';

// The stub records its arguments one per line and writes the report the mode asks for.
const STUB = `#!/usr/bin/env bash
: > "$STUB_LOG"
report=""
prev=""
for arg in "$@"; do
  printf '%s\\n' "$arg" >> "$STUB_LOG"
  [ "$prev" = "--report-path" ] && report="$arg"
  prev="$arg"
done
case "$STUB_MODE" in
  clean)   printf '[]' > "$report"; exit 0 ;;
  object)  printf '%s' '{"error":"bad config","code":2}' > "$report"; exit 1 ;;
  wrapped) printf '%s' '{"findings":[{"RuleID":"generic-api-key"}]}' > "$report"; exit 1 ;;
  finding) printf '%s' '${FINDING}' > "$report"; exit 1 ;;
  nothing) exit 1 ;;
  empty)   printf '[]' > "$report"; exit 1 ;;
esac
exit 9
`;

/** A git repo with a gitleaks config at a path with a space, and the stub first on PATH. */
function project(t) {
  const dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'qg-check-secrets-')));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));

  const bin = path.join(dir, '.stub-bin');
  fs.mkdirSync(bin);
  fs.writeFileSync(path.join(bin, 'gitleaks'), STUB, { mode: 0o755 });

  const env = {};
  for (const [key, value] of Object.entries(process.env)) if (!DROPPED.test(key)) env[key] = value;
  env.PATH = `${bin}${path.delimiter}${env.PATH}`;
  env.GIT_CONFIG_GLOBAL = path.join(dir, '.empty-gitconfig');
  env.GIT_CONFIG_NOSYSTEM = '1';
  env.STUB_LOG = path.join(dir, '.stub-args');
  fs.writeFileSync(env.GIT_CONFIG_GLOBAL, '');
  assert.equal(spawnSync('git', ['init', '-q'], { cwd: dir, env }).status, 0);

  fs.mkdirSync(path.join(dir, '.quality-gates'));
  fs.writeFileSync(path.join(dir, '.quality-gates', 'config.yaml'), `gitleaks:\n  config_path: ${CONFIG_PATH}\n`);
  fs.mkdirSync(path.join(dir, path.dirname(CONFIG_PATH)), { recursive: true });
  fs.writeFileSync(path.join(dir, CONFIG_PATH), 'title = "test"\n');
  return { dir, env, bin };
}

function run({ dir, env }, mode, extra = { QUALITY_GATES_SCOPE: 'pre-commit' }) {
  const out = spawnSync(BASH, [CHECK], { cwd: dir, env: { ...env, STUB_MODE: mode, ...extra }, encoding: 'utf8', timeout: 30000 });
  const args = fs.existsSync(env.STUB_LOG) ? fs.readFileSync(env.STUB_LOG, 'utf8').split('\n') : [];
  return { status: out.status, text: out.stdout + out.stderr, stderr: out.stderr, args };
}

test('the config path with a space reaches gitleaks as one argument in every scan mode', { skip }, (t) => {
  const modes = { 'pre-commit': { QUALITY_GATES_SCOPE: 'pre-commit' }, 'base range': { BASE_SHA: 'abc1234' }, 'full history': { QUALITY_GATES_MODE: 'full' } };
  for (const [name, extra] of Object.entries(modes)) {
    const out = run(project(t), 'clean', extra);
    assert.equal(out.status, 0, `${name}: ${out.text}`);
    const at = out.args.indexOf('--config');
    assert.ok(at >= 0, `${name}: no --config in ${out.args.join(' | ')}`);
    assert.equal(out.args[at + 1], CONFIG_PATH, `${name}: ${out.args.join(' | ')}`);
  }
});

test('a finding in the report blocks with its count', { skip }, (t) => {
  const out = run(project(t), 'finding');
  assert.equal(out.status, 1, out.text);
  assert.match(out.text, /1 secret\(s\) found/);
});

test('a scan that fails without a report is not called a found secret', { skip }, (t) => {
  const out = run(project(t), 'nothing');
  assert.equal(out.status, 1, out.text);
  assert.match(out.text, /scan failed \(exit 1\)/);
  assert.match(out.text, /not a secret finding/);
  assert.doesNotMatch(out.text, /secret\(s\) found/);
});

test('a non-zero exit with an empty report is a failed scan', { skip }, (t) => {
  const out = run(project(t), 'empty');
  assert.equal(out.status, 1, out.text);
  assert.match(out.text, /scan failed \(exit 1\)/);
  assert.doesNotMatch(out.text, /secret\(s\) found/);
});

test('a report left by an earlier run in the same folder does not count', { skip }, (t) => {
  const p = project(t);
  const sameFolder = { QUALITY_GATES_SCOPE: 'pre-commit', QUALITY_GATES_RUN_DIR: path.join(p.dir, '.quality-gates', 'reports', 'raw', 'fixed') };
  assert.match(run(p, 'finding', sameFolder).text, /1 secret\(s\) found/);
  const out = run(p, 'nothing', sameFolder);
  assert.equal(out.status, 1, out.text);
  assert.match(out.text, /scan failed/);
  assert.doesNotMatch(out.text, /secret\(s\) found/);
});

test('a report that is not a list of findings is a failed scan', { skip }, (t) => {
  const out = run(project(t), 'object');
  assert.equal(out.status, 1, out.text);
  assert.match(out.text, /scan failed/);
  assert.doesNotMatch(out.text, /secret\(s\) found/);
});

test('a report that is not a list is a failed scan even when it names a rule', { skip: skip || (!which('jq') && 'jq not available') }, (t) => {
  const out = run(project(t), 'wrapped');
  assert.equal(out.status, 1, out.text);
  assert.match(out.text, /scan failed/);
  assert.doesNotMatch(out.text, /secret\(s\) found/);
});

test('an old report in a read-only folder is emptied, so this run is still read', { skip: skip || (process.getuid && process.getuid() === 0 && 'root can always remove the file') }, (t) => {
  const p = project(t);
  const folder = path.join(p.dir, '.quality-gates', 'reports', 'raw', 'fixed');
  const sameFolder = { QUALITY_GATES_SCOPE: 'pre-commit', QUALITY_GATES_RUN_DIR: folder };
  assert.match(run(p, 'finding', sameFolder).text, /1 secret\(s\) found/);
  fs.chmodSync(folder, 0o555);
  let failed;
  let found;
  try {
    failed = run(p, 'nothing', sameFolder);
    found = run(p, 'finding', sameFolder);
  } finally {
    // before the temp folder is removed
    fs.chmodSync(folder, 0o755);
  }
  assert.equal(failed.status, 1, failed.text);
  assert.match(failed.text, /scan failed/);
  assert.doesNotMatch(failed.text, /secret\(s\) found|could not be removed|Permission denied/);
  assert.match(found.text, /1 secret\(s\) found/);
});

test('an old report that cannot be removed is named, and never read as this run', { skip: skip || (process.getuid && process.getuid() === 0 && 'root can always remove the file') }, (t) => {
  const p = project(t);
  const folder = path.join(p.dir, '.quality-gates', 'reports', 'raw', 'fixed');
  const report = path.join(folder, 'secrets-report.json');
  const sameFolder = { QUALITY_GATES_SCOPE: 'pre-commit', QUALITY_GATES_RUN_DIR: folder };
  assert.match(run(p, 'finding', sameFolder).text, /1 secret\(s\) found/);
  fs.chmodSync(report, 0o444);
  fs.chmodSync(folder, 0o555);
  let out;
  try {
    out = run(p, 'nothing', sameFolder);
  } finally {
    // before the temp folder is removed
    fs.chmodSync(folder, 0o755);
    fs.chmodSync(report, 0o644);
  }
  assert.equal(out.status, 1, out.text);
  assert.match(out.text, /could not be removed/);
  assert.doesNotMatch(out.text, /secret\(s\) found/);
});

test('the saved command line escapes the config path', { skip }, (t) => {
  const p = project(t);
  const folder = path.join(p.dir, '.quality-gates', 'reports', 'raw', 'fixed');
  run(p, 'clean', { QUALITY_GATES_SCOPE: 'pre-commit', QUALITY_GATES_RUN_DIR: folder });
  const saved = fs.readFileSync(path.join(folder, 'secrets.cmd'), 'utf8');
  assert.match(saved, /--config my\\ configs\/gitleaks\.toml /, saved);
});

test('running the saved command line runs gitleaks and nothing else', { skip }, (t) => {
  const p = project(t);
  const marker = path.join(p.dir, 'RAN_FROM_SAVED_COMMAND');
  fs.appendFileSync(path.join(p.dir, '.quality-gates', 'config.yaml'), '  log_opts: --all $(touch RAN_FROM_SAVED_COMMAND)\n');
  for (const [name, extra] of Object.entries({ 'base range': { BASE_SHA: 'abc1234' }, 'full history': { QUALITY_GATES_MODE: 'full' } })) {
    const folder = path.join(p.dir, '.quality-gates', 'reports', 'raw', 'fixed');
    const out = run(p, 'clean', { ...extra, QUALITY_GATES_RUN_DIR: folder });
    assert.equal(out.status, 0, `${name}: ${out.text}`);
    assert.ok(out.args.some((arg) => arg.includes('$(touch RAN_FROM_SAVED_COMMAND)')), `${name}: log options not passed on: ${out.args.join(' | ')}`);
    const again = spawnSync(BASH, [path.join(folder, 'secrets.cmd')], { cwd: p.dir, env: { ...p.env, STUB_MODE: 'clean' }, encoding: 'utf8', timeout: 30000 });
    assert.equal(again.status, 0, `${name}: ${again.stdout}${again.stderr}`);
    assert.ok(!fs.existsSync(marker), `${name}: the saved command ran text from the config`);
  }
});

test('a clean scan passes', { skip }, (t) => {
  const out = run(project(t), 'clean');
  assert.equal(out.status, 0, out.text);
  assert.match(out.text, /no secrets found/);
});

test('a finding is counted without jq on PATH', { skip }, (t) => {
  const p = project(t);
  const tools = path.join(p.dir, '.tools');
  fs.mkdirSync(tools);
  for (const tool of ['bash', 'git', 'dirname', 'basename', 'date', 'mkdir', 'rm', 'grep', 'sed', 'head', 'tr', 'cat']) {
    const found = which(tool);
    if (found) fs.symlinkSync(found, path.join(tools, tool));
  }
  p.env.PATH = `${p.bin}${path.delimiter}${tools}`;
  const out = run(p, 'finding');
  assert.equal(out.status, 1, out.text);
  assert.match(out.text, /1 secret\(s\) found/);
  assert.equal(out.stderr, '', 'a tool the script needs is missing from the reduced PATH');
});
