'use strict';

// A full run starts with a setup guard. For the secrets gate the guard must accept every gitleaks
// config that checks/check-secrets.sh can use: the path in gitleaks.config_path, .gitleaks.toml, or
// .quality-gates/gitleaks.toml (the one setup writes). Requiring only the root file made a run refuse
// a project straight after a clean setup.

const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const RUN_ALL = path.resolve(__dirname, '..', 'run-all.sh');
const canRun = process.platform !== 'win32' && spawnSync('bash', ['--version'], { stdio: 'ignore' }).status === 0
  && spawnSync('git', ['--version'], { stdio: 'ignore' }).status === 0;
const skip = !canRun && 'bash/git not available';

const OTHER_GATES = ['deps', 'sast', 'file-size', 'coverage', 'sonar', 'dast'];
// Variables that change what a run scans or where its report is copied.
const DROPPED = /^(ADF_|CLAUDE_|QUALITY_GATES_|CI$|GITHUB_ACTIONS$|GITLAB_CI$|BASE_SHA$)/;

/** A git repo with only the secrets gate on, and a gitleaks stub that finds nothing first on PATH. */
function project(t, { files = [], configPath = '' } = {}) {
  const dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'qg-setup-guard-')));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));

  const bin = path.join(dir, '.stub-bin');
  fs.mkdirSync(bin);
  fs.writeFileSync(path.join(bin, 'gitleaks'), '#!/usr/bin/env bash\nexit 0\n', { mode: 0o755 });

  const env = {};
  for (const [key, value] of Object.entries(process.env)) if (!DROPPED.test(key)) env[key] = value;
  env.PATH = `${bin}${path.delimiter}${env.PATH}`;
  env.GIT_CONFIG_GLOBAL = path.join(dir, '.empty-gitconfig');
  env.GIT_CONFIG_NOSYSTEM = '1';
  fs.writeFileSync(env.GIT_CONFIG_GLOBAL, '');
  assert.equal(spawnSync('git', ['init', '-q'], { cwd: dir, env }).status, 0);

  const config = ['gates:', '  secrets:', '    enabled: true'];
  for (const gate of OTHER_GATES) config.push(`  ${gate}:`, '    enabled: false');
  if (configPath) config.push('gitleaks:', `  config_path: ${configPath}`);
  fs.mkdirSync(path.join(dir, '.quality-gates'));
  fs.writeFileSync(path.join(dir, '.quality-gates', 'config.yaml'), `${config.join('\n')}\n`);

  for (const rel of files) {
    fs.mkdirSync(path.dirname(path.join(dir, rel)), { recursive: true });
    fs.writeFileSync(path.join(dir, rel), 'title = "test"\n');
  }
  return { dir, env };
}

const fullRun = ({ dir, env }) => spawnSync('bash', [RUN_ALL], { cwd: dir, env, encoding: 'utf8', timeout: 60000 });
const refused = (out) => /Setup incomplete/.test(out.stderr) && /\[secrets\]/.test(out.stderr);
/** The run got past the guard: the banner is printed right after it. */
const passedGuard = (out) => !refused(out) && /Running Quality Gates/.test(out.stdout);

test('the guard accepts the config that setup writes', { skip }, (t) => {
  const out = fullRun(project(t, { files: ['.quality-gates/gitleaks.toml'] }));
  assert.ok(passedGuard(out), out.stdout + out.stderr);
});

test('the guard accepts a root .gitleaks.toml', { skip }, (t) => {
  const out = fullRun(project(t, { files: ['.gitleaks.toml'] }));
  assert.ok(passedGuard(out), out.stdout + out.stderr);
});

test('the guard accepts the path in gitleaks.config_path', { skip }, (t) => {
  const out = fullRun(project(t, { files: ['security/gitleaks.toml'], configPath: 'security/gitleaks.toml' }));
  assert.ok(passedGuard(out), out.stdout + out.stderr);
});

test('the guard refuses when no gitleaks config exists and names the three places', { skip }, (t) => {
  const out = fullRun(project(t, { configPath: 'security/missing.toml' }));
  assert.equal(out.status, 1, out.stdout + out.stderr);
  assert.ok(refused(out), out.stderr);
  for (const place of ['gitleaks.config_path', '.quality-gates/gitleaks.toml', '.gitleaks.toml']) {
    assert.ok(out.stderr.includes(place), `${place} not named in: ${out.stderr}`);
  }
});
