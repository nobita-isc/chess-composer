/**
 * Reads a shell command for the git workflow hooks: the git and gh invocations it runs, the directory
 * each runs in, and the commits it may hide. The parser runs no command and reads no file.
 *
 * Read: `&&`/`;`/`|` chains and newlines; `cd`/`pushd` (also behind `builtin`, `command`, `do`, `{`);
 * `NAME=value` prefixes; the wrappers Claude Code strips before it matches `Bash(git *)` (`timeout`, `time`,
 * `nice`, `nohup`, `stdbuf`, `command`, `builtin`, `noglob`), `exec`, `!`, `env [-C dir]`; `if`/`while`/`for`
 * bodies, brace groups and subshells; `$(...)`, backticks and `<(...)` (their commands are returned, their
 * directory changes do not leak); `sh|bash|zsh|dash|ksh -c '...'`; heredoc bodies (data, never read);
 * comments; `git -C`, `--git-dir`, `-c`; `git push` refspecs (`HEAD:main`, `+main`, `:branch`, `--delete`,
 * `--force-with-lease`, `--tags`).
 *
 * A directory is known only when the command text proves it: a literal `cd`, `~`, `$HOME`, `$PWD`, `$(pwd)`,
 * a variable assigned once in plain sight, `git -C <literal>`, `--git-dir <dir>/.git`. Anything else (another
 * variable or substitution, `cd -`, `popd`, `GIT_DIR`, a loop that changes directory, ...) leaves it unknown.
 * Default closed: whatever the parser does not positively read and that could hold a commit (the words `git`
 * then `commit`, quoted or not) comes back as an opaque commit, except `echo`, `printf`, `grep`, `rg`, `ssh`,
 * gh commands and git commands that run no command of their own.
 *
 * Each result has `cwd` (the last directory known), `dirKnown`, and for an unknown one `why`; an opaque commit
 * also has `opaque: true`.
 */

const os = require('node:os');
const path = require('node:path');
const { tokenize } = require('./shell-tokenizer.cjs');
const gitArgs = require('./git-command-args.cjs');

const GIT_VALUE_OPTIONS = new Set(['-C', '-c', '--git-dir', '--work-tree', '--namespace', '--exec-path', '--attr-source', '--super-prefix', '--config-env']);
// Global options that take no value; any other word that starts with `-` before the subcommand is not read
const GIT_FLAG_OPTIONS = new Set(['-p', '-P', '--paginate', '--no-pager', '--bare', '--no-replace-objects', '--literal-pathspecs', '--glob-pathspecs', '--noglob-pathspecs', '--icase-pathspecs', '--no-optional-locks', '--no-lazy-fetch', '--no-advice', '--version', '--help', '-v', '-h', '--html-path', '--man-path', '--info-path']);
// Variables that move or replace the repository a git command works on
const GIT_ENV_NAME = /^GIT_(?:DIR|WORK_TREE|INDEX_FILE|COMMON_DIR|NAMESPACE|CONFIG(?:_[A-Z0-9_]+)?)\+?=/;
/** An assignment word that moves or replaces the repository, or can add an alias through git's configuration. */
const movesGit = (text) => {
  if (!GIT_ENV_NAME.test(text)) return false;
  const m = /^GIT_CONFIG_(NOSYSTEM|GLOBAL|SYSTEM)\+?=(.*)$/s.exec(text);
  if (!m) return true;
  return m[1] !== 'NOSYSTEM' && m[2] !== '' && m[2] !== '/dev/null'; // no file is no configuration
};
// What runs text the parser does not read assignment by assignment: a nested string, a function body
const NESTED_RUN = /(?<![\w.-])(?:eval|source|function|(?:ba|z|da|k)?sh)(?![\w-])|\(\s*\)/;
/** True when the command may assign such a variable inside a nested string or a function body, quoted or not. */
const assignsMovingGit = (text) => NESTED_RUN.test(text)
  && (text.match(/(?<!\w)GIT_[A-Z0-9_]+['"]?\+?=['"]?[^\s;&|'"()]*/g) || []).some((m) => movesGit(m.replace(/['"]/g, '')));
const ASSIGN = /^([A-Za-z_]\w*)(\+?)=/;
const SHELLS = new Set(['sh', 'bash', 'zsh', 'dash', 'ksh']);
const INTERPRETERS = /^(?:python[\d.]*|node(?:js)?|ruby|perl|php|deno|bun)$/;
// `git` then `commit` as words (not `.git/`, `git-commit-guide.md`, `commit-msg`), quoted or not
const GIT_WORD = /(?<![\w.-])git(?![\w-])/;
const COMMIT_WORD = /(?<![\w-])commit(?![\w-])/;
/** True when the word `git` is followed, anywhere later, by the word `commit`. */
function holdsCommit(text) {
  const at = text.search(GIT_WORD);
  return at >= 0 && COMMIT_WORD.test(text.slice(at + 3));
}
const EXEMPT_PROGRAMS = new Set(['echo', 'printf', 'grep', 'rg', 'ssh']);
// Subcommands that make a repository or a work tree: their results also carry `values`
const GIT_MAKERS = new Set(['init', 'clone', 'worktree']);
const GIT_RUNNERS = new Set(['submodule', 'rebase', 'bisect', 'filter-branch']);
const MAX_SHELL_DEPTH = 3;

// ---------------------------------------------------------------------------------------------
// Prefixes: what stands before the program of a command
// ---------------------------------------------------------------------------------------------

const literal = (w) => (w && !w.dynamic ? w.text : null);

// A redirection word (`2>&1`, `>/dev/null`, `> file`): the operator alone also takes the next word
const REDIRECT = /^[0-9]*(?:>>?|<|&>>?|>&|<&)/;
const REDIRECT_ALONE = /^[0-9]*(?:>>?|<{1,3}|&>>?)$/;
const isRedirect = (w) => !w.quoted && REDIRECT.test(w.text);
const takesNext = (w) => REDIRECT_ALONE.test(w.text);
const withoutRedirects = (words) => {
  const out = [];
  for (let k = 0; k < words.length; k++) {
    if (isRedirect(words[k])) { if (takesNext(words[k])) k++; } else out.push(words[k]);
  }
  return out;
};

// Each skips a wrapper's own options and operands from word index `j`; -1: an option it does not read
function skipTimeout(words, j) {
  while (j < words.length) {
    const o = literal(words[j]);
    if (o === null || !o.startsWith('-')) break;
    if (o === '--') { j++; break; }
    if (/^(?:-k|-s|--kill-after|--signal)$/.test(o)) j += 2;
    else if (/^(?:-[ks].+|--kill-after=.*|--signal=.*|--foreground|--preserve-status|-v|--verbose)$/.test(o)) j++;
    else return -1;
  }
  return j + 1; // the duration
}
function skipTime(words, j) {
  while (literal(words[j]) === '-p' || literal(words[j]) === '--') j++;
  return /^-/.test(literal(words[j]) || '') ? -1 : j;
}
function skipNice(words, j) {
  const o = literal(words[j]);
  if (o === null || !o.startsWith('-')) return j;
  if (o === '--') return j + 1;
  if (o === '-n' || o === '--adjustment') return j + 2;
  return /^(?:-n.+|--adjustment=.+|--?\d+)$/.test(o) ? j + 1 : -1;
}
function skipStdbuf(words, j) {
  while (j < words.length) {
    const o = literal(words[j]);
    if (o === null || !o.startsWith('-')) return j;
    if (o === '--') return j + 1;
    if (/^(?:-[ioe]|--(?:input|output|error))$/.test(o)) j += 2;
    else if (/^(?:-[ioe].+|--(?:input|output|error)=.+)$/.test(o)) j++;
    else return -1;
  }
  return j;
}
function skipCommand(words, j) {
  while (literal(words[j]) === '-p' || literal(words[j]) === '--') j++;
  return /^-[vV]$/.test(literal(words[j]) || '') ? -2 : j; // `command -v` runs nothing
}
function skipExec(words, j) {
  for (;;) {
    const o = literal(words[j]);
    if (o === '-c' || o === '-l' || o === '--') j++;
    else if (o === '-a') j += 2;
    else return j;
  }
}
const WRAPPERS = {
  timeout: skipTimeout, time: skipTime, nice: skipNice, nohup: (w, j) => j, stdbuf: skipStdbuf,
  command: skipCommand, builtin: (w, j) => j, noglob: (w, j) => j, exec: skipExec,
};

/**
 * What stands before the program of a command, in any order and repeated: `NAME=value` words, `!`, the
 * keywords of if/while/until/for/case bodies and brace groups, the wrappers, `exec` and `env`.
 * @returns {{i: number, assigns: object[], opens: string[], closes: number, braces: number, chdirs: object[], unread: boolean}}
 *   `i` is the index of the program word (words.length when there is none); `opens` lists the bodies this
 *   segment starts ('if' | 'loop'), `closes` those it ends
 */
function readPrefix(words) {
  const r = { i: 0, assigns: [], opens: [], closes: 0, braces: 0, chdirs: [], unread: false, defines: false, viaCommand: false };
  let i = 0;
  while (i < words.length) {
    const w = words[i];
    if (ASSIGN.test(w.text)) { r.assigns.push(w); i++; continue; }
    const t = literal(w);
    if (t === null) break;
    if (isRedirect(w)) { i += takesNext(w) ? 2 : 1; continue; }
    if (t === '!' || t === 'then' || t === 'elif' || t === 'else' || t === 'do') { i++; continue; }
    if (t === 'if') { r.opens.push('if'); i++; continue; }
    if (t === 'while' || t === 'until') { r.opens.push('loop'); i++; continue; }
    if (t === 'for' || t === 'select') { r.opens.push('loop'); i = words.length; break; }
    if (t === 'case') { r.opens.push('if'); i = words.length; break; }
    if (t === 'fi' || t === 'done' || t === 'esac') { r.closes++; i = words.length; break; }
    if (t === '{') { r.braces++; i++; continue; }
    if (t === '}') { r.braces--; i++; continue; }
    if (t === 'function') { r.defines = true; i++; continue; }
    if (t === 'env') {
      let j = i + 1;
      let readable = true;
      while (j < words.length) {
        const e = words[j];
        const o = literal(e);
        if (ASSIGN.test(e.text)) { r.assigns.push(e); j++; }
        else if (o === '-i' || o === '--ignore-environment' || o === '-' || o === '--') j++;
        else if (o === '-u' || o === '--unset') j += 2;
        else if (o === '-C' || o === '--chdir') { if (words[j + 1]) r.chdirs.push(words[j + 1]); j += 2; }
        else if (o !== null && /^--(?:unset=|chdir=)/.test(o)) {
          if (o.startsWith('--chdir=')) r.chdirs.push({ ...e, text: e.text.slice(8), tilde: false });
          j++;
        } else if (o !== null && o.startsWith('-')) { readable = false; break; }
        else break;
      }
      if (!readable) { r.unread = true; break; }
      i = j;
      continue;
    }
    if (Object.hasOwn(WRAPPERS, t)) {
      const j = WRAPPERS[t](words, i + 1);
      if (j === -2) break;
      if (j < 0) { r.unread = true; break; }
      if (t === 'command') r.viaCommand = true;
      i = j;
      continue;
    }
    break;
  }
  r.i = i;
  return r;
}

// ---------------------------------------------------------------------------------------------
// Expansion: the value of a directory word, when the command text fixes it
// ---------------------------------------------------------------------------------------------

/**
 * Value of a `cd` target or a `-C`/`--git-dir` value, or null when the text does not prove it. `$HOME`,
 * `$PWD`, `$(pwd)` and a variable assigned once in plain sight (ctx.bound) are resolved; `rel` says the
 * value depends on the current directory.
 */
function expand(word, base, ctx) {
  if (word.glob) return null;
  // HOME, PWD, OLDPWD and CDPATH are assigned in the command: only an absolute literal is still certain
  if (ctx.special && (word.dynamic || word.tilde || !path.isAbsolute(word.text))) return null;
  let text = word.text;
  let rel = false;
  if (word.tilde) {
    if (!/^~(?:\/|$)/.test(text)) return null; // ~user
    text = os.homedir() + text.slice(1);
  }
  if (word.dynamic) {
    const lead = /^(?:\$\{(\w+)\}|\$(\w+)|\$\(pwd\)|`pwd`)(?=\/|$)/.exec(text);
    if (lead) {
      const name = lead[1] || lead[2];
      let value;
      if (name === 'HOME') value = os.homedir();
      else if (name === undefined || name === 'PWD') {
        if (!base.known) return null;
        value = base.dir;
        rel = true;
      } else if (ctx.bound.has(name)) value = ctx.bound.get(name);
      else return null;
      const tail = text.slice(lead[0].length);
      if (/[$`]/.test(tail)) return null;
      return { value: value + tail, rel: rel || !path.isAbsolute(value + tail) };
    }
    if (/[$`]/.test(text)) return null;
  }
  return { value: text, rel: rel || !path.isAbsolute(text) };
}

/**
 * Directory after applying `word` to `base` ({dir, known, why}): absolute values make it known, relative
 * ones need a known base, anything the text does not prove leaves it unknown (dir kept).
 */
function within(base, word, what, ctx) {
  const e = expand(word, base, ctx);
  if (!e) return { dir: base.dir, known: false, why: base.known ? `${what} uses a variable or command substitution the guard cannot resolve` : base.why };
  if (path.isAbsolute(e.value)) return { dir: path.resolve(e.value), known: true, why: null, rel: e.rel };
  if (!base.known) return { dir: base.dir, known: false, why: base.why };
  return { dir: path.resolve(base.dir, e.value), known: true, why: null, rel: true };
}

// ---------------------------------------------------------------------------------------------
// Variables: which names the command assigns exactly once
// ---------------------------------------------------------------------------------------------

const NAME_TOUCHERS = new Set(['read', 'unset', 'local', 'declare', 'typeset', 'readonly', 'printf', 'mapfile', 'readarray', 'getopts', 'for', 'select']);
const EXPORTERS = new Set(['export', 'declare', 'typeset', 'readonly']);
const VAR_BREAKERS = new Set(['eval', 'source', '.', 'let']);
const FRAME_WORDS = new Set(['!', 'if', 'then', 'elif', 'else', 'while', 'until', 'do', '{', '}', 'command', 'builtin', 'time']);

/** Counts, over the whole command and its groups, every touch of a name; fills ctx.counts, ctx.poison, ctx.noVars, ctx.gitEnv. */
function scanVariables(tokens, ctx) {
  const segment = (words) => {
    for (const w of words) {
      const m = ASSIGN.exec(w.text);
      if (m) {
        ctx.counts.set(m[1], (ctx.counts.get(m[1]) || 0) + 1);
        if (m[2]) ctx.poison.add(m[1]);
        if (/^(?:HOME|PWD|OLDPWD|CDPATH)$/.test(m[1])) ctx.special = true;
      }
    }
    let k = 0;
    while (k < words.length && (ASSIGN.test(words[k].text) || FRAME_WORDS.has(literal(words[k])))) k++;
    const prog = literal(words[k]);
    if (VAR_BREAKERS.has(prog)) ctx.noVars = true;
    if (NAME_TOUCHERS.has(prog)) for (const w of words.slice(k + 1)) if (/^[A-Za-z_]\w*$/.test(w.text)) ctx.poison.add(w.text);
    if (EXPORTERS.has(prog) || k === words.length) {
      const assigned = k === words.length ? words : words.slice(k + 1);
      if (assigned.some((w) => movesGit(w.text))) ctx.gitEnv = true;
    }
  };
  const walk = (list) => {
    let words = [];
    const flush = () => { if (words.length) segment(words); words = []; };
    list.forEach((tk, k) => {
      if (tk.t === 'w') { words.push(tk); for (const g of tk.groups) walk(g.tokens); return; }
      if (tk.t === 'heredoc') { for (const g of tk.ref.groups) walk(g.tokens); return; }
      if (tk.t === '(' && list[k + 1] && list[k + 1].t === '(') ctx.noVars = true;
      flush();
    });
    flush();
  };
  walk(tokens);
}

// ---------------------------------------------------------------------------------------------
// parseCommands
// ---------------------------------------------------------------------------------------------

/** A word's text without its `$(...)` and backtick parts, which are read as commands of their own. */
const ownText = (word) => {
  // One pass: the raws come in the order they stand in the text
  let out = '';
  let pos = 0;
  for (const raw of word.raws) {
    const at = word.text.indexOf(raw, pos);
    if (at < 0) continue;
    out += `${word.text.slice(pos, at)} `;
    pos = at + raw.length;
  }
  return out + word.text.slice(pos);
};
const wordsText = (words) => words.map(ownText).join(' ');

/**
 * Walks the tokens with the shell's directory state. Results go to ctx.out; `nested` is 0 for the command
 * itself and above for a group or a `sh -c` string (their directory changes never reach the caller, and
 * nothing assigned there counts as plain sight).
 */
function run(tokens, init, ctx, nested) {
  const st = { dir: init.dir, known: init.known, why: init.why, ctl: [], braces: [] };
  const frames = [];
  let seg = { words: [], heredocs: [], before: 'start' };
  let pipeText = '';
  let listChanged = false; // the directory changed since the last `;`, newline or `&`
  const matched = new Set();
  const opens = [];
  tokens.forEach((tk, k) => {
    if (tk.t === '(') opens.push(k);
    else if (tk.t === ')' && opens.length) { matched.add(opens.pop()); matched.add(k); }
  });

  const unknown = (why) => { if (st.known) { st.known = false; st.why = why; } };
  // The first directory change in a loop body also moves every command of the body that ran before it
  // (the next pass starts where the last one ended)
  const markChanged = () => st.ctl.forEach((c) => {
    if (c.kind === 'loop' && !c.changed) {
      for (let n = c.start; n < ctx.out.length; n++) ctx.out[n] = { ...ctx.out[n], dirKnown: false, why: ctx.out[n].why || 'a loop that changes directory' };
    }
    c.changed = true;
  });
  const opaque = (why) => ctx.out.push({ tool: 'git', cwd: st.dir, sub: 'commit', args: [], dirKnown: false, opaque: true, why });
  const endChain = () => { ctx.chain.forEach((n) => ctx.bound.delete(n)); ctx.chain = []; };

  function bind(assigns, before, after) {
    const plain = nested === 0 && !frames.length && !st.ctl.length && !st.braces.length && !['|', '&'].includes(after) && !['|', '||'].includes(before);
    for (const w of assigns) {
      const m = ASSIGN.exec(w.text);
      const value = w.text.slice(m[0].length);
      if (!plain || ctx.noVars || m[2] || ctx.counts.get(m[1]) !== 1 || ctx.poison.has(m[1])) continue;
      if (w.dynamic || value === '' || /[\s*?[~]/.test(value)) continue; // a value the shell would split or expand is not plain
      ctx.bound.set(m[1], value);
      if (before === '&&') ctx.chain.push(m[1]);
    }
  }

  function changeDir(name, args, before, after, viaCommand) {
    if (viaCommand) { // zsh runs `command cd` as the external cd, which changes nothing; bash changes the directory
      markChanged();
      return unknown(`command ${name}, which bash and zsh run differently`);
    }
    if (after === '&') return; // a command followed by & runs in a background subshell
    if (before === '|' || after === '|') { // a pipeline runs its commands in subshells; zsh keeps the last one in this shell
      if (before === '|' && after !== '|') unknown('a directory change at the end of a pipeline');
      return;
    }
    markChanged();
    listChanged = true;
    const operands = withoutRedirects(args);
    while (operands.length && /^(?:-[LPe@]+|--)$/.test(literal(operands[0]) || '')) operands.shift();
    const target = operands[0];
    if (name === 'popd') return unknown('popd');
    if (before === '||') return unknown('a directory change after ||');
    if (operands.length > 1) return unknown(`${name} with several operands`);
    if (!target) {
      if (name === 'pushd') return unknown('pushd without a directory');
      if (ctx.special) return unknown('cd to a HOME the command assigns');
      st.dir = os.homedir(); st.known = true; st.why = null;
      return undefined;
    }
    if (literal(target) === '-') return unknown('cd -');
    if (name === 'pushd' && /^[+-]\d+$/.test(literal(target) || '')) return unknown('pushd to a stack entry');
    const r = within(st, target, name, ctx);
    if (!r.known) return unknown(r.why);
    if (r.rel && st.ctl.some((c) => c.kind === 'loop')) return unknown('a relative cd inside a loop');
    st.dir = r.dir; st.known = true; st.why = null;
    return undefined;
  }

  function git(words, at, local, gitEnvSet) {
    let here = local;
    let gitDir = null;
    let moved = false;
    let unread = false; // an option or a subcommand the parser cannot place
    let hidden = false; // an alias whose value the text does not show
    const aliases = new Map();
    let i = at + 1;
    for (; i < words.length && (words[i].text.startsWith('-') || isRedirect(words[i])); i++) {
      if (isRedirect(words[i])) { if (takesNext(words[i])) i++; continue; }
      const [name, inline] = words[i].text.split(/=(.*)/s);
      if (words[i].text === '-C') here = within(here, words[++i] || { text: '', dynamic: false, glob: false, tilde: false, groups: [], raws: [] }, 'the -C option', ctx);
      else if (name === '--git-dir') gitDir = inline === undefined ? words[++i] : { ...words[i], text: inline, tilde: false };
      else if (name === '--work-tree') { moved = true; if (inline === undefined) i++; }
      else if (words[i].text === '-c') {
        const v = words[++i];
        const a = v && /^alias\.([^=]+)=(.*)$/is.exec(v.text);
        if (a) aliases.set(a[1].toLowerCase(), a[2]);
        else if (v && v.dynamic && (!v.text.includes('=') || /[$`]/.test(v.text.slice(0, v.text.indexOf('='))))) hidden = true; // only a key built at run time can hide an alias
        if (a && v.dynamic) hidden = true;
        if (v && /^core\.worktree=/i.test(v.text)) moved = true;
      } else if (name === '--config-env') {
        if (inline === undefined) i++;
        if (/^alias\./i.test(inline === undefined ? words[i].text : inline)) hidden = true;
      } else if (GIT_VALUE_OPTIONS.has(words[i].text)) i++;
      else if (!GIT_FLAG_OPTIONS.has(words[i].text) && !(inline !== undefined && GIT_VALUE_OPTIONS.has(name))) unread = true;
    }
    if (gitDir) {
      const r = within(here, gitDir, 'the --git-dir option', ctx);
      if (r.known && path.basename(r.dir) === '.git') here = { dir: path.dirname(r.dir), known: true, why: null };
      else here = { dir: here.dir, known: false, why: r.known ? 'a --git-dir that does not end in .git' : r.why };
    }
    if (moved) here = { dir: here.dir, known: false, why: here.known ? '--work-tree' : here.why };
    if (gitEnvSet) here = { dir: here.dir, known: false, why: 'GIT_DIR, GIT_WORK_TREE or another GIT_ variable that moves the repository is set' };
    const sub = words[i] ? words[i].text : null;
    if (words[i] && words[i].dynamic) unread = true;
    const aliased = sub !== null && aliases.has(sub.toLowerCase());
    const rest = withoutRedirects(words.slice(i + 1));
    const values = GIT_MAKERS.has(sub) ? { values: rest.map((w) => (w.dynamic || w.tilde || w.glob ? expand(w, local, ctx)?.value ?? null : w.text)) } : {};
    ctx.out.push({ tool: 'git', cwd: here.dir, sub, args: rest.map((w) => w.text), ...values, dirKnown: here.known, ...(here.known ? {} : { why: here.why, ...(gitDir || moved || gitEnvSet ? { repoMoved: true } : {}) }) });
    return hidden ? 'always' : aliased || unread || GIT_RUNNERS.has(sub);
  }

  // `sh -c '<string>'`: the string is parsed; every git command in it has an unknown directory
  function shellString(words, at) {
    let i = at + 1;
    let hasC = false;
    while (i < words.length) {
      const o = literal(words[i]);
      if (o === null) break;
      if (/^-[A-Za-z]*c[A-Za-z]*$/.test(o)) { hasC = true; i++; }
      else if (o === '-o' || o === '+o') i += 2;
      else if (/^[-+][A-Za-z]+$/.test(o) || /^--(?:login|norc|noprofile|posix|noediting)$/.test(o)) i++;
      else break;
    }
    return hasC && words[i] ? words[i] : null;
  }

  function segment(sg, after) {
    const { words, heredocs, before } = sg;
    if (!words.length && !heredocs.length) return;
    const text = wordsText(words);
    const bodies = heredocs.map((h) => h.body).join('\n');
    const input = before === '|' ? pipeText : '';
    pipeText = after === '|' ? `${input} ${words.map((w) => w.text).join(' ')} ${bodies}` : ''; // what a shell further down the pipe is fed
    for (const g of [...words.flatMap((w) => w.groups), ...heredocs.flatMap((h) => h.groups)]) {
      run(g.tokens, { dir: st.dir, known: st.known, why: st.why }, ctx, nested + 1);
    }
    const p = readPrefix(words);
    // `cd>/dev/null x`: the shell reads a word and a redirection
    if (words[p.i]) {
      const t = literal(words[p.i]);
      const glued = t !== null && /^(cd|pushd|popd|git|gh|export)([<>].*)$/.exec(t);
      if (glued) words.splice(p.i, 1, { ...words[p.i], text: glued[1] }, { ...words[p.i], text: glued[2], groups: [], raws: [] });
    }
    for (let n = 0; n < p.closes; n++) {
      const c = st.ctl.pop();
      if (c && c.changed) unknown('a directory change inside a loop or conditional');
    }
    for (const kind of p.opens) st.ctl.push({ kind, changed: false, start: ctx.out.length });
    for (let n = 0; n < p.braces; n++) st.braces.push({ dir: st.dir, known: st.known, why: st.why, piped: before === '|' });
    for (let n = 0; n > p.braces; n--) {
      // a brace group inside a pipeline runs in a subshell (the last one only in bash, not in zsh)
      const group = st.braces.pop();
      if (group && (after === '|' || after === '&')) Object.assign(st, { dir: group.dir, known: group.known, why: group.why });
      else if (group && group.piped) unknown('a brace group at the end of a pipeline');
    }
    if (p.defines) unknown('a function definition');
    const prog = words[p.i];
    if (!prog) { if (p.assigns.length) bind(p.assigns, before, after); return; }

    let local = { dir: st.dir, known: st.known, why: st.why };
    for (const w of p.chdirs) local = within(local, w, 'env -C', ctx);
    const name = literal(prog);
    const gitEnvSet = ctx.gitEnv || p.assigns.some((w) => movesGit(w.text));
    if (!p.unread && (name === 'cd' || name === 'pushd' || name === 'popd')) { changeDir(name, words.slice(p.i + 1), before, after, p.viaCommand); return; }
    if (!p.unread && name === 'export') { bind(words.slice(p.i + 1).filter((w) => ASSIGN.test(w.text)), before, after); return; }
    if (!p.unread && name !== null && path.basename(name) === 'git') {
      const placed = git(words, p.i, local, gitEnvSet);
      if (placed && (placed === 'always' || holdsCommit(text))) opaque('a git command the guard cannot place (an alias, an option or a subcommand it cannot read)');
      return;
    }
    if (!p.unread && name === 'gh') {
      const rest = words.slice(p.i + 1);
      ctx.out.push({ tool: 'gh', cwd: local.dir, sub: rest.slice(0, 2).map((w) => w.text).join(' '), args: rest.slice(2).map((w) => w.text), dirKnown: local.known, ...(local.known ? {} : { why: local.why }) });
      return;
    }
    if (!p.unread && SHELLS.has(name) && ctx.shellDepth < MAX_SHELL_DEPTH) {
      const str = shellString(words, p.i);
      if (str) {
        const sub = tokenize(str.text);
        ctx.swallowed.push(...sub.swallowed);
        const from = ctx.out.length;
        ctx.shellDepth++;
        run(sub.tokens, { dir: st.dir, known: false, why: 'a command passed to a shell' }, ctx, nested + 1);
        ctx.shellDepth--;
        for (let n = from; n < ctx.out.length; n++) ctx.out[n] = { ...ctx.out[n], dirKnown: false, why: ctx.out[n].why || 'a command passed to a shell' };
        return;
      }
    }
    // Default closed: not read, so it counts as a commit when its words could hold one
    if (EXEMPT_PROGRAMS.has(name) && !p.unread) return;
    // eval runs its words in this shell: unknown when they hold a directory change, a git word or a variable, or
    // when a substitution's text does (a `cd` in a file that source runs is not in the command text)
    // The quotes inside an eval string are gone once it runs (`c"d"`, `g''it`): test the text without them
    const unquoted = words.map((w) => w.text).join(' ').replace(/\\\n/g, '').replace(/['"\\]/g, '');
    if (!p.unread && name === 'eval') {
      if (/(?:^|[^\w-])(?:cd|pushd|popd|git)(?![\w-])|GIT_/i.test(unquoted) || /\$/.test(wordsText(words.slice(p.i + 1)))) { markChanged(); listChanged = true; unknown('eval, which runs commands in this shell'); }
    }
    // source and . of a plain file read a file the text does not show; fed from the command text (a heredoc, a
    // here-string, <(...), a pipe, standard input) they run text that is in front of the guard
    const fed = heredocs.length > 0 || before === '|' || words.some((w) => (!w.quoted && /^[0-9]*<<</.test(w.text)) || /<\(/.test(w.text) || /^(?:-|\/dev\/stdin|\/dev\/fd\/.*|\/proc\/self\/fd\/.*)$/.test(w.text));
    if (!p.unread && (name === 'source' || name === '.') && fed) { markChanged(); listChanged = true; unknown(`${name} of text the command feeds it`); }
    const reads = name !== null && (SHELLS.has(name) || INTERPRETERS.test(name) || ['eval', 'source', '.'].includes(name));
    // `$GIT commit`: a program built at run time followed by the word `commit`
    const built = prog.dynamic && words.slice(p.i + 1).some((w) => !w.dynamic && w.text === 'commit');
    if (built || holdsCommit(reads ? `${words.map((w) => w.text).join(' ')} ${bodies} ${input}` : text) || (name === 'eval' && holdsCommit(unquoted))) opaque('a command the guard cannot read');
  }

  tokens.forEach((tk, k) => {
    if (tk.t === 'w') seg.words.push(tk);
    else if (tk.t === 'heredoc') {
      seg.heredocs.push(tk.ref);
      if (!tk.ref.closed || tk.ref.spaced) unknown('a here-document the guard cannot read to its end');
    } else if (tk.t === 'unknown') unknown(tk.why);
    else if (tk.t === 'op') {
      segment(seg, tk.op);
      // bash runs the whole and-or list before `&` in the background, zsh only its last command: after a list
      // that changed the directory the shells disagree
      if (tk.op === '&' && listChanged) unknown('a directory change in a list that ends with &');
      // a `;` inside a brace group or a control body does not end the list that holds it
      if ((tk.op === ';' || tk.op === '&') && !st.braces.length && !st.ctl.length) listChanged = false;
      if (tk.op === ';') endChain();
      seg = { words: [], heredocs: [], before: tk.op };
    } else if (tk.t === '(') {
      segment(seg, '(');
      endChain();
      frames.push({ dir: st.dir, known: st.known, why: st.why, ctl: st.ctl, braces: st.braces, list: listChanged });
      listChanged = false;
      st.ctl = []; st.braces = [];
      if (!matched.has(k)) unknown('an unbalanced parenthesis');
      seg = { words: [], heredocs: [], before: '(' };
    } else { // ')'
      segment(seg, ')');
      endChain();
      const empty = tokens[k - 1] && tokens[k - 1].t === '(';
      if (matched.has(k) && frames.length) { const f = frames.pop(); listChanged = f.list; delete f.list; Object.assign(st, f); }
      else unknown('an unbalanced parenthesis');
      if (empty) unknown('a function definition'); // `name() { ... }`: its body runs when it is called
      seg = { words: [], heredocs: [], before: ')' };
    }
  });
  segment(seg, 'end');
}

/**
 * @returns {Array<{tool: 'git'|'gh', cwd: string, sub: string|null, args: string[], dirKnown: boolean, why?: string, opaque?: true, repoMoved?: true, values?: (string|null)[]}>}
 *   in the order the commands run. `cwd` is the last directory the text proves; `dirKnown` false means the
 *   command may run elsewhere (`why` says what made it unknown); `repoMoved` marks one whose repository or
 *   index an option or a GIT_ variable sets, not its directory; `opaque` marks a possible commit the parser
 *   could not read (sub 'commit', no args); `values` (init, clone, worktree) holds each arg as the shell
 *   expands it, null where the text does not prove it
 */
function parseCommands(command, cwd) {
  const { tokens, swallowed } = tokenize(String(command));
  const ctx = { out: [], swallowed, counts: new Map(), poison: new Set(), bound: new Map(), chain: [], noVars: false, gitEnv: false, special: false, shellDepth: 0 };
  scanVariables(tokens, ctx);
  run(tokens, { dir: cwd, known: true, why: null }, ctx, 0);
  if (ctx.swallowed.some(holdsCommit)) {
    ctx.out.push({ tool: 'git', cwd, sub: 'commit', args: [], dirKnown: false, opaque: true, why: 'a quote or group that never closes' });
  }
  return ctx.out;
}

module.exports = { assignsMovingGit, parseCommands, ...gitArgs };
