'use strict';

/**
 * The parser against real shells. A stub `git` first on PATH records the directory each `git commit` runs
 * in (it never runs real git); a deterministic grid of commands runs through `bash -c` and, when installed,
 * `zsh -c`; for each command the parser must either have reported an unknown directory (or an opaque commit),
 * or reported exactly the directories the stub recorded. Never "known and wrong", never "missed".
 *
 * Also checks the table of synthetic command shapes: each is labelled scanned, refused (reported as not
 * scanned) or not-scanned (holds no commit); a parser change that moves a shape to another label fails until
 * the table is edited on purpose.
 */

const test = require('node:test');
const assert = require('node:assert');
const { spawnSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const { parseCommands } = require('../lib/git-command-parser.cjs');
const { stagingScopes } = require('../commit-guard.cjs');
const SHAPES = require('./fixtures/commit-guard-command-shapes.json');

const MAX_COMMANDS = 700;
const ELSEWHERE = 'repository set elsewhere';
const STUB = `#!/bin/sh
elsewhere=
[ -n "\${GIT_DIR+x}" ] && elsewhere=1
[ -n "\${GIT_WORK_TREE+x}" ] && elsewhere=1
args="$*"
while [ $# -gt 0 ]; do
  case "$1" in
    -C) shift; cd "$1" 2>/dev/null || exit 128; shift ;;
    --git-dir|--work-tree) elsewhere=1; shift 2 ;;
    --git-dir=*|--work-tree=*) elsewhere=1; shift ;;
    -c|--attr-source) shift 2 ;;
    -*) shift ;;
    *) break ;;
  esac
done
if [ -n "$elsewhere" ]; then where='${ELSEWHERE}'; else where=$(pwd -P); fi
printf '%s\\t%s\\t%s\\n' "$where" "$1" "$args" >> "$ORACLE_LOG"
exit 0
`;

const base = fs.mkdtempSync(path.join(os.tmpdir(), 'commit-oracle-'));
const home = path.join(base, 'home');
const bin = path.join(base, 'bin');
const root = path.join(base, 'session');
const nested = path.join(root, 'services', 'api');
const log = path.join(base, 'oracle.log');
for (const dir of [home, bin, nested, path.join(root, 'plain')]) fs.mkdirSync(dir, { recursive: true });
fs.writeFileSync(path.join(bin, 'git'), STUB, { mode: 0o755 });
// timeout and stdbuf are not installed everywhere; these stand-ins skip their own options and run the command,
// so the wrapper forms are exercised on every machine rather than passing because the wrapper was not found
fs.writeFileSync(path.join(bin, 'timeout'), '#!/bin/sh\nwhile [ "${1#-}" != "$1" ]; do shift; done\nshift\nexec "$@"\n', { mode: 0o755 });
fs.writeFileSync(path.join(bin, 'stdbuf'), '#!/bin/sh\nwhile [ "${1#-}" != "$1" ]; do shift; done\nexec "$@"\n', { mode: 0o755 });
fs.writeFileSync(log, '');
const realHome = process.env.HOME;
process.env.HOME = home; // the parser reads os.homedir(); the shells below get the same value
test.after(() => {
  process.env.HOME = realHome;
  fs.rmSync(base, { recursive: true, force: true });
});

const real = (dir) => { try { return fs.realpathSync(dir); } catch { return path.resolve(dir); } };
const sq = (text) => `'${text.replace(/'/g, "'\\''")}'`;

// ---- the grid -------------------------------------------------------------------------------

// A directory change: text before the commit, the `cd` itself, and options for the commit's own git
const DIRS = [
  { name: 'none', pre: '', cd: '', opts: '' },
  { name: 'literal', pre: '', cd: 'cd services/api', opts: '' },
  { name: 'assigned variable', pre: 'D=services/api; ', cd: 'cd $D', opts: '' },
  { name: 'variable from the environment', pre: '', cd: 'cd "$NESTED"', opts: '' },
  { name: 'unassigned variable', pre: '', cd: 'cd $UNSET_DIR', opts: '' },
  { name: '$(pwd)', pre: '', cd: 'cd "$(pwd)/services/api"', opts: '' },
  { name: 'other substitution', pre: '', cd: 'cd "$(echo services/api)"', opts: '' },
  { name: 'cd -', pre: '', cd: 'cd -', opts: '' },
  { name: 'home', pre: '', cd: 'cd ~', opts: '' },
  { name: 'relative cd in a loop', pre: '', cd: 'for i in 1; do cd services/api; done', opts: '' },
  { name: 'absolute cd in a loop', pre: '', cd: `for i in 1; do cd ${nested}; done`, opts: '' },
  { name: 'cd in a conditional', pre: '', cd: 'if true; then cd services/api; fi', opts: '' },
  { name: 'cd in a subshell', pre: '', cd: '(cd services/api)', opts: '' },
  { name: 'cd after || that skips it', pre: '', cd: 'true || cd services/api', opts: '' },
  { name: 'cd after || that runs it', pre: '', cd: 'false || cd services/api', opts: '' },
  { name: 'git -C literal', pre: '', cd: '', opts: '-C services/api' },
  { name: 'git -C variable', pre: '', cd: '', opts: '-C "$NESTED"' },
  { name: 'git -C with a parent of a variable', pre: '', cd: '', opts: '-C "$UNSET_DIR/.."' },
];

// A wrapper or keyword around the commit
const WRAPPERS = [
  ['none', (g) => g],
  ['time', (g) => `time ${g}`],
  ['timeout', (g) => `timeout 30 ${g}`],
  ['nice', (g) => `nice -n 5 ${g}`],
  ['nohup', (g) => `nohup ${g}`],
  ['stdbuf', (g) => `stdbuf -oL ${g}`],
  ['command', (g) => `command ${g}`],
  ['exec', (g) => `exec ${g}`],
  ['bang', (g) => `! ${g}`],
  ['brace group', (g) => `{ ${g}; }`],
  ['subshell', (g) => `( ${g} )`],
  ['if', (g) => `if true; then ${g}; fi`],
  ['for', (g) => `for i in 1; do ${g}; done`],
  ['env', (g) => `env ${g}`],
  ['env -C', (g) => `env -C services/api ${g}`],
  ['sh -c', (g) => `sh -c ${sq(g)}`],
  ['bash -lc', (g) => `bash -lc ${sq(`PATH="$STUB_BIN:$PATH"; ${g}`)}`],
  ['xargs', (g) => `echo a | xargs -I{} ${g}`],
  ['find -exec sh -c', (g) => `find . -maxdepth 0 -exec sh -c ${sq(g)} sh \\;`],
  ['eval', (g) => `eval ${sq(g)}`],
  ['comment', (g) => `# don't skip the check\n${g}`],
  ['comment with a parenthesis', (g) => `# 1) commit\n${g}`],
];

// How the commit is written; `place` puts the (wrapped) commit where the form needs it
const FORMS = [
  { name: '-m', git: (o) => `git ${o} commit -m 'feat: x'`, place: (w) => w },
  { name: 'heredoc message', git: (o) => `git ${o} commit -m "$(cat <<'EOF'\nfeat: x\nEOF\n)"`, place: (w) => w },
  { name: '-F - with a heredoc before', git: (o) => `git ${o} commit -F -`, place: (w) => `cat <<'EOF' | ${w}\nfeat: x\nEOF` },
  { name: '-F - with a heredoc after', git: (o) => `git ${o} commit -F -`, place: (w) => `${w} <<'EOF'\nfeat: x\nEOF` },
];

const SEPARATORS = [['&&', ' && '], [';', '; '], ['newline', '\n'], ['|', ' | '], ['&', ' & ']];

/** One command from a choice in each dimension. */
function build(dir, wrapper, form, sep) {
  const commit = form.place(wrapper[1](form.git(dir.opts)));
  return dir.cd ? `${dir.pre}${dir.cd}${sep[1]}${commit}` : `${dir.pre}${commit}`;
}

/**
 * The grid, reduced by fixed rules to at most MAX_COMMANDS: every directory change x every wrapper with
 * `-m` and `&&`; every form x every separator with three directory changes and no wrapper; every wrapper x
 * every separator with a literal `cd`, `-m`; then a list of single commands.
 */
function grid() {
  const commands = new Set();
  const dir = (name) => DIRS.find((d) => d.name === name);
  const wrapper = (name) => WRAPPERS.find((w) => w[0] === name);
  const [form] = FORMS;
  for (const d of DIRS) for (const w of WRAPPERS) commands.add(build(d, w, form, SEPARATORS[0]));
  for (const f of FORMS) for (const s of SEPARATORS) for (const name of ['none', 'literal', 'unassigned variable']) commands.add(build(dir(name), wrapper('none'), f, s));
  for (const w of WRAPPERS) for (const s of SEPARATORS) commands.add(build(dir('literal'), w, form, s));
  for (const c of [
    `GIT_DIR=services/api/.git git commit -m 'feat: x'`,
    `export GIT_DIR=services/api/.git; git commit -m 'feat: x'`,
    `git --work-tree=services/api commit -m 'feat: x'`,
    `git --git-dir="$NESTED/.git" --work-tree="$NESTED" commit -m 'feat: x'`,
    `git status # it's clean\ngit commit -m 'feat: x'`,
    `cat > f <<'END MSG'\ncd services/api\nEND MSG\ngit commit -m 'feat: x'`,
    `cat > f <<'END-MSG'\ncd services/api\nEND-MSG\ngit commit -m 'feat: x'`,
    `cat > notes.txt <<'EOF' && git commit -m 'feat: x'\nbody\nEOF`,
    `cd services/api; (cd ..; git commit -m 'feat: x'); git commit -m 'feat: y'`,
    `cd services/api && cd - && git commit -m 'feat: x'`,
    `cd services/api | cat; git commit -m 'feat: x'`,
    `echo | cd services/api; git commit -m 'feat: x'`,
    `echo $(cd services/api && git commit -m 'feat: x')`,
    `x=$(cd services/api; git commit -m 'feat: x'); git commit -m 'feat: y'`,
    `cd services && cd api && git commit -m 'feat: x'`,
    `cd services/api && cd .. && git commit -m 'feat: x'`,
    `cd plain; cd ../services/api; git commit -m 'feat: x'`,
    `S=${root}; cd $S/services/api && git commit -m 'feat: x'`,
    `S=${root} && cd $S/plain && git commit -m 'feat: x'; git commit -m 'feat: y'`,
    `false && D=services/api; cd $D; git commit -m 'feat: x'`,
    `{ cd services/api; } | cat; git commit -m 'feat: x'`,
    `cat | { cd services/api; git commit -m 'feat: x'; }; git commit -m 'feat: y'`,
    `f() { cd services/api; }; git commit -m 'feat: x'`,
    `f() { cd services/api; }; f; git commit -m 'feat: x'`,
    `cd services/api 2>/dev/null && git commit -m 'feat: x'`,
    `cd services/api >/dev/null; git commit -m 'feat: x'`,
    `>/dev/null git commit -m 'feat: x'`,
    `D='services/ap*'; cd $D && git commit -m 'feat: x'`,
    `D='services/api'; cd "\${D}" && git commit -m 'feat: x'`,
    `export D=services/api; cd $D && git commit -m 'feat: x'`,
    `cd ./services/../services/api/ && git commit -m 'feat: x'`,
    `for i in 1 2; do git commit -m 'feat: x'; cd services/api; done`,
    `cd services/api; for i in 1 2; do git commit -m 'feat: x'; cd ..; done`,
    `GIT=git; $GIT commit -m 'feat: x'`,
    `command cd services/api && git commit -m 'feat: x'`,
    `builtin cd services/api && git commit -m 'feat: x'`,
    `HOME=services/api; cd; git commit -m 'feat: x'`,
    `PWD=services/api; cd $PWD; git commit -m 'feat: x'`,
    `CDPATH=services; cd api; git commit -m 'feat: x'`,
    `D=services/api; D=plain; cd $D && git commit -m 'feat: x'`,
    `D=services/api; for D in plain; do :; done; cd $D && git commit -m 'feat: x'`,
    `cat <<EOF\n$(cd services/api; git commit -m 'feat: x')\nEOF\ngit commit -m 'feat: y'`,
    `cat <<'EOF' | (cd services/api; git commit -F -)\nfeat: x\nEOF`,
    `echo "cd services/api; git commit -m 'feat: x'" | sh`,
    `bash <<'EOF'\ncd services/api\ngit commit -m 'feat: x'\nEOF`,
    `D=services/api; cd $D; D=plain; cd ../$D; git commit -m 'feat: x'`,
    `cd>/dev/null services/api; git commit -m 'feat: x'`,
    `cd>/dev/null services/api && git commit -m 'feat: x'`,
    `cd services/api & git commit -m 'feat: x'`,
    `declare -x GIT_DIR=services/api/.git; git commit -m 'feat: x'`,
    `typeset -x GIT_WORK_TREE=services/api; git commit -m 'feat: x'`,
    `export GIT_INDEX_FILE=services/api/index; git commit -m 'feat: x'`,
    `declare -x GIT_COMMON_DIR=services/api/.git; git commit -m 'feat: x'`,
    `export GIT_NAMESPACE=a; git commit -m 'feat: x'`,
    `GIT_INDEX_FILE=services/api/index git commit -m 'feat: x'`,
    `GIT_COMMON_DIR=services/api/.git git commit -m 'feat: x'`,
    `eval 'cd services/api'; git commit -m 'feat: x'`,
    `eval "cd services/api" && git commit -m 'feat: x'`,
    `eval 'git commit -m "feat: x"'`,
    `cd services/api && true & git commit -m 'feat: x'`,
    `cd services/api && git log -1 & git commit -m 'feat: x'`,
    `cd services/api || true & git commit -m 'feat: x'`,
    `cd services/api && git commit -m 'feat: x' & git commit -m 'feat: y'`,
    `cd services/api; git commit -m 'feat: x' & git commit -m 'feat: y'`,
    `eval "$(echo true)" && git commit -m 'feat: x'`,
    `source /dev/stdin <<< 'cd services/api'; git commit -m 'feat: x'`,
    `. /dev/stdin <<'EOF'\ncd services/api\nEOF\ngit commit -m 'feat: x'`,
    `source <(echo cd services/api); git commit -m 'feat: x'`,
    `echo 'cd services/api' | source /dev/stdin; git commit -m 'feat: x'`,
    `eval 'c"d" services/api'; git commit -m 'feat: x'`,
    `eval "c\\d services/api"; git commit -m 'feat: x'`,
    `eval "$(echo c''d services/api)"; git commit -m 'feat: x'`,
    `git status; eval 'git comm""it -m "feat: x"'`,
    `git status; eval 'g"i"t commit -m "feat: x"'`,
    `(cd services/api && true) & wait; git commit -m 'feat: x'`,
    `cd services/api && { true; } & git commit -m 'feat: x'`,
    `{ cd services/api; } && true & git commit -m 'feat: x'`,
    `cd services/api && if true; then true; fi & git commit -m 'feat: x'`,
    `cd services/api && { npm test; npm run lint; } & git commit -m 'feat: x'`,
    `eval 'c\\\nd services/api'; git commit -m 'feat: x'`,
    `GIT_CONFIG_NOSYSTEM=1 git commit -m 'feat: x'`,
    `GIT_CONFIG_GLOBAL=/dev/null git commit -m 'feat: x'`,
    `export GIT_CONFIG_COUNT=1; git commit -m 'feat: x'`,
    `. <(echo "git commit -m 'feat: x'")`,
    `bash <(echo "git commit -m 'feat: x'")`,
    `. /dev/stdin <<'EOF'\ngit commit -m 'feat: x'\nEOF`,
    `eval "$(cat <<'EOF'\ngit commit -m 'feat: x'\nEOF\n)"`,
    `git commit -m 'feat: x' <<< ''`,
    `git $UNSET_OPTS commit -m 'feat: x'`,
    `git --attr-source HEAD commit -m 'feat: x'`,
    `git >/dev/null commit -m 'feat: x'`,
  ]) commands.add(c);
  assert.ok(commands.size <= MAX_COMMANDS, `the grid holds ${commands.size} commands, at most ${MAX_COMMANDS}`);
  return [...commands];
}

const GRID = grid();

function runIn(shell, command) {
  fs.writeFileSync(log, '');
  const env = {
    PATH: `${bin}${path.delimiter}${process.env.PATH}`, HOME: home, ORACLE_LOG: log, NESTED: nested, OLDPWD: nested, STUB_BIN: bin, TMPDIR: base,
  };
  const result = spawnSync(shell, ['-c', command], { cwd: root, env, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
  const recorded = fs.readFileSync(log, 'utf8').split('\n').filter(Boolean).map((line) => {
    const [where, sub, args] = line.split('\t');
    return { where, sub, args };
  });
  return { recorded: recorded.filter((r) => r.sub === 'commit').map((r) => r.where), status: result.status };
}

/** The invariant: a recorded commit was reported, and reported either unknown or in the directory it ran in. */
function violation(command, recorded) {
  const commits = parseCommands(command, root).filter((c) => c.tool === 'git' && c.sub === 'commit');
  if (recorded.length && !commits.length) return `missed: the shell ran ${recorded.length} commit(s), the parser found none`;
  if (commits.length && commits.every((c) => c.dirKnown !== false && !c.opaque)) {
    const dirs = new Set(commits.map((c) => real(c.cwd)));
    for (const where of recorded) {
      if (where === ELSEWHERE) return 'known and wrong: the commit ran in a repository set elsewhere';
      if (!dirs.has(where)) return `known and wrong: ran in ${where}, the parser says ${[...dirs].join(', ')}`;
    }
  }
  return null;
}

const haveZsh = spawnSync('zsh', ['-c', 'exit 0']).status === 0;

for (const shell of ['bash', 'zsh']) {
  test(`${shell}: every commit a real shell runs is reported unknown, or in the directory it ran in`, (t) => {
    if (shell === 'zsh' && !haveZsh) { t.skip('zsh not installed'); return; }
    const failures = [];
    let commitsRun = 0;
    const stats = { known: 0, unknown: 0 };
    for (const command of GRID) {
      const { recorded } = runIn(shell, command);
      commitsRun += recorded.length;
      if (recorded.length) {
        const commits = parseCommands(command, root).filter((c) => c.tool === 'git' && c.sub === 'commit');
        if (commits.length && commits.every((c) => c.dirKnown !== false && !c.opaque)) stats.known++; else stats.unknown++;
      }
      const problem = violation(command, recorded);
      if (problem) failures.push(`${problem}\n  shell: ${shell}\n  command: ${JSON.stringify(command)}\n  recorded: ${JSON.stringify(recorded)}\n  parser: ${JSON.stringify(parseCommands(command, root))}`);
    }
    if (process.env.ORACLE_STATS) console.log(`${shell}: ${GRID.length} commands, ${commitsRun} commits run, ${stats.known} commands with every commit known, ${stats.unknown} with an unknown or opaque one`);
    assert.ok(commitsRun >= GRID.length / 2, `the grid recorded only ${commitsRun} commits for ${GRID.length} commands: the stub is not reached`);
    assert.strictEqual(failures.length, 0, `${failures.length} of ${GRID.length} commands break the invariant:\n${failures.slice(0, 8).join('\n')}`);
  });
}

test(`the grid stays within ${MAX_COMMANDS} commands per shell`, () => {
  assert.ok(GRID.length > 300 && GRID.length <= MAX_COMMANDS, `${GRID.length} commands`);
});

// ---- the table of command shapes ----------------------------------------------------------------

/** scanned: every commit known; refused: reported as not scanned; not-scanned: no commit at all. */
function labelOf(command) {
  const scopes = stagingScopes(command, '/work/app');
  if (!scopes.length) return 'not-scanned';
  return scopes.some((s) => s.unknown) ? 'refused' : 'scanned';
}

test('each command shape is labelled as the guard treats it', () => {
  const wrong = SHAPES.shapes.filter((s) => labelOf(s.command) !== s.label);
  assert.deepStrictEqual(wrong.map((s) => `${labelOf(s.command)} not ${s.label}: ${JSON.stringify(s.command)}`), []);
  for (const label of ['scanned', 'refused', 'not-scanned']) assert.ok(SHAPES.shapes.some((s) => s.label === label), label);
});
