'use strict';

/** Where a message comes from. Taken when the item is made, because another session may send it later. */

const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');
const { canonicalUrl, originUrl } = require('../../../../hooks/lib/git-remote-url.cjs');
const { maskText } = require('../../../../hooks/lib/secret-patterns.cjs');

const TAIL_BYTES = 2 * 1024 * 1024;
const safe = (text) => maskText(String(text || ''), { entropy: false }).text;

function git(dir, ...args) {
  try {
    return execFileSync('git', ['-C', dir, ...args], { encoding: 'utf8', timeout: 5000, windowsHide: true, stdio: ['ignore', 'pipe', 'ignore'] }).trim();
  } catch { return ''; }
}

/** Model and Claude Code version from the end of the session's transcript. Its format is not a public contract: anything missing stays ''. */
function claudeFacts(session, configDir) {
  const facts = { model: '', version: '' };
  let fd;
  try {
    const root = path.join(configDir, 'projects');
    const file = fs.readdirSync(root).map((d) => path.join(root, d, `${session}.jsonl`)).find((f) => fs.existsSync(f));
    if (!file) return facts;
    fd = fs.openSync(file, 'r');
    const { size } = fs.fstatSync(fd);
    const buf = Buffer.alloc(Math.min(size, TAIL_BYTES));
    fs.readSync(fd, buf, 0, buf.length, size - buf.length);
    for (const line of buf.toString('utf8').split('\n').reverse()) {
      let row;
      try { row = JSON.parse(line); } catch { continue; }
      if (!facts.version && typeof row?.version === 'string') facts.version = row.version;
      const model = row?.type === 'assistant' ? row.message?.model : '';
      if (!facts.model && typeof model === 'string' && !model.startsWith('<')) facts.model = model;
      if (facts.model && facts.version) break;
    }
  } catch { /* unknown stays empty */ } finally { if (fd !== undefined) fs.closeSync(fd); }
  return facts;
}

/** The session id of this Claude Code session, '' outside one. Checked, because it ends up in a file name and a command. */
const sessionOf = (env) => (/^[\w-]{1,128}$/.test(env.CLAUDE_CODE_SESSION_ID || '') ? env.CLAUDE_CODE_SESSION_ID : '');

function contextOf({ root, cwd, env }) {
  const session = sessionOf(env);
  let user = '';
  try { user = os.userInfo().username; } catch { /* no passwd entry in some containers */ }
  return {
    host: os.hostname(), user, root: safe(root), cwd: safe(cwd), url: safe(canonicalUrl(originUrl(cwd) || '')),
    branch: safe(git(cwd, 'branch', '--show-current')), commit: git(cwd, 'rev-parse', '--short', 'HEAD'),
    session, ...(session ? claudeFacts(session, env.CLAUDE_CONFIG_DIR || path.join(os.homedir(), '.claude')) : { model: '', version: '' }),
  };
}

module.exports = { contextOf, claudeFacts, sessionOf, git };
