#!/usr/bin/env node
/**
 * Tests for monorepo `consumes` seeding and the calls note of `workspace seed-map`
 * Run: node --test .claude/skills/adf-workspace/scripts/tests/monorepo-consumes.test.cjs
 */

'use strict';

const { describe, it } = require('node:test');
const assert = require('node:assert');
const { helpers } = require('../../../../hooks/__tests__/fixtures/workspace-fixtures.cjs');
const { validateSystemMap } = require('../../../../hooks/lib/system-map.cjs');
const { seedMap } = require('../lib/system-map-seed.cjs');
const { cli, cliJson, readJson, writeJson } = require('./workspace-test-helpers.cjs');

const { initRepo, write, json, tempDir, commitAll } = helpers;
const MAP = 'docs/architecture/system-map.json';
const NOTE = 'calls are not inferred: add them by hand on the calling or producing component (to, via, topic)';

function makeRepo(t) {
  const root = tempDir(t, 'adf-consumes-');
  initRepo(root);
  write(root, 'contracts/proto/order.proto', 'syntax = "proto3";\n');
  write(root, 'packages/proto/package.json', json({ name: '@acme/proto', scripts: { build: 'buf generate ../../contracts/proto' } }));
  write(root, 'services/notifier/package.json', json({ name: 'notifier', dependencies: { '@acme/proto': 'workspace:*', '@nestjs/core': '^10.0.0' } }));
  write(root, 'services/engine/pom.xml', '<project><build><sourceDirectory>${project.basedir}/../../contracts/proto</sourceDirectory></build></project>\n');
  write(root, 'services/web/package.json', json({ name: 'web', dependencies: { react: '^18.0.0' } }));
  write(root, 'services/stray/package.json', json({
    name: 'stray',
    dependencies: { '@acme/other': 'workspace:*' },
    scripts: { a: 'cat src/../../contracts/proto', b: 'cat ../../contracts/proto-old' },
  }));
  commitAll(root, 'chore: initial commit');
  return root;
}

const byName = (map, name) => map.components.find((c) => c.name === name);

describe('monorepo consumes', () => {
  it('finds a contract through a build file path and through a local package', (t) => {
    const root = makeRepo(t);
    const { map } = seedMap({ root });
    assert.deepStrictEqual(byName(map, 'engine').consumes, ['proto']);
    assert.deepStrictEqual(byName(map, 'notifier').consumes, ['proto']);
  });

  it('adds no edge without file evidence', (t) => {
    const root = makeRepo(t);
    const { map } = seedMap({ root });
    assert.strictEqual(byName(map, 'web').consumes, undefined);
    assert.strictEqual(byName(map, 'stray').consumes, undefined);
  });

  it('produces a valid map', (t) => {
    const root = makeRepo(t);
    const { map } = seedMap({ root });
    assert.deepStrictEqual(validateSystemMap(map).errors, []);
  });

  it('--merge leaves stored components as they are', (t) => {
    const root = makeRepo(t);
    writeJson(root, MAP, {
      version: 1,
      components: [{ name: 'notifier', path: 'services/notifier', role: 'backend' }],
      contracts: [{ id: 'proto', kind: 'proto', path: 'contracts/proto' }],
    });
    const r = cliJson(root, ['seed-map', '--merge']);
    assert.strictEqual(r.code, 0, r.err);
    const map = readJson(root, MAP);
    assert.strictEqual(byName(map, 'notifier').consumes, undefined);
    assert.deepStrictEqual(byName(map, 'engine').consumes, ['proto']);
  });
});

describe('seed-map calls note', () => {
  it('says calls are not inferred only when components were added', (t) => {
    const root = makeRepo(t);
    const first = cliJson(root, ['seed-map', '--dry-run']);
    assert.deepStrictEqual(first.json.notes, [NOTE]);
    const text = cli(root, ['seed-map']);
    assert.strictEqual(text.code, 0);
    assert.ok(text.out.includes(`note: ${NOTE}`), text.out);
    const again = cliJson(root, ['seed-map', '--merge']);
    assert.strictEqual(again.json.notes, undefined);
    assert.ok(!cli(root, ['seed-map', '--merge']).out.includes('note:'));
  });
});
