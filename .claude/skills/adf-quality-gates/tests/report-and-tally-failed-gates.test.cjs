'use strict';

// A gate that failed must never read as a clean result. Two places decide that after the gates ran:
// report.sh writes the Markdown report, and run-all.sh tallies the exit codes. The secrets gate exits 1
// for a finding and for a scan that never finished, so with exit 1 a report that lists no finding is a
// failed scan, not "0 findings". A gate that ends with a code nobody defined (a crash, a kill) is an error.

const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const SKILL = path.resolve(__dirname, '..');
const which = (tool) => spawnSync('sh', ['-c', `command -v ${tool}`], { encoding: 'utf8' }).status === 0;
const canRun = process.platform !== 'win32' && which('bash') && which('git');
const skip = !canRun && 'bash/git not available';
const needsJq = skip || (!which('jq') && 'jq not available');

// Variables that change what a run scans or where its report is copied.
const DROPPED = /^(ADF_|CLAUDE_|QUALITY_GATES_|CI$|GITHUB_ACTIONS$|GITLAB_CI$|BASE_SHA$)/;
const cleanEnv = (extra = {}) => {
  const env = {};
  for (const [key, value] of Object.entries(process.env)) if (!DROPPED.test(key)) env[key] = value;
  return { ...env, ...extra };
};

function tempDir(t, prefix) {
  const dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), prefix)));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return dir;
}

/** The secrets row of the summary table and the secrets detail section of the report report.sh writes. */
function secretsReport(t, exitCode, reportBody) {
  const dir = tempDir(t, 'qg-report-');
  const out = path.join(dir, 'reports');
  const raw = path.join(out, 'raw', 'r1');
  fs.mkdirSync(raw, { recursive: true });
  fs.writeFileSync(path.join(raw, 'secrets.exit'), `${exitCode}\n`);
  if (reportBody !== null) fs.writeFileSync(path.join(raw, 'secrets-report.json'), reportBody);
  const run = spawnSync('bash', [path.join(SKILL, 'report.sh'), '--output-dir', out, '--run-id', 'r1'], { cwd: dir, env: cleanEnv(), encoding: 'utf8', timeout: 60000 });
  const file = fs.readdirSync(out).find((f) => /^report-.*\.md$/.test(f));
  assert.ok(file, `no report written: ${run.stdout}${run.stderr}`);
  const text = fs.readFileSync(path.join(out, file), 'utf8');
  const row = text.split('\n').find((l) => l.startsWith('| secrets |')) || '';
  const detail = text.slice(text.indexOf('### Secrets')).split('\n---')[0];
  return { row, detail, stderr: run.stderr };
}

const FINDING = '[{"RuleID":"generic-api-key","File":"a.txt","StartLine":1,"Secret":"abcdefgh"}]';

test('a failed secrets scan with an empty list is not reported as zero findings', { skip: needsJq }, (t) => {
  const { row, detail } = secretsReport(t, 1, '[]');
  assert.match(row, /scan failed/, row);
  assert.doesNotMatch(row, /0 finding/);
  assert.match(detail, /scan failed/i, detail);
  assert.doesNotMatch(detail, /No findings/);
});

test('a failed secrets scan that left an empty file is reported as failed, without a shell error', { skip: needsJq }, (t) => {
  const { row, detail, stderr } = secretsReport(t, 1, '');
  assert.match(row, /scan failed/, row);
  assert.match(detail, /scan failed/i, detail);
  assert.doesNotMatch(detail, /No findings/);
  assert.doesNotMatch(stderr, /integer expected/);
});

test('a failed secrets scan whose report is not a list is reported as failed', { skip: needsJq }, (t) => {
  const { row, detail } = secretsReport(t, 1, '{"error":"bad config","code":2}');
  assert.match(row, /scan failed/, row);
  assert.match(detail, /scan failed/i, detail);
});

test('a failed secrets scan that wrote no report at all is reported as failed', { skip: needsJq }, (t) => {
  const { row, detail } = secretsReport(t, 1, null);
  assert.match(row, /scan failed/, row);
  assert.match(detail, /scan failed/i, detail);
});

test('a report that is blank or has text after the list is unreadable, not zero findings', { skip: needsJq }, (t) => {
  for (const body of ['  \n', '[]\nnot json']) {
    const { row, detail, stderr } = secretsReport(t, 1, body);
    assert.match(row, /unreadable/, JSON.stringify(body) + row);
    assert.doesNotMatch(detail, /No findings/, JSON.stringify(body));
    assert.doesNotMatch(stderr, /integer expected/, JSON.stringify(body));
  }
});

test('a real finding is still listed, and a clean scan still reads as clean', { skip: needsJq }, (t) => {
  const found = secretsReport(t, 1, FINDING);
  assert.match(found.row, /1 finding\(s\)/, found.row);
  assert.match(found.detail, /generic-api-key/);
  const clean = secretsReport(t, 0, '[]');
  assert.match(clean.row, /0 finding\(s\)/, clean.row);
  assert.match(clean.detail, /No findings/);
});

test('a gate that ends with an undefined exit code counts as an error in a full run', { skip }, (t) => {
  const copy = tempDir(t, 'qg-skill-copy-');
  fs.cpSync(SKILL, copy, { recursive: true, filter: (src) => path.basename(src) !== 'tests' });
  fs.writeFileSync(path.join(copy, 'checks', 'check-secrets.sh'), '#!/usr/bin/env bash\nexit 9\n');

  const dir = tempDir(t, 'qg-tally-');
  const bin = path.join(dir, '.stub-bin');
  fs.mkdirSync(bin);
  fs.writeFileSync(path.join(bin, 'gitleaks'), '#!/usr/bin/env bash\nexit 0\n', { mode: 0o755 });
  const env = cleanEnv({ GIT_CONFIG_GLOBAL: path.join(dir, '.empty-gitconfig'), GIT_CONFIG_NOSYSTEM: '1' });
  env.PATH = `${bin}${path.delimiter}${env.PATH}`;
  fs.writeFileSync(env.GIT_CONFIG_GLOBAL, '');
  assert.equal(spawnSync('git', ['init', '-q'], { cwd: dir, env }).status, 0);
  const config = ['gates:', '  secrets:', '    enabled: true'];
  for (const gate of ['deps', 'sast', 'file-size', 'coverage', 'sonar', 'dast']) config.push(`  ${gate}:`, '    enabled: false');
  fs.mkdirSync(path.join(dir, '.quality-gates'));
  fs.writeFileSync(path.join(dir, '.quality-gates', 'config.yaml'), `${config.join('\n')}\n`);
  fs.writeFileSync(path.join(dir, '.quality-gates', 'gitleaks.toml'), 'title = "test"\n');

  const run = spawnSync('bash', [path.join(copy, 'run-all.sh')], { cwd: dir, env, encoding: 'utf8', timeout: 60000 });
  assert.match(run.stdout, /Summary: 1 error\(s\)/, run.stdout + run.stderr);
  assert.notEqual(run.status, 0, run.stdout);
});
