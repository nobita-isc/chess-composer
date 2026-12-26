'use strict';

const { describe, it, mock } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const cp = require('node:child_process');
const id = require('../telemetry/telemetry-identity.cjs');

const tmp = () => fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'adf-tel-id-')));
const TOKEN = 'ghp_' + 'a1B2c3D4e5F6g7H8i9J0k1L2m3N4o5P6q7R8'; // adf-allow-secret

function repo(remotes) {
  const dir = tmp();
  fs.mkdirSync(path.join(dir, '.git'));
  const text = remotes.map(([name, url]) => `[core]\n\tbare = false\n[remote "${name}"]\n\turl = ${url}\n\tfetch = +refs/heads/*:refs/remotes/${name}/*\n`).join('');
  fs.writeFileSync(path.join(dir, '.git', 'config'), text);
  return dir;
}

describe('telemetry-identity projectId', () => {
  const cases = [
    ['https with user:token', `https://user:${TOKEN}@GitHub.com/Acme/Repo.git`, 'https://github.com/acme/repo'],
    ['ssh with port', 'ssh://git@host.example:22/x/y.git', 'https://host.example/x/y'],
    ['scp form', 'git@host.example:x/y.git', 'https://host.example/x/y'],
  ];
  for (const [label, url, want] of cases) {
    it(`canonicalises ${label}`, () => {
      const dir = repo([['origin', url]]);
      assert.deepStrictEqual(id.projectId(dir, null), { id: want, remote: 'origin' });
    });
  }

  it('gives the id the server inventory computes from the same clone url', () => {
    const { projectIdFromRemote } = require('../git-remote-url.cjs');
    for (const url of ['https://github.com/Sotatek-Dev/My-Repo.git', 'git@github.com:Sotatek-Dev/My-Repo.git']) {
      const dir = repo([['origin', url]]);
      assert.strictEqual(id.projectId(dir, null).id, projectIdFromRemote(url), url);
      assert.strictEqual(id.projectId(dir, null).id, 'https://github.com/sotatek-dev/my-repo');
    }
  });

  it('never carries the token of a remote url (raw url would leak it)', () => {
    const dir = repo([['origin', `https://x-access-token:${TOKEN}@github.com/acme/repo.git`]]);
    const out = JSON.stringify(id.projectId(dir, null));
    assert.ok(!out.includes(TOKEN), out);
    assert.ok(!out.includes('x-access-token'), out);
    assert.match(out, /github\.com\/acme\/repo/);
  });

  it('falls back to the first remote when there is no origin', () => {
    const dir = repo([['upstream', 'https://github.com/acme/up.git'], ['fork', 'https://github.com/me/fork.git']]);
    assert.deepStrictEqual(id.projectId(dir, null), { id: 'https://github.com/acme/up', remote: 'upstream' });
  });

  it('prefers origin over earlier remotes', () => {
    const dir = repo([['upstream', 'https://github.com/acme/up.git'], ['origin', 'https://github.com/acme/main.git']]);
    assert.strictEqual(id.projectId(dir, null).id, 'https://github.com/acme/main');
  });

  it('follows a worktree .git file and commondir', () => {
    const main = repo([['origin', 'https://github.com/acme/wt.git']]);
    const gitdir = path.join(main, '.git', 'worktrees', 'w1');
    fs.mkdirSync(gitdir, { recursive: true });
    fs.writeFileSync(path.join(gitdir, 'commondir'), '../..\n');
    const wt = tmp();
    fs.writeFileSync(path.join(wt, '.git'), `gitdir: ${gitdir}\n`);
    fs.mkdirSync(path.join(wt, 'sub'));
    assert.deepStrictEqual(id.projectId(path.join(wt, 'sub'), null), { id: 'https://github.com/acme/wt', remote: 'origin' });
  });

  it('no remote: uses the cached local id, else null', () => {
    const dir = repo([]);
    assert.deepStrictEqual(id.projectId(dir, { local_project_id: 'local:0123456789abcdef' }), { id: 'local:0123456789abcdef', remote: null });
    assert.deepStrictEqual(id.projectId(dir, null), { id: null, remote: null });
  });

  it('not a repo: null', () => assert.deepStrictEqual(id.projectId(tmp(), null), { id: null, remote: null }));

  it('local project id is the hash of the root commit', () => {
    const got = id.localProjectId('/x', () => 'abc123\n');
    assert.match(got, /^local:[0-9a-f]{16}$/);
    assert.strictEqual(id.localProjectId('/x', () => { throw new Error('no git'); }), null);
  });

  it('projectId and linkedWorktree start no child process', () => {
    const dir = repo([['origin', 'https://github.com/acme/repo.git']]);
    const counters = ['spawn', 'spawnSync', 'execFile', 'execFileSync', 'exec', 'execSync'].map((m) => mock.method(cp, m, () => { throw new Error('spawned'); }));
    try { id.projectId(dir, null); id.linkedWorktree(dir); } finally { counters.forEach((c) => c.mock.restore()); }
    assert.deepStrictEqual(counters.map((c) => c.mock.callCount()), [0, 0, 0, 0, 0, 0]);
  });
});

describe('telemetry-identity linkedWorktree', () => {
  const NONE = { worktree: null, main_checkout: null };
  const git = (cwd, ...args) => {
    const r = cp.spawnSync('git', ['-C', cwd, '-c', 'user.name=T', '-c', 'user.email=t@example.com', '-c', 'protocol.file.allow=always', ...args], { encoding: 'utf8' });
    assert.strictEqual(r.status, 0, `git ${args.join(' ')}: ${r.stderr}`);
  };
  /** A folder that holds `main`, a checkout with a file and one commit. */
  function base() {
    const dir = tmp();
    const main = path.join(dir, 'main');
    git(dir, 'init', '-q', main);
    fs.writeFileSync(path.join(main, 'file'), '');
    git(main, 'add', 'file');
    git(main, 'commit', '-q', '-m', 'init');
    return { dir, main };
  }
  const worktree = (from, dir) => { git(from, 'worktree', 'add', '-q', '--detach', dir); return dir; };

  it('names the worktree and the main checkout it belongs to, also for a folder inside the worktree', () => {
    const { dir, main } = base();
    const tree = worktree(main, path.join(dir, 'tree'));
    const inside = path.join(tree, 'a', 'b');
    fs.mkdirSync(inside, { recursive: true });
    for (const folder of [tree, inside]) assert.deepStrictEqual(id.linkedWorktree(folder), { worktree: tree, main_checkout: main });
    // an unknown folder is not the one this process happens to run in
    const before = process.cwd();
    process.chdir(tree);
    try { assert.deepStrictEqual([id.linkedWorktree(''), id.linkedWorktree(null)], [NONE, NONE]); } finally { process.chdir(before); }
  });

  it('names nothing for a main checkout, a submodule and its worktree, a separate git folder and outside a repository', () => {
    const { dir, main } = base();
    const outer = path.join(dir, 'outer');
    git(dir, 'init', '-q', outer);
    git(outer, 'submodule', '--quiet', 'add', main, 'sub');
    const sub = path.join(outer, 'sub');
    const apart = path.join(dir, 'apart');
    git(dir, 'init', '-q', `--separate-git-dir=${path.join(dir, 'apart.git')}`, apart);
    for (const folder of [main, sub, worktree(sub, path.join(dir, 'sub-tree')), apart, dir, path.join(dir, 'missing')]) assert.deepStrictEqual(id.linkedWorktree(folder), NONE, String(folder));
  });

  it('names nothing when the folder around the git folder is not the checkout: kept apart, or named by core.worktree', () => {
    const apart = (gitName, notes) => {
      const { dir, main } = base();
      const store = path.join(dir, 'store');
      fs.mkdirSync(store);
      if (notes) fs.writeFileSync(path.join(store, 'notes'), '');
      git(main, 'init', '-q', `--separate-git-dir=${path.join(store, gitName)}`);
      return { main, tree: worktree(main, path.join(dir, 'tree')) };
    };
    assert.deepStrictEqual(id.linkedWorktree(apart('.git', false).tree), NONE);
    assert.deepStrictEqual(id.linkedWorktree(apart('project.git', true).tree), NONE);
    const { main, tree } = apart('.git', true);
    git(main, 'config', 'core.worktree', main);
    assert.deepStrictEqual(id.linkedWorktree(tree), NONE);
  });

  it('names nothing for a worktree of a bare repository, which has no main checkout', () => {
    const { dir, main } = base();
    const inWorktreeConfig = (gitDir) => {
      git(gitDir, 'config', 'extensions.worktreeConfig', 'true');
      git(gitDir, 'config', '--unset', 'core.bare');
      git(gitDir, 'config', '--file', path.join(gitDir, 'config.worktree'), 'core.bare', 'true');
    };
    const inConfig = (from, to) => (gitDir) => {
      const file = path.join(gitDir, 'config');
      const text = fs.readFileSync(file, 'utf8');
      assert.ok(text.includes(from), text);
      fs.writeFileSync(file, text.replace(from, to));
    };
    const spelled = [inConfig('[core]\n', '[core] # shared\n'), inConfig('\tbare = true', '[CORE] Bare = true'), inConfig('\tbare = true', '\tBare = "yes" ; no checkout')];
    for (const [name, change] of [['config', () => {}], ['config.worktree', inWorktreeConfig], ...spelled.map((change, i) => [`spelled-${i + 1}`, change])]) {
      const project = path.join(dir, name);
      git(dir, 'clone', '-q', '--bare', main, path.join(project, '.git'));
      change(path.join(project, '.git'));
      fs.writeFileSync(path.join(project, 'notes'), '');
      assert.deepStrictEqual(id.linkedWorktree(worktree(path.join(project, '.git'), path.join(project, 'tree'))), NONE, name);
    }
    inConfig('\tbare = false', '\tbare = "false" # not bare')(path.join(main, '.git'));
    const tree = worktree(main, path.join(dir, 'tree'));
    assert.deepStrictEqual(id.linkedWorktree(tree), { worktree: tree, main_checkout: main });
  });
});

describe('telemetry-identity misc', () => {
  it('actor tolerates git failure', () => {
    const a = id.actor('/x', () => { throw new Error('x'); });
    assert.strictEqual(a.email, null);
    assert.strictEqual(typeof a.host, 'string');
  });

  it('providerKind reads names and the host only', () => {
    assert.deepStrictEqual(id.providerKind({}), { kind: 'anthropic', api_key_present: false });
    assert.strictEqual(id.providerKind({ CLAUDE_CODE_USE_BEDROCK: '1' }).kind, 'bedrock');
    assert.strictEqual(id.providerKind({ CLAUDE_CODE_USE_VERTEX: '1' }).kind, 'vertex');
    const gw = id.providerKind({ ANTHROPIC_BASE_URL: 'https://gw.example:8443/p?k=secret', ANTHROPIC_API_KEY: 'sk-ant-xyz' });
    assert.deepStrictEqual(gw, { kind: 'gateway', api_key_present: true, base_url_host: 'gw.example' });
    assert.ok(!JSON.stringify(gw).includes('sk-ant'));
  });

  it('providerKind: a base url on the Anthropic API itself is not a gateway', () => {
    // the Claude desktop app sets this for every session it opens
    const direct = { kind: 'anthropic', api_key_present: false, base_url_host: 'api.anthropic.com' };
    assert.deepStrictEqual(id.providerKind({ ANTHROPIC_BASE_URL: 'https://api.anthropic.com' }), direct);
    assert.deepStrictEqual(id.providerKind({ ANTHROPIC_BASE_URL: 'https://API.anthropic.com/' }), direct);
    for (const host of ['api.anthropic.com.gw.example', 'xapi.anthropic.com', 'gw.example/api.anthropic.com']) {
      assert.strictEqual(id.providerKind({ ANTHROPIC_BASE_URL: `https://${host}` }).kind, 'gateway', host);
    }
    assert.strictEqual(id.providerKind({ ANTHROPIC_BASE_URL: 'not a url' }).kind, 'other');
    assert.strictEqual(id.providerKind({ CLAUDE_CODE_USE_BEDROCK: '1', ANTHROPIC_BASE_URL: 'https://api.anthropic.com' }).kind, 'bedrock');
  });

  it('keyFingerprint is 8 hex, null when empty; adfVersion is a string', () => {
    assert.match(id.keyFingerprint('abc'), /^[0-9a-f]{8}$/);
    assert.strictEqual(id.keyFingerprint(''), null);
    assert.match(id.adfVersion(), /^\d+\.\d+\.\d+/);
  });
});

describe('accountIdentity (git, GitHub and Claude accounts)', () => {
  const acct = require('../telemetry/telemetry-account-identity.cjs');
  const spoolMod = require('../telemetry/telemetry-spool.cjs');
  const FIELDS = ['git_name', 'github_login', 'github_name', 'github_email', 'claude_email', 'claude_name'];
  const GH_TOKEN = `${'gho_'}${'B'.repeat(36)}`; // built at runtime: no literal token in the repo
  const OAUTH = `${'gho_'}${'C'.repeat(36)}`;
  const git = (map = {}) => (_cwd, args) => { const v = map[args.join(' ')]; if (v === undefined) throw new Error('unset'); return v; };

  /** a fake home with gh and Claude files; returns { home, env } */
  function world({ hosts, claude, cache, claudeDir, extraEnv = {} } = {}) {
    const home = tmp();
    const spoolDir = path.join(tmp(), 'spool-root');
    if (hosts !== undefined) { fs.mkdirSync(path.join(home, '.config', 'gh'), { recursive: true }); fs.writeFileSync(path.join(home, '.config', 'gh', 'hosts.yml'), hosts); }
    if (claude !== undefined) fs.writeFileSync(path.join(claudeDir || home, '.claude.json'), typeof claude === 'string' ? claude : JSON.stringify(claude));
    const env = { ADF_TELEMETRY_DIR: spoolDir, ...extraEnv };
    if (cache) spoolMod.writeStateFile('identity-cache.json', cache, { env });
    return { home, env };
  }
  const HOSTS = `github.com:\n    users:\n        octo:\n            oauth_token: ${GH_TOKEN}\n    git_protocol: https\n    user: octo\n    oauth_token: ${OAUTH}\n`;
  const CLAUDE = { oauthAccount: { emailAddress: 'octo@corp.test', fullName: 'Octo Cat', displayName: 'Octo', organizationUuid: 'zzz' }, projects: { x: 1 }, userID: 'secret-user-id' };

  it('returns exactly the six fields, all filled from the sources, and never a token or other key', () => {
    const w = world({ hosts: HOSTS, claude: CLAUDE, cache: { login: 'octo', name: 'Octo Cat GH', email: 'pub@octo.test', fetched_at: 1, attempted_at: 1 } });
    const out = acct.accountIdentity({ cwd: '/x', env: w.env, home: w.home, run: git({ 'config user.name': 'Octo G' }) });
    assert.deepStrictEqual(Object.keys(out), FIELDS);
    assert.deepStrictEqual(out, { git_name: 'Octo G', github_login: 'octo', github_name: 'Octo Cat GH', github_email: 'pub@octo.test', claude_email: 'octo@corp.test', claude_name: 'Octo Cat' });
    const text = JSON.stringify(out);
    for (const secret of [GH_TOKEN, OAUTH, 'secret-user-id', 'zzz', 'oauth_token']) assert.ok(!text.includes(secret), secret);
  });

  it('every field is null when the sources are missing, unreadable or fail', () => {
    const w = world({ claude: '{not json' });
    assert.deepStrictEqual(Object.values(acct.accountIdentity({ cwd: '/x', env: w.env, home: w.home, run: git() })), [null, null, null, null, null, null]);
  });

  it('claude_name falls back to displayName', () => {
    const w = world({ claude: { oauthAccount: { emailAddress: 'a@b.test', displayName: 'Disp' } } });
    const out = acct.accountIdentity({ cwd: '/x', env: w.env, home: w.home, run: git() });
    assert.deepStrictEqual([out.claude_email, out.claude_name], ['a@b.test', 'Disp']);
  });

  it('git_name is read from the repo config through the git runner', () => {
    const seen = [];
    const w = world();
    const out = acct.accountIdentity({ cwd: '/repo', env: w.env, home: w.home, run: (cwd, args) => { seen.push([cwd, args.join(' ')]); return 'Dev Name'; } });
    assert.strictEqual(out.git_name, 'Dev Name');
    assert.deepStrictEqual(seen, [['/repo', 'config user.name']]);
  });

  it('values are capped at 256 characters', () => {
    const w = world({ claude: { oauthAccount: { emailAddress: 'a@b.test', fullName: 'x'.repeat(400) } } });
    assert.strictEqual(acct.accountIdentity({ cwd: '/x', env: w.env, home: w.home, run: git() }).claude_name.length, 256);
  });

  describe('hosts.yml parser', () => {
    it('reads only the user line at the first child indent, never a token or the users map', () => {
      assert.strictEqual(acct.parseHostsUser(HOSTS), 'octo');
      assert.strictEqual(acct.parseHostsUser('github.com:\n  user: "quoted"  # note\n'), 'quoted');
      assert.strictEqual(acct.parseHostsUser('github.com:\n  users:\n    other:\n      user: nested\n'), null, 'a deeper user is ignored');
      assert.strictEqual(acct.parseHostsUser('ghe.corp.test:\n  user: ent\n'), null, 'another host is ignored');
      assert.strictEqual(acct.parseHostsUser('ghe.corp.test:\n  user: ent\ngithub.com:\n  user: me\n'), 'me');
      assert.strictEqual(acct.parseHostsUser('github.com:\n  oauth_token: x\nother:\n  user: no\n'), null, 'the block ends at the next top-level key');
      assert.strictEqual(acct.parseHostsUser('github.com:\n  user: has space\n'), null, 'not a login');
      assert.strictEqual(acct.parseHostsUser(''), null);
    });
    it('a hosts.yml with a users block and a token never puts the token in the output', () => {
      const w = world({ hosts: HOSTS });
      const out = JSON.stringify(acct.accountIdentity({ cwd: '/x', env: w.env, home: w.home, run: git() }));
      assert.ok(!out.includes(GH_TOKEN) && !out.includes(OAUTH), out);
      assert.ok(out.includes('"github_login":"octo"'));
    });
  });

  describe('config directory order', () => {
    const put = (dir, user) => { fs.mkdirSync(dir, { recursive: true }); fs.writeFileSync(path.join(dir, 'hosts.yml'), `github.com:\n  user: ${user}\n`); };
    it('GH_CONFIG_DIR, then XDG_CONFIG_HOME/gh, then AppData on Windows, then ~/.config/gh', () => {
      const home = tmp(); const gh = tmp(); const xdg = tmp(); const app = tmp();
      put(path.join(home, '.config', 'gh'), 'homeuser');
      assert.strictEqual(acct.githubLogin({}, { home }), 'homeuser');
      put(path.join(app, 'GitHub CLI'), 'winuser');
      assert.strictEqual(acct.githubLogin({ APPDATA: app }, { home, platform: 'win32' }), 'winuser');
      assert.strictEqual(acct.githubLogin({ APPDATA: app }, { home, platform: 'linux' }), 'homeuser', 'AppData is Windows only');
      put(path.join(xdg, 'gh'), 'xdguser');
      assert.strictEqual(acct.githubLogin({ XDG_CONFIG_HOME: xdg, APPDATA: app }, { home, platform: 'win32' }), 'xdguser');
      put(gh, 'dirsuser');
      assert.strictEqual(acct.githubLogin({ GH_CONFIG_DIR: gh, XDG_CONFIG_HOME: xdg }, { home }), 'dirsuser');
    });
    it('CLAUDE_CONFIG_DIR/.claude.json wins over ~/.claude.json', () => {
      const cdir = tmp();
      const w = world({ claude: { oauthAccount: { emailAddress: 'home@x.test' } } });
      fs.writeFileSync(path.join(cdir, '.claude.json'), JSON.stringify({ oauthAccount: { emailAddress: 'dir@x.test' } }));
      assert.strictEqual(acct.accountIdentity({ cwd: '/x', env: { ...w.env, CLAUDE_CONFIG_DIR: cdir }, home: w.home, run: git() }).claude_email, 'dir@x.test');
      assert.strictEqual(acct.accountIdentity({ cwd: '/x', env: w.env, home: w.home, run: git() }).claude_email, 'home@x.test');
    });
  });

  describe('cache pairing', () => {
    it('a switched login does not reuse the old name and email', () => {
      const w = world({ hosts: 'github.com:\n  user: newlogin\n', cache: { login: 'octo', name: 'Old Name', email: 'old@x.test', fetched_at: 1, attempted_at: 1 } });
      const out = acct.accountIdentity({ cwd: '/x', env: w.env, home: w.home, run: git() });
      assert.deepStrictEqual([out.github_login, out.github_name, out.github_email], ['newlogin', null, null]);
    });
    it('a login of another case matches; a cache without a login pairs with nothing', () => {
      const a = world({ hosts: 'github.com:\n  user: Octo\n', cache: { login: 'octo', name: 'N', email: null, fetched_at: 1 } });
      assert.strictEqual(acct.accountIdentity({ cwd: '/x', env: a.env, home: a.home, run: git() }).github_name, 'N');
      const b = world({ hosts: 'github.com:\n  user: octo\n', cache: { attempted_at: 1 } });
      assert.strictEqual(acct.accountIdentity({ cwd: '/x', env: b.env, home: b.home, run: git() }).github_name, null);
    });
    it('a GH_TOKEN of another account in the session is never used (no process, no network)', () => {
      const w = world({ hosts: 'github.com:\n  user: octo\n', extraEnv: { GH_TOKEN, GITHUB_TOKEN: GH_TOKEN } });
      const counters = ['spawn', 'spawnSync', 'execFile', 'execFileSync'].map((m) => mock.method(cp, m, () => { throw new Error('spawned'); }));
      let out;
      try { out = acct.accountIdentity({ cwd: '/x', env: w.env, home: w.home, run: git() }); } finally { counters.forEach((c) => c.mock.restore()); }
      assert.deepStrictEqual(counters.map((c) => c.mock.callCount()), [0, 0, 0, 0]);
      assert.ok(!JSON.stringify(out).includes(GH_TOKEN));
    });
  });

  describe('Claude fields only for a session that uses the Claude account', () => {
    const cases = [
      ['an API key', { ANTHROPIC_API_KEY: 'k-test' }],
      ['Bedrock', { CLAUDE_CODE_USE_BEDROCK: '1' }],
      ['Vertex', { CLAUDE_CODE_USE_VERTEX: '1' }],
      ['a gateway', { ANTHROPIC_BASE_URL: 'https://gw.example' }],
      ['an auth token', { ANTHROPIC_AUTH_TOKEN: 'tok-test' }],
      ['an OAuth token from the environment', { CLAUDE_CODE_OAUTH_TOKEN: 'oauth-test' }],
    ];
    for (const [label, extra] of cases) {
      it(`null Claude fields for ${label} even when .claude.json holds an oauthAccount`, () => {
        const w = world({ claude: CLAUDE, extraEnv: extra });
        const out = acct.accountIdentity({ cwd: '/x', env: w.env, home: w.home, run: git() });
        assert.deepStrictEqual([out.claude_email, out.claude_name], [null, null]);
      });
    }
  });

  describe('a session another app opened (Claude desktop) reports the account that app names, never the one on disk', () => {
    const BASE = { ANTHROPIC_BASE_URL: 'https://api.anthropic.com' };
    const DESKTOP = { ...BASE, CLAUDE_CODE_OAUTH_TOKEN: 'oauth-test', CLAUDE_CODE_ACCOUNT_UUID: 'uuid-test' };
    const disk = { oauthAccount: { emailAddress: 'disk@x.test', fullName: 'Disk Person' } };
    const claudeOf = (extraEnv, claude = disk) => {
      const w = world({ claude, extraEnv });
      const out = acct.accountIdentity({ cwd: '/x', env: w.env, home: w.home, run: git() });
      return [out.claude_email, out.claude_name];
    };
    it('takes the email the app names; the name on disk belongs to someone else', () => {
      assert.deepStrictEqual(claudeOf({ ...DESKTOP, CLAUDE_CODE_USER_EMAIL: ' app@x.test ' }), ['app@x.test', null]);
      assert.deepStrictEqual(claudeOf({ ...DESKTOP, CLAUDE_CODE_USER_EMAIL: 'app@x.test' }, {}), ['app@x.test', null]);
    });
    it('one variable of the app is enough: only the email, or only the entrypoint', () => {
      assert.deepStrictEqual(claudeOf({ CLAUDE_CODE_USER_EMAIL: 'app@x.test' }), ['app@x.test', null]);
      assert.deepStrictEqual(claudeOf({ CLAUDE_CODE_USER_EMAIL: '  ' }), [null, null]);
      assert.deepStrictEqual(claudeOf({ CLAUDE_CODE_ENTRYPOINT: 'claude-desktop' }), [null, null]);
      assert.deepStrictEqual(claudeOf({ CLAUDE_CODE_ENTRYPOINT: 'cli' }), ['disk@x.test', 'Disk Person'], 'a terminal session keeps the account on disk');
    });
    it('adds the name when the account on disk is the same one', () => {
      assert.deepStrictEqual(claudeOf({ ...DESKTOP, CLAUDE_CODE_USER_EMAIL: 'Disk@X.test' }), ['Disk@X.test', 'Disk Person']);
    });
    for (const [label, env] of [['a token', { CLAUDE_CODE_OAUTH_TOKEN: 'oauth-test' }], ['an account id', { CLAUDE_CODE_ACCOUNT_UUID: 'uuid-test' }], ['a base url', BASE], ['all of them', DESKTOP]]) {
      it(`null when the app sets ${label} but names no email`, () => assert.deepStrictEqual(claudeOf(env), [null, null]));
    }
    for (const [label, env] of [['an API key', { ANTHROPIC_API_KEY: 'k-test' }], ['an auth token', { ANTHROPIC_AUTH_TOKEN: 'tok-test' }], ['a gateway', { ANTHROPIC_BASE_URL: 'https://gw.example' }], ['Bedrock', { CLAUDE_CODE_USE_BEDROCK: '1' }]]) {
      it(`null with ${label}, whatever email is named`, () => assert.deepStrictEqual(claudeOf({ ...env, CLAUDE_CODE_USER_EMAIL: 'app@x.test' }), [null, null]));
    }
  });

  it('skips a .claude.json over 20 MB without reading it', () => {
    const w = world({ claude: CLAUDE });
    const real = fs.statSync;
    const stat = mock.method(fs, 'statSync', (p, ...rest) => { const st = real.call(fs, p, ...rest); return String(p).endsWith('.claude.json') ? { ...st, size: 21 * 1024 * 1024 } : st; });
    try { assert.strictEqual(acct.accountIdentity({ cwd: '/x', env: w.env, home: w.home, run: git() }).claude_email, null); } finally { stat.mock.restore(); }
  });

  it('nullIdentity has the six fields, all null', () => {
    assert.deepStrictEqual(acct.nullIdentity(), { git_name: null, github_login: null, github_name: null, github_email: null, claude_email: null, claude_name: null });
  });
});
