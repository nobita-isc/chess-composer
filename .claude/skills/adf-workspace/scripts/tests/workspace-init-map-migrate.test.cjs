#!/usr/bin/env node
/**
 * Tests for the conversion of a path-placed system map by `workspace init`
 * Run: node --test .claude/skills/adf-workspace/scripts/tests/workspace-init-map-migrate.test.cjs
 */

'use strict';

const { describe, it } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const { makeTcxWorkspace, makePolyglotMonorepo, helpers } = require('../../../../hooks/__tests__/fixtures/workspace-fixtures.cjs');
const { cli, cliJson, readJson, writeJson, outsideDir, MAP } = require('./workspace-test-helpers.cjs');

const CALLS = [{ to: 'gateway', via: 'grpc', topic: 'orders.v1 : Place' }];
const pathMap = (extra = []) => ({
  version: 1,
  org: ['acme'],
  components: [
    { name: 'order', path: 'services/order', role: 'backend', calls: CALLS, consumes: ['tcx-proto'] },
    { name: 'gateway', path: 'services/gateway', role: 'backend' },
    { name: 'core-api', path: 'services/core/api', role: 'backend' },
    ...extra,
  ],
  contracts: [{ id: 'tcx-proto', kind: 'proto', path: 'contracts/tcx-proto' }],
});
const outputOf = (json, rel) => json.outputs.find((o) => o.path === rel);
const find = (map, name) => map.components.find((c) => c.name === name);

describe('init converts a path-placed map', () => {
  it('gives entries a member, keeps calls and passes check', (t) => {
    const ws = makeTcxWorkspace(t, { map: pathMap() });
    const { code, json } = cliJson(ws.root, ['init']);
    assert.strictEqual(code, 0, JSON.stringify(json));
    assert.strictEqual(outputOf(json, MAP).status, 'updated');
    const map = readJson(ws.root, MAP);
    assert.strictEqual(find(map, 'order').member, 'order');
    assert.deepStrictEqual(find(map, 'core-api').member, 'core');
    assert.strictEqual(find(map, 'core-api').subpath, 'api');
    assert.strictEqual(map.contracts[0].member, 'tcx-proto');
    assert.deepStrictEqual(find(map, 'order').calls, CALLS);
    assert.deepStrictEqual(find(map, 'order').consumes, ['tcx-proto']);
    assert.ok([...map.components, ...map.contracts].every((e) => e.path === undefined && e.repo === undefined));
    assert.strictEqual(map.org, undefined);
    assert.strictEqual(cliJson(ws.root, ['check']).code, 0);
  });

  it('matches an entry to the member of the same name when the path moved', (t) => {
    const ws = makeTcxWorkspace(t, { map: pathMap([{ name: 'deploy', path: 'deploy', role: 'infra' }]) });
    helpers.initRepo(path.join(ws.root, 'infra/deploy'), 'https://github.com/acme/tcx-deploy.git');
    const { code, json } = cliJson(ws.root, ['init']);
    assert.strictEqual(code, 0, JSON.stringify(json));
    assert.strictEqual(find(readJson(ws.root, MAP), 'deploy').member, 'deploy');
  });

  it('writes nothing when an entry has no member, and --add-member supplies it', (t) => {
    const ws = makeTcxWorkspace(t, { map: pathMap([{ name: 'oms', path: 'services/oms', role: 'backend' }]) });
    const file = path.join(ws.root, MAP);
    const before = fs.readFileSync(file, 'utf8');
    for (const extra of [[], ['--dry-run']]) {
      const failed = cliJson(ws.root, ['init', ...extra]);
      assert.strictEqual(failed.code, 1);
      const message = failed.json.errors.join('\n');
      assert.ok(message.includes('oms (services/oms)') && message.includes('--add-member') && message.includes('remove the entries'), message);
      assert.strictEqual(fs.readFileSync(file, 'utf8'), before);
      for (const rel of ['adf-workspace.json', 'bootstrap.sh', '.ignore', 'docs/conventions/contracts.md']) assert.ok(!fs.existsSync(path.join(ws.root, rel)), `${rel} must not exist`);
    }
    const repo = path.join(outsideDir(t), 'oms.git');
    const ok = cliJson(ws.root, ['init', '--add-member', `services/oms=${repo}`]);
    assert.strictEqual(ok.code, 0, JSON.stringify(ok.json));
    assert.strictEqual(find(readJson(ws.root, MAP), 'oms').member, 'oms');
  });

  it('a dry run reports the update and leaves the file as it is', (t) => {
    const ws = makeTcxWorkspace(t, { map: pathMap() });
    const file = path.join(ws.root, MAP);
    const before = fs.readFileSync(file, 'utf8');
    const { json } = cliJson(ws.root, ['init', '--dry-run']);
    assert.strictEqual(outputOf(json, MAP).status, 'updated');
    assert.match(cli(ws.root, ['init', '--dry-run']).out, /would update: docs\/architecture\/system-map\.json/);
    assert.strictEqual(fs.readFileSync(file, 'utf8'), before);
  });

  it('notes a map it cannot read instead of dropping the reason', (t) => {
    const ws = makeTcxWorkspace(t);
    fs.mkdirSync(path.join(ws.root, 'docs/architecture'), { recursive: true });
    fs.writeFileSync(path.join(ws.root, MAP), '{ not json');
    const { code, json } = cliJson(ws.root, ['init']);
    assert.strictEqual(code, 0, JSON.stringify(json));
    assert.strictEqual(outputOf(json, MAP).status, 'kept');
    assert.ok(json.notes.some((n) => n.startsWith(`${MAP}: not converted (`)), JSON.stringify(json.notes));
  });

  it('writes nothing when the converted map would be invalid', (t) => {
    const map = pathMap();
    map.components[2].path = 'services/core/';
    const ws = makeTcxWorkspace(t, { map });
    const file = path.join(ws.root, MAP);
    const before = fs.readFileSync(file, 'utf8');
    const { code, json } = cliJson(ws.root, ['init']);
    assert.strictEqual(code, 1);
    assert.ok(json.errors.join('\n').includes('the converted map is invalid, nothing written'), JSON.stringify(json.errors));
    assert.strictEqual(fs.readFileSync(file, 'utf8'), before);
    assert.ok(!fs.existsSync(path.join(ws.root, 'adf-workspace.json')));
  });

  it('keeps a member-placed map, and never converts in a monorepo', (t) => {
    const placed = makeTcxWorkspace(t, { map: { version: 1, components: [{ name: 'order', member: 'order', role: 'backend' }], contracts: [] } });
    assert.strictEqual(outputOf(cliJson(placed.root, ['init']).json, MAP).status, 'kept');

    const { root } = makePolyglotMonorepo(t);
    const map = { version: 1, components: [{ name: 'billing', path: 'services/billing', role: 'backend' }], contracts: [] };
    writeJson(root, MAP, map);
    const run = cliJson(root, ['init']);
    assert.strictEqual(outputOf(run.json, MAP).status, 'kept');
    assert.deepStrictEqual(readJson(root, MAP), map);
  });
});
