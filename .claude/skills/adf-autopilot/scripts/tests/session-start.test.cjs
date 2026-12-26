'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');
const { autopilotLine } = require('../session-start.cjs');

const HOOK = path.join(__dirname, '..', 'session-start.cjs');
const SESSION_INIT = path.join(__dirname, '../../../../hooks/session-init.cjs');
const ATTENDED = { CLAUDE_CODE_SESSION_ATTENDED: '1' };

function project(t, config) {
  const root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'adf-autopilot-start-')));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  fs.mkdirSync(path.join(root, '.claude', 'autopilot'), { recursive: true });
  if (config !== undefined) fs.writeFileSync(path.join(root, '.claude', 'autopilot', 'config.json'), config);
  return root;
}

test('an attended session with autopilot on is told the exact prompt and schedule', (t) => {
  const line = autopilotLine(project(t, '{"enabled":true,"everyMinutes":120}'), ATTENDED);
  assert.match(line, /CronList/);
  assert.match(line, /"Autopilot check, unattended[^"]+"/);
  assert.match(line, /"\d+ \*\/2 \* \* \*"/);
});

test('the schedule and the command do not depend on how the folder is reached', { skip: process.platform === 'win32' }, (t) => {
  const root = project(t, '{"enabled":true}');
  const link = path.join(root, 'link');
  fs.symlinkSync(root, link);
  const cron = (text) => /"(\d+ \* \* \* \*)"/.exec(text)[1];
  assert.equal(cron(autopilotLine(link, ATTENDED)), cron(autopilotLine(root, ATTENDED)));
  assert.ok(autopilotLine(root, ATTENDED).includes(`node "${path.join(root, '.claude/skills/adf-autopilot/scripts/autopilot.cjs')}" job`));
});

test('no line when off, never set up, broken, or not attended', (t) => {
  for (const config of [undefined, '{"enabled":false}', '{not json', '[]', '{"enabled":true,"everyMinutes":45}']) {
    assert.equal(autopilotLine(project(t, config), ATTENDED), '', String(config));
  }
  const on = project(t, '{"enabled":true}');
  for (const env of [{}, { CLAUDE_CODE_SESSION_ATTENDED: '0' }, { CLAUDE_CODE_SESSION_ATTENDED: '' }]) assert.equal(autopilotLine(on, env), '');
});

test('where scheduled jobs are switched off the line says so and asks for no job', (t) => {
  const line = autopilotLine(project(t, '{"enabled":true}'), { ...ATTENDED, CLAUDE_CODE_DISABLE_CRON: '1' });
  assert.match(line, /does not run in this session/);
  assert.doesNotMatch(line, /CronCreate/);
  assert.match(autopilotLine(project(t, '{"enabled":true}'), { ...ATTENDED, CLAUDE_CODE_DISABLE_CRON: '0' }), /CronCreate/);
});

const run = (hook, root, cwd = root) => spawnSync(process.execPath, [hook], {
  cwd, input: JSON.stringify({ hook_event_name: 'SessionStart', source: 'startup', session_id: 'autopilot-start', cwd }), encoding: 'utf8',
  env: { ...process.env, ...ATTENDED, CLAUDE_CODE_DISABLE_CRON: '', HOME: root, CLAUDE_PROJECT_DIR: root, CLAUDE_ENV_FILE: '' },
});

test('the hook prints the line, also from a subfolder, and stays silent and harmless when the settings are broken', (t) => {
  const root = project(t, '{"enabled":true}');
  fs.mkdirSync(path.join(root, 'src'));
  for (const cwd of [root, path.join(root, 'src')]) {
    const on = run(HOOK, root, cwd);
    assert.equal(on.status, 0);
    assert.match(on.stdout, /^Autopilot is on in this checkout/);
  }
  const broken = run(HOOK, project(t, '{not json'));
  assert.deepEqual([broken.status, broken.stdout, broken.stderr], [0, '', '']);
});

test('a session in a linked worktree gets no line: the schedule belongs to the main checkout', (t) => {
  const root = project(t, '{"enabled":true}');
  const git = (...args) => assert.equal(spawnSync('git', ['-C', root, '-c', 'user.name=t', '-c', 'user.email=t@example.com', ...args]).status, 0);
  git('init', '-q');
  git('commit', '-q', '--allow-empty', '-m', 'first');
  const linked = path.join(root, 'linked');
  git('worktree', 'add', '-q', linked);
  fs.mkdirSync(path.join(linked, '.claude'));
  assert.equal(run(HOOK, linked).stdout, '');
});

test('the line comes from this hook only, and settings.json registers it for every way a session starts', { skip: !fs.existsSync(SESSION_INIT) }, (t) => {
  assert.doesNotMatch(run(SESSION_INIT, project(t, '{"enabled":true}')).stdout, /Autopilot is on/);
  const settings = JSON.parse(fs.readFileSync(path.join(__dirname, '../../../../settings.json'), 'utf8'));
  const group = settings.hooks.SessionStart.find((g) => g.hooks.some((h) => h.command.includes('adf-autopilot/scripts/session-start.cjs')));
  assert.equal(group.matcher, 'startup|resume|clear|compact');
});
