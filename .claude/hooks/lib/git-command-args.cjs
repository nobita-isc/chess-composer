/**
 * Reads the arguments of one git or gh command that git-command-parser.cjs found: push refspecs,
 * option values, operands and bulk adds.
 */

'use strict';

const PUSH_VALUE_OPTIONS = new Set(['--repo', '--receive-pack', '--exec', '-o', '--push-option']);

const stripHeads = (ref) => ref.replace(/^refs\/heads\//, '');

/**
 * What a `git push` does.
 * @returns {{remote: string|null, force: boolean, deletes: boolean, tags: boolean, all: boolean,
 *   updates: Array<{src: string|null, dst: string|null, force: boolean, delete: boolean, tag: boolean}>}}
 *   dst null means "the current branch's upstream"; src or dst 'HEAD' means the current branch
 */
function parsePush(args) {
  const result = { remote: null, force: false, deletes: false, tags: false, all: false, updates: [] };
  const operands = [];
  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    if (a === '--') { operands.push(...args.slice(i + 1)); break; }
    if (PUSH_VALUE_OPTIONS.has(a)) { i++; continue; }
    if (/^--force(?:-with-lease|-if-includes)?(?:=.*)?$/.test(a) || /^-[a-zA-Z]*f[a-zA-Z]*$/.test(a) && !a.startsWith('--')) result.force = true;
    if (a === '--delete' || (/^-[a-zA-Z]*d[a-zA-Z]*$/.test(a) && !a.startsWith('--'))) result.deletes = true;
    if (a === '--tags' || a === '--follow-tags') result.tags = true;
    if (a === '--all' || a === '--mirror' || a === '--branches') result.all = true;
    if (!a.startsWith('-')) operands.push(a);
  }
  result.remote = operands[0] || null;
  for (const spec of operands.slice(1)) {
    const force = spec.startsWith('+');
    const body = force ? spec.slice(1) : spec;
    const colon = body.indexOf(':');
    const src = colon === -1 ? body : body.slice(0, colon) || null;
    const dst = colon === -1 ? body : body.slice(colon + 1);
    const tag = /^refs\/tags\//.test(dst);
    const current = (ref) => (ref === '@' || ref === 'HEAD' ? 'HEAD' : ref);
    const del = result.deletes || src === null;
    result.updates.push({ src: del ? null : current(src), dst: tag ? dst : current(stripHeads(dst)), force: force || result.force, delete: del, tag });
  }
  if (result.updates.length === 0) result.updates.push({ src: 'HEAD', dst: null, force: result.force, delete: false, tag: false });
  return result;
}

/** Values of `--name value`, `--name=value` and `-x value` options. */
function optionValue(args, long, short) {
  for (let i = 0; i < args.length; i++) {
    if (args[i] === long || (short && args[i] === short)) return args[i + 1] ?? null;
    if (args[i].startsWith(`${long}=`)) return args[i].slice(long.length + 1);
  }
  return null;
}

const hasFlag = (args, ...names) => args.some((a) => names.includes(a));

/** First operand that is not an option or an option's value. */
function firstOperand(args, valueOptions = new Set()) {
  for (let i = 0; i < args.length; i++) {
    if (valueOptions.has(args[i])) { i++; continue; }
    if (!args[i].startsWith('-')) return args[i];
  }
  return null;
}

// `git add` operands that stage the whole tree
const BULK_ADD = new Set(['-A', '--all', '--no-ignore-removal', '.', ':/', '*']);

/** True when `git add` with these args stages everything. */
const isBulkAdd = (args) => args.some((a) => BULK_ADD.has(a));

/** The git workflow reason for a bulk add, used by git-flow-guard and by commit-guard. */
const bulkAddReason = (args, remedy = true) =>
  `"git add ${args.join(' ')}" stages everything, which can sweep in secrets, local config and unrelated work.${remedy ? ' Stage the files by name (git add <path> ...).' : ''}`;

module.exports = { parsePush, optionValue, hasFlag, firstOperand, isBulkAdd, bulkAddReason };
