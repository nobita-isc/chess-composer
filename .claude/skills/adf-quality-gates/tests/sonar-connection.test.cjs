'use strict';

// The setup wizard reaches the SonarQube server through setup/sonar-connection.sh, so the token never
// passes through the conversation or a command line: the script reads it the way the gate scripts do
// (environment, else the project's .env through the skill's loader), reports only "set" or "not set",
// and hands curl the Authorization header in a private file that is gone when the script ends.

const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const SCRIPT = path.resolve(__dirname, '..', 'setup', 'sonar-connection.sh');
const TOKEN = 'sekret-token-value';
const skip = (process.platform === 'win32' || spawnSync('bash', ['--version'], { stdio: 'ignore' }).status !== 0)
  && 'bash not available';

/** A temp project, its own TMPDIR, and a PATH whose `curl` records its arguments and the mode and text of the header file it was given. */
function project(t, { httpCode = '200' } = {}) {
  const dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'qg-sonar-connection-')));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const bin = path.join(dir, 'bin');
  const work = path.join(dir, 'proj');
  const log = path.join(dir, 'curl.log');
  const tmp = path.join(dir, 'tmp');
  for (const d of [bin, work, tmp]) fs.mkdirSync(d);
  fs.writeFileSync(path.join(bin, 'curl'), [
    '#!/bin/sh',
    `echo "ARGS $*" >> "${log}"`,
    'out=""; prev=""',
    'for a in "$@"; do',
    '  [ "$prev" = "-o" ] && out="$a"',
    `  case "$a" in @*) echo "HEADERFILE $(ls -ld "\${a#@}" | cut -c1-10) $(cat "\${a#@}")" >> "${log}";; esac`,
    '  prev="$a"',
    'done',
    '[ -n "$out" ] && printf \'{"profiles":[{"name":"Sonar way"}]}\' > "$out"',
    `printf '${httpCode}'`,
    '',
  ].join('\n'), { mode: 0o755 });
  const env = { PATH: `${bin}:/usr/bin:/bin`, HOME: dir, TERM: 'dumb', TMPDIR: tmp };
  const run = (args, extraEnv = {}) => spawnSync('bash', [SCRIPT, ...args], {
    cwd: work, env: { ...env, ...extraEnv }, encoding: 'utf8', timeout: 30000,
  });
  const curlLog = () => (fs.existsSync(log) ? fs.readFileSync(log, 'utf8') : '');
  const tmpFiles = () => fs.readdirSync(tmp);
  return { work, run, curlLog, tmpFiles };
}

const SERVER = { SONAR_HOST_URL: 'http://localhost:9000', SONAR_TOKEN: TOKEN };

test('check reports both variables as set and never prints the token', { skip }, (t) => {
  const p = project(t);
  const out = p.run(['check'], SERVER);
  assert.equal(out.status, 0, out.stdout + out.stderr);
  assert.match(out.stdout, /SONAR_HOST_URL is set/);
  assert.match(out.stdout, /SONAR_TOKEN is set/);
  assert.ok(!(out.stdout + out.stderr).includes(TOKEN));
  assert.equal(p.curlLog(), '', 'check must not call the server');
});

test('check exits 4 and names the variable when the token is not set', { skip }, (t) => {
  const p = project(t);
  const out = p.run(['check'], { SONAR_HOST_URL: SERVER.SONAR_HOST_URL });
  assert.equal(out.status, 4, out.stdout + out.stderr);
  assert.match(out.stdout, /SONAR_TOKEN is not set/);
  assert.equal(p.run(['profiles', 'js'], { SONAR_HOST_URL: SERVER.SONAR_HOST_URL }).status, 4);
  assert.equal(p.curlLog(), '', 'no request without a token');
});

test('check finds a token the user put in the project .env, and the host URL in config.yaml', { skip }, (t) => {
  const p = project(t);
  fs.writeFileSync(path.join(p.work, '.env'), `SONAR_TOKEN=${TOKEN}\n`);
  fs.mkdirSync(path.join(p.work, '.quality-gates'));
  fs.writeFileSync(path.join(p.work, '.quality-gates', 'config.yaml'), 'sonar:\n  host_url: http://sonar.internal:9000\n  token: ""\n');
  const out = p.run(['check']);
  assert.equal(out.status, 0, out.stdout + out.stderr);
  assert.ok(!(out.stdout + out.stderr).includes(TOKEN));
});

test('profiles sends the token in an owner-only header file, not in curl\'s arguments, and leaves no temp file', { skip }, (t) => {
  const p = project(t);
  const out = p.run(['profiles', 'js'], SERVER);
  assert.equal(out.status, 0, out.stdout + out.stderr);
  assert.match(out.stdout, /"Sonar way"/);
  const lines = p.curlLog().split('\n');
  const args = lines.find((l) => l.startsWith('ARGS'));
  assert.ok(args, 'curl was not invoked');
  assert.ok(!args.includes(TOKEN), `token on the curl command line: ${args}`);
  assert.match(args, /http:\/\/localhost:9000\/api\/qualityprofiles\/search/);
  assert.match(args, /language=js/);
  assert.match(args, /^ARGS -q /, 'curl must skip ~/.curlrc: a verbose setting there prints the request headers');
  assert.match(args, /--connect-timeout \d+/);
  assert.match(args, /--max-time \d+/);
  const header = lines.find((l) => l.startsWith('HEADERFILE'));
  assert.ok(header && header.includes(`Authorization: Bearer ${TOKEN}`), 'header file did not carry the token');
  assert.equal(header.split(' ')[1], '-rw-------', 'header file must be readable by its owner only');
  assert.deepEqual(p.tmpFiles(), [], 'temp files were not removed');
  assert.ok(!(out.stdout + out.stderr).includes(TOKEN));
});

test('assign-profile posts the profile for the key in sonar-project.properties', { skip }, (t) => {
  const p = project(t);
  fs.writeFileSync(path.join(p.work, 'sonar-project.properties'), 'sonar.projectKey=acme_shop\nsonar.sources=.\n');
  const out = p.run(['assign-profile', 'js', 'Sonar way'], SERVER);
  assert.equal(out.status, 0, out.stdout + out.stderr);
  const args = p.curlLog().split('\n').find((l) => l.startsWith('ARGS'));
  assert.match(args, /\/api\/qualityprofiles\/add_project/);
  assert.match(args, /qualityProfile=Sonar way/);
  assert.match(args, /project=acme_shop/);
  assert.ok(!args.includes(TOKEN));
});

test('assign-profile also finds the key in .quality-gates/sonar-project.properties, as the sonar gate does', { skip }, (t) => {
  const p = project(t);
  fs.mkdirSync(path.join(p.work, '.quality-gates'));
  fs.writeFileSync(path.join(p.work, '.quality-gates', 'sonar-project.properties'), 'sonar.projectKey=acme_api\n');
  const out = p.run(['assign-profile', 'js', 'Sonar way'], SERVER);
  assert.equal(out.status, 0, out.stdout + out.stderr);
  assert.match(p.curlLog(), /project=acme_api/);
});

test('assign-profile exits 1 with the HTTP status when the server refuses', { skip }, (t) => {
  const p = project(t, { httpCode: '403' });
  const out = p.run(['assign-profile', 'js', 'Sonar way'], { ...SERVER, SONAR_PROJECT_KEY: 'acme_shop' });
  assert.equal(out.status, 1, out.stdout + out.stderr);
  assert.match(out.stdout, /HTTP 403/);
  assert.ok(!(out.stdout + out.stderr).includes(TOKEN), 'token in the error output');
  assert.deepEqual(p.tmpFiles(), [], 'temp files were not removed');
});

test('a temp file that cannot be created stops the script before any request', { skip }, (t) => {
  const p = project(t);
  const out = p.run(['profiles', 'js'], { ...SERVER, TMPDIR: path.join(p.work, 'missing') });
  assert.equal(out.status, 1, out.stdout + out.stderr);
  assert.match(out.stdout, /cannot create a temp file/);
  assert.equal(p.curlLog(), '', 'curl was called without a header file');
});

test('assign-profile exits 1 before any request when no project key is known', { skip }, (t) => {
  const p = project(t);
  const out = p.run(['assign-profile', 'js', 'Sonar way'], SERVER);
  assert.equal(out.status, 1, out.stdout + out.stderr);
  assert.match(out.stdout, /project key not found/);
  assert.equal(p.curlLog(), '');
});

test('a missing or unknown command is a usage error', { skip }, (t) => {
  const p = project(t);
  assert.equal(p.run([], SERVER).status, 2);
  assert.equal(p.run(['profiles'], SERVER).status, 2);
  assert.equal(p.run(['assign-profile', 'js'], SERVER).status, 2);
  assert.equal(p.run(['delete-project'], SERVER).status, 2);
});
