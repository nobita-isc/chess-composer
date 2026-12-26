/**
 * Reads the text of a shell command: tokenize() gives its words, separators, parentheses and heredocs,
 * flattenLines() gives one line without heredoc bodies. Nothing here knows git; git-command-parser.cjs
 * finds the git commands in the tokens.
 */

'use strict';

const MAX_GROUP_DEPTH = 24;

/**
 * The command with heredoc bodies removed (they are data, not commands) and every newline outside
 * quotes turned into ";", so each line is its own command. Used by the credential redactor;
 * git-command-parser.cjs reads commands with tokenize().
 */
function flattenLines(command) {
  const withoutHeredocs = command.replace(/<<-?[ \t]*(['"]?)([A-Za-z_]\w*)\1[^\n]*\n[\s\S]*?\n[ \t]*\2[ \t]*(?=\n|$)/g, '');
  let out = '';
  let quote = null;
  for (let i = 0; i < withoutHeredocs.length; i++) {
    const ch = withoutHeredocs[i];
    if (quote) {
      if (ch === '\\' && quote === '"') { out += ch + (withoutHeredocs[++i] ?? ''); continue; }
      if (ch === quote) quote = null;
    } else if (ch === '\\' && withoutHeredocs[i + 1] === '\n') { i++; out += ' '; continue; }
    else if (ch === "'" || ch === '"') quote = ch;
    else if (ch === '\n') { out += ';'; continue; }
    out += ch;
  }
  return out;
}

const op = (name) => ({ t: 'op', op: name });
const newWord = () => ({ t: 'w', text: '', dynamic: false, glob: false, tilde: false, quoted: false, groups: [], raws: [] });
const redirectEnd = (word) => word && /[<>]$/.test(word.text);

/**
 * Tokens of a shell text. A word is `{ text, dynamic, glob, tilde, groups }`: `text` has the quotes removed,
 * `dynamic` means an expansion the guard cannot evaluate sits outside single quotes, `groups` hold the token
 * lists of its `$(...)`, backtick and `<(...)` parts. Heredocs are read here: `<<` outside quotes, with a
 * delimiter word, takes the body lines up to the closing line off the stream (the rest of the opening line
 * stays). Unterminated quotes and groups run to the end of the input and are reported in `swallowed`.
 * @param {string} src
 * @param {boolean} [bodyOnly] read `src` as the inside of double quotes, for the groups of a heredoc body
 */
function tokenize(src, bodyOnly = false) {
  const swallowed = [];
  let pos = 0;
  let depth = 0;
  let closed = false;

  // A group whose opening is `skip` characters long ("$(" or the "(" of "<(") at pos, read as a command list
  function group(word, skip) {
    const from = pos;
    pos += skip;
    if (++depth > MAX_GROUP_DEPTH) { swallowed.push(src.slice(from)); pos = src.length; depth--; return; }
    const innerFrom = pos;
    const tokens = list(true);
    depth--;
    if (!closed) swallowed.push(src.slice(from));
    word.groups.push({ tokens, text: src.slice(innerFrom, closed ? pos - 1 : pos) });
    word.raws.push(src.slice(from, pos));
    word.text += src.slice(from, pos);
    word.dynamic = true;
  }

  function backtick(word) {
    const from = pos;
    let j = pos + 1;
    while (j < src.length && src[j] !== '`') j += src[j] === '\\' ? 2 : 1;
    const inner = src.slice(pos + 1, Math.min(j, src.length)).replace(/\\([`\\$])/g, '$1');
    if (j >= src.length) swallowed.push(src.slice(from));
    pos = Math.min(j + 1, src.length);
    const sub = tokenize(inner);
    swallowed.push(...sub.swallowed);
    word.groups.push({ tokens: sub.tokens, text: inner });
    word.raws.push(src.slice(from, pos));
    word.text += src.slice(from, pos);
    word.dynamic = true;
  }

  function braceParam(word) {
    const close = src.indexOf('}', pos);
    const to = close < 0 ? src.length : close + 1;
    if (close < 0) swallowed.push(src.slice(pos));
    word.text += src.slice(pos, to);
    word.dynamic = true;
    pos = to;
  }

  // Inside double quotes: `\` escapes only `"\$` and the backtick; groups and parameters are expansions
  function quoted(word, end) {
    while (pos < src.length) {
      const c = src[pos];
      if (c === end) { pos++; return true; }
      if (c === '\\') {
        const next = src[pos + 1];
        if (next === '\n') pos += 2;
        else if (next !== undefined && '"\\$`'.includes(next)) { word.text += next; pos += 2; }
        else { word.text += c; pos++; }
      } else if (c === '$' && src[pos + 1] === '(') group(word, 2);
      else if (c === '$' && src[pos + 1] === '{') braceParam(word);
      else if (c === '`') backtick(word);
      else { if (c === '$') word.dynamic = true; word.text += c; pos++; }
    }
    return false;
  }

  function heredocBody(h) {
    const lines = [];
    while (pos < src.length) {
      const nl = src.indexOf('\n', pos);
      const line = src.slice(pos, nl < 0 ? src.length : nl);
      pos = nl < 0 ? src.length : nl + 1;
      if ((h.strip ? line.replace(/^\t+/, '') : line) === h.delim) { h.closed = true; break; }
      lines.push(line);
    }
    h.body = lines.join('\n');
    if (h.expand) {
      // an unquoted delimiter leaves the body open to `$(...)` and backticks, which run
      const sub = tokenize(h.body, true);
      h.groups = sub.groups;
      swallowed.push(...sub.swallowed);
    }
  }

  // `<<` at pos: the heredoc marker (and its delimiter) goes on the stream, the body is read at the line's end
  function heredocStart(tokens, pending, endWord) {
    let p = pos + 2;
    const strip = src[p] === '-';
    if (strip) p++;
    while (src[p] === ' ' || src[p] === '\t') p++;
    let delim = '';
    let expand = true;
    const q = src[p];
    if (q === "'" || q === '"') {
      const close = src.indexOf(q, p + 1);
      if (close > 0) { delim = src.slice(p + 1, close); expand = false; p = close + 1; }
    } else {
      const m = /^[^\s;&|()<>'"\\$`]+/.exec(src.slice(p, p + 256));
      if (m) { delim = m[0]; p += delim.length; }
    }
    if (!delim || /\n/.test(delim)) {
      tokens.push({ t: 'unknown', why: 'a here-document the guard cannot read' });
      return false;
    }
    endWord();
    const ref = { delim, strip, expand, body: '', closed: false, spaced: /\s/.test(delim), groups: [] };
    tokens.push({ t: 'heredoc', ref });
    pending.push(ref);
    pos = p;
    return true;
  }

  function list(inGroup) {
    const tokens = [];
    const pending = [];
    let word = null;
    let open = 0;
    let ended = false;
    const endWord = () => { if (word) { tokens.push(word); word = null; } };
    const cur = () => word || (word = newWord());
    while (pos < src.length && !ended) {
      const c = src[pos];
      if (c === ' ' || c === '\t' || c === '\r') { endWord(); pos++; }
      else if (c === '\n') {
        endWord(); tokens.push(op(';')); pos++;
        for (const h of pending.splice(0)) heredocBody(h);
      } else if (c === '\\') {
        if (src[pos + 1] === '\n') pos += 2;
        else if (pos + 1 < src.length) { const w = cur(); w.quoted = true; w.text += src[pos + 1]; pos += 2; } else pos++;
      } else if (c === "'") {
        const w = cur();
        w.quoted = true;
        const close = src.indexOf("'", pos + 1);
        if (close < 0) { swallowed.push(src.slice(pos)); w.text += src.slice(pos + 1); pos = src.length; }
        else { w.text += src.slice(pos + 1, close); pos = close + 1; }
      } else if (c === '"') {
        const w = cur();
        w.quoted = true;
        const from = pos++;
        if (!quoted(w, '"')) swallowed.push(src.slice(from));
      } else if (c === '$') {
        const w = cur();
        if (src[pos + 1] === '(') group(w, 2);
        else if (src[pos + 1] === '{') braceParam(w);
        else if (src[pos + 1] === "'" || src[pos + 1] === '"') { w.dynamic = true; pos++; } // $'..' and $".."
        else { w.dynamic = true; w.text += '$'; pos++; }
      } else if (c === '`') backtick(cur());
      else if (c === '#' && !word) { while (pos < src.length && src[pos] !== '\n') pos++; }
      else if (c === ';') { endWord(); tokens.push(op(';')); pos++; }
      else if (c === '|') {
        endWord();
        if (src[pos + 1] === '|') { tokens.push(op('||')); pos += 2; } else { tokens.push(op('|')); pos += src[pos + 1] === '&' ? 2 : 1; }
      } else if (c === '&') {
        if (src[pos + 1] === '&') { endWord(); tokens.push(op('&&')); pos += 2; }
        else if (redirectEnd(word) || src[pos + 1] === '>') { cur().text += '&'; pos++; }
        else { endWord(); tokens.push(op('&')); pos++; }
      } else if (c === '(') {
        if (redirectEnd(word)) group(word, 1);
        else { endWord(); tokens.push({ t: '(' }); open++; pos++; }
      } else if (c === ')') {
        endWord(); pos++;
        if (inGroup && open === 0) ended = true;
        else { tokens.push({ t: ')' }); if (open > 0) open--; }
      } else if (c === '<' && src[pos + 1] === '<') {
        if (src[pos + 2] === '<') { cur().text += '<<<'; pos += 3; }
        else if (!heredocStart(tokens, pending, endWord)) { cur().text += '<<'; pos += 2; }
      } else {
        const w = cur();
        if (c === '~' && w.text === '') w.tilde = true;
        if ('*?[{'.includes(c)) w.glob = true;
        w.text += c;
        pos++;
      }
    }
    endWord();
    closed = ended;
    return tokens;
  }

  if (bodyOnly) {
    const w = newWord();
    quoted(w, null);
    return { tokens: [], swallowed, groups: w.groups };
  }
  return { tokens: list(false), swallowed };
}

module.exports = { tokenize, flattenLines };
