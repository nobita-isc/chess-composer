/**
 * monorepo-consumes.cjs - Which path-placed contracts a monorepo component depends on, from file evidence.
 *
 * Evidence 1: a build file of the component holds a relative path (`./` or `../`, not in the middle of
 * another path) that resolves into a contract directory. Evidence 2: the component's package.json lists
 * a local package (`workspace:`, `file:` or `link:` spec) whose own build files give evidence 1. One hop,
 * no name matching, nothing is written and nothing throws.
 *
 * @module monorepo-consumes
 */

'use strict';

const fs = require('fs');
const path = require('path');
const { readTextCapped } = require('../../../../hooks/lib/read-text-capped.cjs');

const BUILD_FILES = ['package.json', 'Cargo.toml', 'go.mod', 'pom.xml', 'build.gradle', 'build.gradle.kts', 'pyproject.toml', 'build.rs'];
const DEP_FIELDS = ['dependencies', 'devDependencies', 'optionalDependencies', 'peerDependencies'];
const LOCAL_SPEC = /^(workspace|file|link):/;
const MAX_BYTES = 256 * 1024;
const MAX_DIRS = 500;
// Not preceded by a word character, `.` or `-`, nor by a `/` that follows one (so `src/../x` is not a hit)
const REL_PATH = /(?<![\w.-])(?<![\w.-]\/)(?:\.{1,2}\/)+[A-Za-z0-9._/-]+/g;

const within = (target, dir) => target === dir || target.startsWith(dir + path.sep);

/** Contract ids whose directory a relative path in one of the directory's build files points into. */
function pathEvidence(dir, contracts) {
  const hit = new Set();
  for (const file of BUILD_FILES) {
    const text = readTextCapped(path.join(dir, file), MAX_BYTES);
    if (text === null) continue;
    for (const [rel] of text.matchAll(REL_PATH)) {
      const target = path.resolve(dir, rel);
      for (const c of contracts) if (within(target, c.dir)) hit.add(c.id);
    }
  }
  return hit;
}

function readPackageJson(dir) {
  const text = readTextCapped(path.join(dir, 'package.json'), MAX_BYTES);
  if (text === null) return null;
  try {
    const doc = JSON.parse(text);
    return doc && typeof doc === 'object' ? doc : null;
  } catch { return null; }
}

function childDirs(dir) {
  try {
    return fs.readdirSync(dir, { withFileTypes: true })
      .filter((e) => e.isDirectory() && !e.name.startsWith('.') && e.name !== 'node_modules').map((e) => e.name).sort();
  } catch { return []; }
}

/** Package name to directory for `<root>/<a>/<b>/package.json`, at most MAX_DIRS directories visited. */
function localPackages(root) {
  const index = new Map();
  let visited = 0;
  for (const a of childDirs(root)) {
    for (const b of childDirs(path.join(root, a))) {
      if (++visited > MAX_DIRS) return index;
      const dir = path.join(root, a, b);
      const doc = readPackageJson(dir);
      if (doc && typeof doc.name === 'string' && !index.has(doc.name)) index.set(doc.name, dir);
    }
  }
  return index;
}

/**
 * @param {{ componentDir: string, contracts: { id: string, dir: string }[], packages: Map<string, string> }} args
 *   contracts: absolute directories of path-placed contracts; packages: result of localPackages
 * @returns {string[]} Contract ids, sorted and unique
 */
function monorepoConsumes({ componentDir, contracts, packages }) {
  if (contracts.length === 0) return [];
  const hit = pathEvidence(componentDir, contracts);
  const doc = readPackageJson(componentDir);
  if (doc) {
    for (const field of DEP_FIELDS) {
      const deps = doc[field];
      if (!deps || typeof deps !== 'object') continue;
      for (const [name, spec] of Object.entries(deps)) {
        const dir = packages.get(name);
        if (typeof spec !== 'string' || !LOCAL_SPEC.test(spec) || !dir || dir === componentDir) continue;
        for (const id of pathEvidence(dir, contracts)) hit.add(id);
      }
    }
  }
  return [...hit].sort();
}

module.exports = { monorepoConsumes, localPackages };
