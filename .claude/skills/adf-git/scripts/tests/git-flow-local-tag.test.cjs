'use strict';

// Tagging without CI: tag-release pushes the tag itself, through the native pre-push hook, and checks
// the remote's tags before saying a merge is already tagged.

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const { spawnSync } = require('node:child_process');
const { sh, flow, withAdfScripts, makeRepo, write, commit, mergeInto } = require('./git-flow-test-repo.cjs');

const RT = { flow: 'release-train' };

/** A release branch merged into main (pushed), as GitHub's "Create a merge commit" would. */
function mergedRelease(work) {
  sh(work, 'git', 'checkout', '--quiet', '-b', 'release/1.1.0');
  write(work, 'package.json', `${JSON.stringify({ name: 'demo', version: '1.1.0' }, null, 2)}\n`);
  commit(work, 'chore(release): 1.1.0');
  return mergeInto(work, 'main', 'release/1.1.0', 'Merge pull request #4 from acme/release/1.1.0');
}

const remoteTags = (work) => sh(work, 'git', 'ls-remote', '--tags', 'origin');

describe('tag-release without CI', () => {
  it('pushes the tag through an installed native pre-push hook', (t) => {
    const { work } = makeRepo(t, { git: RT });
    const sha = mergedRelease(work);
    withAdfScripts(work);
    assert.equal(flow(work, 'install-git-hooks', '--only', 'pre-push').code, 0);
    const r = flow(work, 'tag-release', '--sha', sha, '--no-gh');
    assert.equal(r.code, 0, r.err);
    assert.match(r.out, /tagged v1\.1\.0/);
    assert.match(remoteTags(work), /refs\/tags\/v1\.1\.0/);
  });

  it('the hook still refuses a hand-pushed release tag, and points at tag-release', (t) => {
    const { work } = makeRepo(t, { git: RT });
    const sha = mergedRelease(work);
    withAdfScripts(work);
    flow(work, 'install-git-hooks', '--only', 'pre-push');
    sh(work, 'git', 'tag', '-a', 'v1.1.0', '-m', 'v1.1.0', sha);
    const r = spawnSync('git', ['push', 'origin', 'refs/tags/v1.1.0'], { cwd: work, encoding: 'utf8' });
    assert.notEqual(r.status, 0);
    assert.match(r.stderr, /release tag/);
    assert.match(r.stderr, /tag-release/);
    assert.doesNotMatch(r.stderr, /CI creates release tags/);
  });

  it('pushes a tag that exists only locally instead of calling it already tagged', (t) => {
    const { work } = makeRepo(t, { git: RT });
    const sha = mergedRelease(work);
    sh(work, 'git', 'tag', '-a', 'v1.1.0', '-m', 'v1.1.0', sha);
    assert.equal(remoteTags(work).includes('v1.1.0'), false);
    const r = flow(work, 'tag-release', '--sha', sha, '--no-gh');
    assert.equal(r.code, 0, r.err);
    assert.match(remoteTags(work), /refs\/tags\/v1\.1\.0/);
    assert.match(flow(work, 'tag-release', '--sha', sha, '--no-gh').out, /already points at this merge/);
  });

  it('treats an annotated remote tag at this merge as already tagged', (t) => {
    const { work } = makeRepo(t, { git: RT });
    const sha = mergedRelease(work);
    sh(work, 'git', 'tag', '-a', 'v1.1.0', '-m', 'v1.1.0', sha);
    sh(work, 'git', 'push', '--quiet', 'origin', 'refs/tags/v1.1.0');
    const r = flow(work, 'tag-release', '--sha', sha, '--no-gh');
    assert.equal(r.code, 0, r.err);
    assert.match(r.out, /already points at this merge/);
  });

  it('reports a remote tag on another commit, even when a local tag is at this merge', (t) => {
    const { work } = makeRepo(t, { git: RT });
    const sha = mergedRelease(work);
    sh(work, 'git', 'tag', '-a', 'v1.1.0', '-m', 'other', 'HEAD~1');
    sh(work, 'git', 'push', '--quiet', 'origin', 'refs/tags/v1.1.0');
    sh(work, 'git', 'tag', '-f', '-a', 'v1.1.0', '-m', 'v1.1.0', sha);
    const r = flow(work, 'tag-release', '--sha', sha, '--no-gh');
    assert.equal(r.code, 1);
    assert.match(r.err, /v1\.1\.0 already exists on another commit/);
  });

  it('fails when the remote cannot be read, instead of trusting the local tags', (t) => {
    const { work } = makeRepo(t, { git: RT });
    const sha = mergedRelease(work);
    sh(work, 'git', 'tag', '-a', 'v1.1.0', '-m', 'v1.1.0', sha);
    sh(work, 'git', 'remote', 'set-url', 'origin', '/nonexistent/adf-remote.git');
    const r = flow(work, 'tag-release', '--sha', sha, '--no-gh', '--remote', 'origin');
    assert.equal(r.code, 1);
    assert.match(r.err, /could not read the tags of origin/);
  });

  it('fetches the merge first when this clone does not have it yet', (t) => {
    const { work, remote, dir } = makeRepo(t, { git: RT });
    sh(dir, 'git', 'clone', '--quiet', remote, 'stale');
    const stale = require('node:path').join(dir, 'stale');
    const sha = mergedRelease(work);
    assert.throws(() => sh(stale, 'git', 'cat-file', '-e', `${sha}^{commit}`));
    const r = flow(stale, 'tag-release', '--sha', sha, '--head', 'release/1.1.0', '--no-gh');
    assert.equal(r.code, 0, r.err);
    assert.match(r.out, /tagged v1\.1\.0/);
    assert.match(remoteTags(work), /refs\/tags\/v1\.1\.0/);
  });

  it('says the tag was not made, not that the merge broke the flow, when the remote cannot be read', (t) => {
    const { work } = makeRepo(t, { git: RT });
    const sha = mergedRelease(work);
    sh(work, 'git', 'remote', 'set-url', 'origin', '/nonexistent/adf-remote.git');
    const r = flow(work, 'tag-release', '--sha', sha, '--no-gh', '--remote', 'origin');
    assert.equal(r.code, 1);
    assert.match(r.err, /^not tagged: could not read the tags of origin/);
    assert.doesNotMatch(r.err, /breaks the flow/);
  });

  it('names a local tag on another commit as local, and the dry run says a real run checks the remote', (t) => {
    const { work } = makeRepo(t, { git: RT });
    const sha = mergedRelease(work);
    sh(work, 'git', 'tag', '-a', 'v1.1.0', '-m', 'other', 'HEAD~1');
    const r = flow(work, 'tag-release', '--sha', sha, '--no-gh');
    assert.equal(r.code, 1);
    assert.match(r.err, /v1\.1\.0 already exists locally on another commit \(delete it with git tag -d v1\.1\.0\)/);
    sh(work, 'git', 'tag', '-f', '-a', 'v1.1.0', '-m', 'v1.1.0', sha);
    assert.match(flow(work, 'tag-release', '--sha', sha, '--no-gh', '--dry-run').out, /exists locally; a real run checks the remote/);
  });

  it('without a remote keeps tagging locally', (t) => {
    const { work } = makeRepo(t, { git: RT });
    const sha = mergedRelease(work);
    sh(work, 'git', 'remote', 'remove', 'origin');
    const r = flow(work, 'tag-release', '--sha', sha, '--no-gh');
    assert.equal(r.code, 0, r.err);
    assert.match(r.out, /tagged v1\.1\.0/);
    assert.match(sh(work, 'git', 'tag', '--list', 'v1.1.0'), /v1\.1\.0/);
  });
});

describe('status names the tagger', () => {
  it('says CI: none without the workflow, and names it with the workflow', (t) => {
    const { work } = makeRepo(t, { git: { flow: 'trunk' } });
    let r = flow(work, 'status');
    assert.match(r.out, /^CI: none; tag release and hotfix merges with tag-release$/m);
    assert.equal(flow(work, 'status', '--json').json.ci, false);
    assert.equal(flow(work, 'setup-ci').code, 0);
    r = flow(work, 'status');
    assert.match(r.out, /^CI: adf-git-guards workflow \(tags and releases run there\)$/m);
    assert.equal(flow(work, 'status', '--json').json.ci, true);
  });

  it('leaves the line out when the flow is off', (t) => {
    const { work } = makeRepo(t, { git: { flow: 'off' } });
    assert.doesNotMatch(flow(work, 'status').out, /^CI:/m);
  });
});
