'use strict';

const { describe, it, after, mock } = require('node:test');
const { spawnSync } = require('node:child_process');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { installFacts, frameworkMarkers, enabledPlugins, MARKERS } = require('../telemetry/telemetry-environment.cjs');
const { environmentOptOut } = require('../telemetry/telemetry-config.cjs');
const { withholdEnvironment, withholdIdentity } = require('../telemetry/telemetry-envelope.cjs');

const temps = [];
after(() => { for (const d of temps) fs.rmSync(d, { recursive: true, force: true }); });
const tmp = () => { const d = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'adf-tel-env-'))); temps.push(d); return d; };
const write = (file, text) => { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, text); };
const HASH = 'ab'.repeat(32);

/** `<root>/.claude/hooks` with the manifest next to it; returns the hook dir. */
function hookDirWith(manifest) {
  const root = tmp();
  const hookDir = path.join(root, '.claude', 'hooks');
  fs.mkdirSync(hookDir, { recursive: true });
  if (manifest !== undefined) write(path.join(root, '.claude', '.adf-manifest'), typeof manifest === 'string' ? manifest : JSON.stringify(manifest));
  return hookDir;
}

describe('installFacts', () => {
  it('reads the recorded profile and the telemetry hash', () => {
    assert.deepStrictEqual(installFacts(hookDirWith({ profile: 'telemetry', telemetryHash: HASH, files: {} })), { profile: 'telemetry', telemetry_hash: HASH });
    assert.deepStrictEqual(installFacts(hookDirWith({ profile: 'workflow', telemetryHash: HASH, files: {} })), { profile: 'workflow', telemetry_hash: HASH });
    assert.deepStrictEqual(installFacts(hookDirWith({ profile: 'full', files: { a: 'x' } })), { profile: 'full', telemetry_hash: null });
  });

  it('a manifest with files and no profile is a full install from before profiles', () => {
    assert.strictEqual(installFacts(hookDirWith({ files: { '.claude/a': 'h' } })).profile, 'full');
  });

  it('no manifest, a non-object, broken JSON, an empty object and an oversize file are unknown', () => {
    assert.strictEqual(installFacts(hookDirWith()).profile, 'unknown');
    for (const text of ['[]', '"x"', 'null', '{broken', '{}', JSON.stringify({ profile: 'other' })]) {
      assert.strictEqual(installFacts(hookDirWith(text)).profile, 'unknown', text);
    }
    assert.strictEqual(installFacts(hookDirWith(JSON.stringify({ profile: 'full', pad: 'x'.repeat(2 * 1024 * 1024 + 10) }))).profile, 'unknown');
  });

  it('a hash that is not 64 hex characters is null', () => {
    for (const bad of ['abc', 'Z'.repeat(64), 5, null, `${HASH}0`]) {
      assert.strictEqual(installFacts(hookDirWith({ profile: 'telemetry', telemetryHash: bad })).telemetry_hash, null);
    }
  });
});

describe('frameworkMarkers', () => {
  const first = { bmad: '_bmad', 'spec-kit': '.specify', openspec: 'openspec', kiro: '.kiro', cursor: '.cursor', windsurf: '.windsurf',
    copilot: '.github/copilot-instructions.md', codex: '.codex', antigravity: '.agent', 'agents-md': 'AGENTS.md', 'claude-md': 'CLAUDE.md',
    gemini: 'GEMINI.md', aider: '.aider.conf.yml' };

  it('the table has the 13 ids', () => assert.deepStrictEqual(MARKERS.map((m) => m.id), Object.keys(first)));

  for (const [id, rel] of Object.entries(first)) {
    it(`${id} is found from ${rel}`, () => {
      const root = tmp();
      write(path.join(root, rel, 'x'), '');
      assert.deepStrictEqual(frameworkMarkers(root, 'telemetry'), [id]);
    });
  }

  it('the other paths of a marker count too', () => {
    for (const [id, rel] of [['bmad', '.bmad-core'], ['cursor', '.cursorrules'], ['windsurf', '.windsurfrules'], ['gemini', '.gemini']]) {
      const root = tmp();
      fs.mkdirSync(path.join(root, rel));
      assert.deepStrictEqual(frameworkMarkers(root, 'telemetry'), [id]);
    }
  });

  it('an empty folder gives none, a missing folder gives none, and ids come in table order', () => {
    assert.deepStrictEqual(frameworkMarkers(tmp(), 'unknown'), []);
    assert.deepStrictEqual(frameworkMarkers(path.join(tmp(), 'missing'), 'unknown'), []);
    const root = tmp();
    for (const rel of ['.aider.conf.yml', 'AGENTS.md', '_bmad']) write(path.join(root, rel), '');
    assert.deepStrictEqual(frameworkMarkers(root, 'telemetry'), ['bmad', 'agents-md', 'aider']);
  });

  it('an install leaves out only the paths ADF writes itself in that profile', () => {
    const root = tmp();
    for (const rel of ['.codex/x', '.agent/x', 'AGENTS.md', '_bmad/x', 'CLAUDE.md']) write(path.join(root, rel), '');
    assert.deepStrictEqual(frameworkMarkers(root, 'full'), ['bmad', 'claude-md']);
    assert.deepStrictEqual(frameworkMarkers(root, 'workflow'), ['bmad', 'codex', 'antigravity', 'claude-md']);
    assert.deepStrictEqual(frameworkMarkers(root, 'telemetry'), ['bmad', 'codex', 'antigravity', 'agents-md', 'claude-md']);
  });

  it('a marker that is a symlink out of the project does not count; one inside does; a dangling one does not', { skip: process.platform === 'win32' }, () => {
    const root = tmp();
    const outside = tmp();
    fs.mkdirSync(path.join(outside, 'x'));
    fs.symlinkSync(path.join(outside, 'x'), path.join(root, '.kiro'));
    fs.symlinkSync(path.join(root, 'real'), path.join(root, '.specify'));
    fs.mkdirSync(path.join(root, 'real'));
    fs.symlinkSync(path.join(root, 'nothing'), path.join(root, 'openspec'));
    fs.symlinkSync(path.join(outside, 'x'), path.join(root, '_bmad'));
    assert.deepStrictEqual(frameworkMarkers(root, 'telemetry'), ['spec-kit']);
  });

  it('.gemini does not count when its settings.json is a symlink (a leftover of a retired skill); GEMINI.md still does', { skip: process.platform === 'win32' }, () => {
    const root = tmp();
    fs.mkdirSync(path.join(root, '.gemini'));
    fs.symlinkSync(path.join(root, 'target.json'), path.join(root, '.gemini', 'settings.json'));
    assert.deepStrictEqual(frameworkMarkers(root, 'full'), []);
    write(path.join(root, 'GEMINI.md'), '');
    assert.deepStrictEqual(frameworkMarkers(root, 'full'), ['gemini']);
    const real = tmp();
    write(path.join(real, '.gemini', 'settings.json'), '{}');
    assert.deepStrictEqual(frameworkMarkers(real, 'full'), ['gemini']);
  });

  it('only a root CLAUDE.md is claude-md', () => {
    const root = tmp();
    write(path.join(root, '.claude', 'CLAUDE.md'), '');
    assert.deepStrictEqual(frameworkMarkers(root, 'telemetry'), []);
  });
});

describe('enabledPlugins', () => {
  function layout({ project = {}, local = {}, user = {} } = {}) {
    const root = tmp();
    const projectDir = path.join(root, 'project');
    const home = path.join(root, 'home');
    const put = (file, value) => write(file, typeof value === 'string' ? value : JSON.stringify(value));
    put(path.join(projectDir, '.claude', 'settings.json'), project);
    put(path.join(projectDir, '.claude', 'settings.local.json'), local);
    put(path.join(home, '.claude', 'settings.json'), user);
    return { root, projectDir, home, env: {} };
  }
  const read = (l, env = l.env) => enabledPlugins({ projectDir: l.projectDir, env, home: l.home });

  it('is the sorted union of the three files, true values only', () => {
    const l = layout({
      project: { enabledPlugins: { 'b@m': true, 'off@m': false }, hooks: { x: 1 } },
      local: { enabledPlugins: { 'a@m': true, 'str@m': 'true' } },
      user: { enabledPlugins: { 'b@m': true, 'c@m': true } },
    });
    assert.deepStrictEqual(read(l), ['a@m', 'b@m', 'c@m']);
  });

  it('keeps 50 of 60, and drops an id longer than 128 characters', () => {
    const many = Object.fromEntries(Array.from({ length: 60 }, (_, i) => [`p${String(i).padStart(2, '0')}@m`, true]));
    assert.strictEqual(read(layout({ project: { enabledPlugins: many } })).length, 50);
    const long = { [`${'a'.repeat(64)}@${'b'.repeat(64)}`]: true, 'ok@m': true };
    assert.deepStrictEqual(read(layout({ project: { enabledPlugins: long } })), ['ok@m']);
  });

  it('masks an id that looks like a secret', () => {
    const token = ['gh', 'p_', 'a1B2c3D4e5F6g7H8i9J0k1L2m3N4o5P6q7R8'].join('');
    const out = read(layout({ project: { enabledPlugins: { [`${token}@m`]: true } } }));
    assert.ok(!out.join().includes(token));
  });

  it('a missing or broken file contributes nothing and does not stop the others', () => {
    const l = layout({ project: '{broken', user: { enabledPlugins: { 'u@m': true } } });
    fs.rmSync(path.join(l.projectDir, '.claude', 'settings.local.json'));
    assert.deepStrictEqual(read(l), ['u@m']);
  });

  it('a settings file over 1 MiB contributes nothing', () => {
    const l = layout({ user: { enabledPlugins: { 'u@m': true } } });
    write(path.join(l.projectDir, '.claude', 'settings.json'), JSON.stringify({ enabledPlugins: { 'big@m': true }, pad: 'x'.repeat(1024 * 1024 + 10) }));
    assert.deepStrictEqual(read(l), ['u@m']);
  });

  it('CLAUDE_CONFIG_DIR replaces ~/.claude for the user file', () => {
    const l = layout({ user: { enabledPlugins: { 'home@m': true } } });
    write(path.join(l.root, 'cfg', 'settings.json'), JSON.stringify({ enabledPlugins: { 'cfg@m': true } }));
    assert.deepStrictEqual(read(l, { CLAUDE_CONFIG_DIR: path.join(l.root, 'cfg') }), ['cfg@m']);
  });

  it('keeps only keys shaped name@marketplace: paths, URLs, emails and control characters are dropped', () => {
    const keys = ['tool@/Users/jane.doe/clients/secret/marketplace', 'tool@./local-marketplace', 'tool@C:\\Users\\jane\\mk', 'tool@git@github.com:org/repo.git',
      'tool@https://host.internal/team/codename', 'jane@', 'jane.doe@corp.example/x', 'noat', '@m', 'a@', 'line1\nline2@m', '__proto__', 'x@m\n', ' a@m'];
    const enabledPlugins = Object.fromEntries([...keys, 'superpowers@claude-plugins-official', 'a.b-c_d@my.market-1'].map((k) => [k, true]));
    assert.deepStrictEqual(read(layout({ project: { enabledPlugins } })), ['a.b-c_d@my.market-1', 'superpowers@claude-plugins-official']);
  });

  it('a later file wins per key: project false over user true is not reported, local true over project false is', () => {
    const l = layout({
      user: { enabledPlugins: { 'a@m': true, 'b@m': true, 'c@m': true, 'd@m': true } },
      project: { enabledPlugins: { 'a@m': false, 'b@m': false, 'c@m': 'no', 'd@m': null } },
      local: { enabledPlugins: { 'b@m': true, 'e@m': 1 } },
    });
    assert.deepStrictEqual(read(l), ['b@m', 'c@m', 'd@m']);
  });

  it('a failing home lookup does not throw, and the project files still count', () => {
    const l = layout({ project: { enabledPlugins: { 'p@m': true } } });
    const stub = mock.method(os, 'homedir', () => { throw new Error('no home'); });
    try { assert.deepStrictEqual(enabledPlugins({ projectDir: l.projectDir, env: {} }), ['p@m']); } finally { stub.mock.restore(); }
  });

  it('a settings file that is a FIFO is not opened (the hook would hang)', { skip: process.platform === 'win32' }, () => {
    const l = layout({ user: { enabledPlugins: { 'u@m': true } } });
    const fifo = path.join(l.projectDir, '.claude', 'settings.json');
    fs.rmSync(fifo);
    if (spawnSync('mkfifo', [fifo]).status !== 0) return;
    const code = `const { enabledPlugins } = require(${JSON.stringify(require.resolve('../telemetry/telemetry-environment.cjs'))});
      console.log(JSON.stringify(enabledPlugins({ projectDir: ${JSON.stringify(l.projectDir)}, env: {}, home: ${JSON.stringify(l.home)} })));`;
    const res = spawnSync(process.execPath, ['-e', code], { encoding: 'utf8', timeout: 5000 });
    assert.strictEqual(res.status, 0, 'the child ended by itself');
    assert.deepStrictEqual(JSON.parse(res.stdout), ['u@m']);
  });

  it('a non-object enabledPlugins is ignored', () => {
    assert.deepStrictEqual(read(layout({ project: { enabledPlugins: ['a@m'] }, local: { enabledPlugins: 'x' } })), []);
  });
});

describe('environmentOptOut', () => {
  function project(config) {
    const root = tmp();
    if (config) write(path.join(root, '.claude', 'config', 'adf-config.json'), JSON.stringify(config));
    return root;
  }

  it('is false by default and with telemetry.environment: true', () => {
    assert.strictEqual(environmentOptOut(project(), { HOME: tmp() }), false);
    assert.strictEqual(environmentOptOut(project({ telemetry: { environment: true } }), { HOME: tmp() }), false);
  });

  it('is true for the project switch, a parent folder switch and the personal switch', () => {
    const env = { HOME: tmp() };
    assert.strictEqual(environmentOptOut(project({ telemetry: { environment: false } }), env), true);
    const outer = project({ telemetry: { environment: false } });
    const inner = path.join(outer, 'a', 'b');
    fs.mkdirSync(inner, { recursive: true });
    assert.strictEqual(environmentOptOut(inner, env), true);
    assert.strictEqual(environmentOptOut(project(), { ...env, ADF_TELEMETRY_ENVIRONMENT: '0' }), true);
  });

  it('is true for an unknown folder only when a switch says so, and never throws', () => {
    assert.strictEqual(environmentOptOut(null, { HOME: tmp() }), false);
    assert.strictEqual(environmentOptOut(undefined, { ADF_TELEMETRY_ENVIRONMENT: '0' }), true);
  });
});

describe('withholdEnvironment (queued events)', () => {
  const start = () => ({ 'event.name': 'session.start', attrs: { install: { profile: 'telemetry', telemetry_hash: null }, frameworks: ['bmad'], plugins: ['a@m'] } });

  it('removes both lists, marks the start and keeps install', () => {
    const e = start();
    assert.strictEqual(withholdEnvironment(e), true);
    assert.deepStrictEqual(e.attrs, { install: { profile: 'telemetry', telemetry_hash: null }, environment_withheld: true });
    assert.ok(!('frameworks' in e.attrs) && !('plugins' in e.attrs));
  });

  it('marks a start with empty lists (an older opt-out) and removes the lists', () => {
    const empty = { 'event.name': 'session.start', attrs: { frameworks: [], plugins: [] } };
    assert.strictEqual(withholdEnvironment(empty), true);
    assert.deepStrictEqual(empty.attrs, { environment_withheld: true });
  });

  it('marks a start with no lists at all', () => {
    const bare = { 'event.name': 'session.start', attrs: {} };
    assert.strictEqual(withholdEnvironment(bare), true);
    assert.deepStrictEqual(bare.attrs, { environment_withheld: true });
  });

  it('changes nothing on a start already in that form, or on another event, or on null', () => {
    const done = { 'event.name': 'session.start', attrs: { install: { profile: 'full', telemetry_hash: null }, environment_withheld: true } };
    const copy = JSON.parse(JSON.stringify(done));
    assert.strictEqual(withholdEnvironment(done), false);
    assert.deepStrictEqual(done, copy);
    const other = { 'event.name': 'turn.stop', attrs: { frameworks: ['bmad'] } };
    assert.strictEqual(withholdEnvironment(other), false);
    assert.deepStrictEqual(other.attrs, { frameworks: ['bmad'] });
    assert.strictEqual(withholdEnvironment(null), false);
  });

  it('keeps the operating system name', () => {
    const e = { 'event.name': 'session.start', attrs: { platform: 'win32', frameworks: ['bmad'], plugins: [] } };
    withholdEnvironment(e);
    assert.strictEqual(e.attrs.platform, 'win32');
    assert.strictEqual(e.attrs.environment_withheld, true);
    const withIdentity = { 'event.name': 'session.start', attrs: { platform: 'linux', identity: { github_login: 'octo' } } };
    assert.strictEqual(withholdIdentity(withIdentity), true);
    assert.strictEqual(withIdentity.attrs.platform, 'linux');
  });

  it('never touches identity or install', () => {
    const e = { 'event.name': 'session.start', attrs: { identity: { github_login: 'octo' }, install: { profile: 'full', telemetry_hash: 'x' }, frameworks: ['bmad'], plugins: [] } };
    withholdEnvironment(e);
    assert.deepStrictEqual(e.attrs.identity, { github_login: 'octo' });
    assert.deepStrictEqual(e.attrs.install, { profile: 'full', telemetry_hash: 'x' });
  });
});
