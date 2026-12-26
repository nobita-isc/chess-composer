#!/usr/bin/env node
/**
 * Tests for `workspace init --add-member` and the org fallback from an existing system map
 * Run: node --test .claude/skills/adf-workspace/scripts/tests/workspace-init-members.test.cjs
 */

'use strict';

const { describe, it } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const { makeTcxWorkspace } = require('../../../../hooks/__tests__/fixtures/workspace-fixtures.cjs');
const { cli, cliJson, git, readJson, mirrorOf, outsideDir } = require('./workspace-test-helpers.cjs');

const memberOf = (root, name) => readJson(root, 'adf-workspace.json').members.find((m) => m.name === name);

describe('init --add-member', () => {
  it('lists a member that is not cloned, and bootstrap clones it', (t) => {
    const ws = makeTcxWorkspace(t);
    const mirror = mirrorOf(t, ws.members.order, 'order');
    fs.rmSync(path.join(ws.root, 'services/order'), { recursive: true, force: true });
    const init = cliJson(ws.root, ['init', '--add-member', `services/order=${mirror.url}`]);
    assert.strictEqual(init.code, 0, JSON.stringify(init.json));
    assert.deepStrictEqual(memberOf(ws.root, 'order'), {
      name: 'order', path: 'services/order', repo: mirror.url, git: { flow: 'off', enforcement: 'ask', mainBranch: 'main' },
    });
    const boot = cliJson(ws.root, ['bootstrap', '--allow-local']);
    assert.strictEqual(boot.code, 0, JSON.stringify(boot.json));
    assert.ok(fs.existsSync(path.join(ws.root, 'services/order/.git')));
  });

  it('resolves a relative repo against the workspace root', (t) => {
    const ws = makeTcxWorkspace(t);
    const init = cliJson(ws.root, ['init', '--add-member', 'services/oms=../remotes/oms.git']);
    assert.strictEqual(init.code, 0, JSON.stringify(init.json));
    assert.strictEqual(memberOf(ws.root, 'oms').repo, path.resolve(ws.root, '../remotes/oms.git'));
  });

  it('refuses a bad entry with exit 2 and never prints the repo value', (t) => {
    const leaky = (rest) => `https://user:${'tok'}@${rest}`;
    const cases = [
      'tools/x=https://github.com/acme/x.git',
      `services/x=${leaky('github.com/acme/x.git')}`,
      'services/order=https://github.com/acme/x.git',
      leaky('github.com/acme/r'),
      `${leaky('github.com/acme/r')}=services/x`,
      'services/x=not a url tok',
    ];
    for (const value of cases) {
      const ws = makeTcxWorkspace(t);
      const plain = cli(ws.root, ['init', '--add-member', value]);
      const json = cliJson(ws.root, ['init', '--add-member', value]);
      assert.strictEqual(plain.code, 2, value);
      assert.strictEqual(json.code, 2, value);
      for (const text of [plain.out, plain.err, JSON.stringify(json.json), json.err]) assert.ok(!text.includes('tok'), `${value} leaked: ${text}`);
      assert.ok(!fs.existsSync(path.join(ws.root, 'adf-workspace.json')), 'nothing written');
    }
  });

  it('collects repeated --add-member flags and refuses the --add-member=<value> form', (t) => {
    const ws = makeTcxWorkspace(t);
    const base = outsideDir(t);
    const r = cliJson(ws.root, ['init', '--add-member', `services/a=${path.join(base, 'a.git')}`, '--add-member', `services/b=${path.join(base, 'b.git')}`]);
    assert.strictEqual(r.code, 0, JSON.stringify(r.json));
    assert.ok(memberOf(ws.root, 'a') && memberOf(ws.root, 'b'));
    const other = makeTcxWorkspace(t);
    const eq = cliJson(other.root, ['init', `--add-member=services/a=${path.join(base, 'a.git')}`]);
    assert.strictEqual(eq.code, 2);
    assert.ok(!fs.existsSync(path.join(other.root, 'adf-workspace.json')));
  });

  it('appends to an existing manifest and skips a path already listed', (t) => {
    const ws = makeTcxWorkspace(t);
    assert.strictEqual(cliJson(ws.root, ['init']).code, 0);
    const repo = path.join(outsideDir(t), 'new.git');
    const added = cliJson(ws.root, ['init', '--add-member', `services/new=${repo}`]);
    assert.strictEqual(added.code, 0, JSON.stringify(added.json));
    assert.strictEqual(added.json.outputs.find((o) => o.path === 'adf-workspace.json').status, 'updated');
    assert.strictEqual(memberOf(ws.root, 'new').repo, repo);
    assert.strictEqual(cliJson(ws.root, ['check']).code, 0);
    const again = cliJson(ws.root, ['init', '--add-member', `services/new=${repo}`]);
    assert.strictEqual(again.json.outputs.find((o) => o.path === 'adf-workspace.json').status, 'kept');
    assert.ok(again.json.notes.some((n) => n.includes('services/new: already in adf-workspace.json, --add-member skipped')));
  });

  it('refuses a path that already holds a nested repo on an existing manifest', (t) => {
    const ws = makeTcxWorkspace(t);
    assert.strictEqual(cliJson(ws.root, ['init']).code, 0);
    const manifest = readJson(ws.root, 'adf-workspace.json');
    manifest.members = manifest.members.filter((m) => m.name !== 'order');
    fs.writeFileSync(path.join(ws.root, 'adf-workspace.json'), `${JSON.stringify(manifest, null, 2)}\n`);
    const r = cliJson(ws.root, ['init', '--add-member', `services/order=${path.join(outsideDir(t), 'o.git')}`]);
    assert.strictEqual(r.code, 2);
  });
});

describe('init org from the system map', () => {
  const localOrigins = (ws) => {
    git(ws.root, 'remote', 'remove', 'origin');
    for (const [name, dir] of Object.entries(ws.members)) git(dir, 'remote', 'set-url', 'origin', path.join(path.dirname(ws.root), 'local', `${name}.git`));
  };

  it('takes org from the map when no origin names an owner, and says so', (t) => {
    const ws = makeTcxWorkspace(t, { map: { version: 1, org: ['acme'], components: [], contracts: [] } });
    localOrigins(ws);
    const { code, json } = cliJson(ws.root, ['init', '--dry-run']);
    assert.strictEqual(code, 0, JSON.stringify(json));
    assert.deepStrictEqual(json.org.list, ['acme']);
    assert.strictEqual(json.org.source, 'map');
    assert.match(cli(ws.root, ['init', '--dry-run']).out, /from the system map/);
  });

  it('still asks for --org when neither origins nor a map give one', (t) => {
    const ws = makeTcxWorkspace(t);
    localOrigins(ws);
    const { code, json } = cliJson(ws.root, ['init', '--dry-run']);
    assert.strictEqual(code, 1);
    assert.ok(json.errors.some((e) => e.includes('--org')));
  });
});
