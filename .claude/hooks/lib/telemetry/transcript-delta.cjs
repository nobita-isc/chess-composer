'use strict';

/**
 * transcript-delta.cjs - incremental read of a Claude Code session transcript for usage telemetry.
 * Sync, fail soft, never throws.
 *
 * Rules:
 * - one assistant line per content block, all lines of a message share `message.id` and `usage`:
 *   one usage entry per id
 * - lines copied by `--fork-session` carry `requestSessionId` != `sessionId`: skipped
 * - subagent turns and tools live only in `<transcript minus .jsonl>/subagents/agent-*.jsonl`, those of agents a workflow
 *   started in `subagents/workflows/<run>/agent-*.jsonl`
 * - the offset of each file advances only to the end of the last complete line
 * - the task text of each Agent/Task call (`agentTasks`, once per call id): transcript-agent-tasks.cjs
 * - skill starts and their trigger (slash, model, skill, subagent): transcript-skill-starts.cjs; its per-thread state
 *   is returned as `skillState` and goes back in with the offsets
 * - the context structure of each prompt (`promptContexts`, main thread only): transcript-context.cjs; its state is
 *   returned as `contextState`. Large `api-request-blob` lines are skipped unparsed.
 * - request facts of each usage row (prompt, thread, query source, effort, skill, thinking time): transcript-request-facts.cjs
 * - human signals: `rejected` on a tool row (refused or stopped at a permission prompt), `prompt_id` on a tool row, and interrupt counts
 *   per main-thread prompt (`promptSignals`): transcript-human-signals.cjs. Only booleans and counts are kept, never text.
 * @module transcript-delta
 */

const fs = require('fs');
const path = require('path');
const { createSkillTracker, subagentThread } = require('./transcript-skill-starts.cjs');
const { createContextTracker } = require('./transcript-context.cjs');
const { createRequestFacts } = require('./transcript-request-facts.cjs');
const { isSyntheticLine } = require('./transcript-prompt-line.cjs');
const { readLines, MAX_READ_BYTES } = require('./transcript-read-lines.cjs');
const { isRejection, isInterrupt, createInterruptCounter } = require('./transcript-human-signals.cjs');

const MAIN = 'main';
const MAX_PR_LINKS = 20;
// Tool calls whose result has not been read yet are kept in session state so a later step can still match them: id -> tool name,
// or id -> { tool, pr: 1 } for a Bash call whose command creates a pull request (the command text itself is never kept)
const MAX_PENDING_TOOLS = 200;
const BLOB_LINE = '{"type":"api-request-blob"';
// A GitHub pull request lives under owner/repo; a GitLab merge request under group[/subgroup...]/project (up to 5 levels), with an optional `-/`
const PR_CREATE = /\b(?:gh\s+pr\s+(?:create|new)|glab\s+mr\s+(?:create|new)|hub\s+pull-request)\b/;
const PR_URL = /https:\/\/([A-Za-z0-9.-]+)\/(?:([\w.-]+\/[\w.-]+)\/(?:-\/)?(pull)|((?:(?!-\/)[\w.-]+\/){1,5}(?!-\/)[\w.-]+)\/(?:-\/)?(merge_requests))\/(\d+)(?![\w])/g;

/** Saved pending tool calls (id -> name, or id -> { tool, pr: 1 }) as a Map, bounded and checked. */
function loadPendingTools(saved) {
  const map = new Map();
  const entries = saved && typeof saved === 'object' && !Array.isArray(saved) ? Object.entries(saved) : [];
  for (const [id, value] of entries.slice(-MAX_PENDING_TOOLS)) {
    if (id.length > 128) continue;
    if (typeof value === 'string' && value) map.set(id, value.slice(0, 64));
    else if (value && typeof value === 'object' && !Array.isArray(value) && typeof value.tool === 'string' && value.tool && value.pr === 1) map.set(id, { tool: value.tool.slice(0, 64), pr: 1 });
  }
  return map;
}

const pendingName = (e) => (typeof e === 'string' ? e : e.tool);

/** Pending tool calls to save: the newest MAX_PENDING_TOOLS, oldest dropped. */
const pendingToolState = (map) => Object.fromEntries([...map].slice(-MAX_PENDING_TOOLS));

const count = (value) => (Number.isInteger(value) && value >= 0 ? value : 0);

function resultText(content) {
  if (typeof content === 'string') return content;
  if (!Array.isArray(content)) return '';
  return content.map((c) => (c && typeof c.text === 'string' ? c.text : '')).join('\n');
}

/** `thinking_tokens` only when Claude Code writes it, so an absent value is not read as zero. */
function thinking(u) {
  const t = u.output_tokens_details && u.output_tokens_details.thinking_tokens;
  return Number.isInteger(t) && t >= 0 ? { thinking_tokens: t } : {};
}

/** Per-request facts (prompt, thread, query source, effort, skill, thinking time); never throws. */
function requestFacts(entry, acc) {
  try { return acc.requests.facts(entry, acc.thread, acc.usage.get(entry.message.id)); } catch { return {}; }
}

/** Fold one parsed line into the accumulator. */
function applyEntry(entry, acc) {
  if (!entry || typeof entry !== 'object') return;
  if (entry.requestSessionId && entry.sessionId && entry.requestSessionId !== entry.sessionId) return;
  if (typeof entry.version === 'string' && entry.version) acc.version = entry.version;
  // an error line Claude Code wrote itself is not a model request: no usage row, request fact, answer or tool call
  if (isSyntheticLine(entry)) return;
  try { acc.skills.onEntry(entry, acc.thread); } catch { /* skill starts are best effort */ }
  try { acc.requests.onEntry(entry, acc.thread); } catch { /* request facts are best effort */ }
  // an interrupt line counts as a prompt line, so the tracker already names the interrupted prompt for it
  if (!acc.thread.subagent && isInterrupt(entry)) try { acc.interrupts.add(acc.requests.promptOf(acc.thread)); } catch { /* interrupt counts are best effort */ }
  if (!acc.thread.subagent) try { acc.context.observe(entry); } catch { /* context structure is best effort */ }
  const message = entry.message;
  const content = message && Array.isArray(message.content) ? message.content : [];
  if (entry.type === 'assistant' && message && typeof message.id === 'string' && message.id) {
    const u = message.usage;
    if (u && typeof u === 'object') {
      acc.usage.set(message.id, {
        message_id: message.id,
        model: typeof message.model === 'string' ? message.model : '',
        input_tokens: count(u.input_tokens),
        output_tokens: count(u.output_tokens),
        cache_creation_input_tokens: count(u.cache_creation_input_tokens),
        cache_read_input_tokens: count(u.cache_read_input_tokens),
        ...thinking(u),
        ...requestFacts(entry, acc),
      });
    } else if (!acc.usage.has(message.id)) {
      acc.partial = true;
    }
  }
  for (const block of content) {
    if (!block || typeof block !== 'object') continue;
    if (entry.type === 'assistant' && block.type === 'tool_use' && block.id && typeof block.name === 'string' && block.name) {
      const tool = { tool_use_id: String(block.id), tool: block.name, is_error: false };
      const input = block.input && typeof block.input === 'object' ? block.input : {};
      if (block.name === 'Skill' && typeof input.skill === 'string' && input.skill) tool.skill = input.skill;
      if ((block.name === 'Agent' || block.name === 'Task') && typeof input.subagent_type === 'string' && input.subagent_type) tool.subagent_type = input.subagent_type;
      if (!acc.tools.has(tool.tool_use_id)) {
        let prompt = null;
        try { prompt = acc.requests.promptOf(acc.thread); } catch { /* the prompt of a tool call is best effort */ }
        if (prompt) tool.prompt_id = prompt;
        acc.tools.set(tool.tool_use_id, tool);
        // the mark stays in the pending state; the emitted tool row never carries it
        const creates = block.name === 'Bash' && typeof input.command === 'string' && PR_CREATE.test(input.command);
        acc.pendingTools.set(tool.tool_use_id, creates ? { tool: tool.tool, pr: 1 } : tool.tool);
      }
    } else if (entry.type === 'user' && block.type === 'tool_result' && block.tool_use_id) {
      const id = String(block.tool_use_id);
      let tool = acc.tools.get(id);
      const pending = acc.pendingTools.get(id);
      // the call was read in an earlier step: its row is out already, and one more row with the error is merged by id (any error wins)
      if (!tool && pending !== undefined) tool = { tool_use_id: id, tool: pendingName(pending), is_error: false, late: true };
      if (!tool) continue;
      acc.pendingTools.delete(id);
      if (block.is_error === true) tool.is_error = true;
      if (isRejection(block.content)) tool.rejected = true;
      if (tool.late && (tool.is_error || tool.rejected)) acc.tools.set(id, { tool_use_id: id, tool: tool.tool, is_error: tool.is_error, ...(tool.rejected ? { rejected: true } : {}) });
      if (tool.tool === 'Bash' && pending !== undefined && typeof pending === 'object') collectPrLinks(resultText(block.content), acc);
    }
  }
}

/** Only URLs rebuilt from a parsed match are kept. */
function collectPrLinks(text, acc) {
  for (const m of text.matchAll(PR_URL)) {
    if (acc.prLinks.size >= MAX_PR_LINKS) return;
    acc.prLinks.add(`https://${m[1].toLowerCase()}/${m[2] || m[4]}/${m[3] || m[5]}/${m[6]}`);
  }
}

/** Parse one file's new lines into `acc`; returns the new offset or null when unreadable. */
function readFile(file, offset, acc) {
  // every file of one step draws on the same byte budget; what does not fit is read by a later step
  const got = readLines(file, offset, Math.max(1, Math.min(acc.maxBytes, acc.budget)));
  if (!got) return null;
  acc.budget -= got.bytes;
  if (got.more) acc.more = true;
  let valid = 0;
  let invalid = 0;
  for (const line of got.lines) {
    if (line.startsWith(BLOB_LINE)) { valid += 1; continue; }
    let entry;
    try { entry = JSON.parse(line); } catch { invalid += 1; continue; }
    valid += 1;
    applyEntry(entry, acc);
  }
  acc.valid += valid;
  acc.invalid += invalid;
  return got.offset;
}

/** A file that exists but could not be opened leaves its bytes unread: the next step reads on (`more`). */
function unreadBytes(file, offset, acc) {
  try { if (fs.statSync(file).size > offset) acc.more = true; } catch { /* no such file: nothing to read */ }
}

function listFolder(dir) {
  try { return fs.readdirSync(dir).sort(); } catch { return null; }
}

/** False only when the file is gone: a file in a folder that cannot be entered right now still exists. */
function stillThere(file) {
  try { fs.statSync(file); return true; } catch (e) { return !['ENOENT', 'ENOTDIR'].includes(e && e.code); }
}

const subagentFolder = (transcriptPath) => path.join(transcriptPath.replace(/\.jsonl$/, ''), 'subagents');

/**
 * The subagent transcripts of a session, those of workflow agents last. `key` is the path below `subagents`, with `/` on every system.
 * @returns {Array<{ key: string, file: string }>|null} null when the folder cannot be listed
 */
function subagentFiles(transcriptPath) {
  const dir = subagentFolder(transcriptPath);
  const names = listFolder(dir);
  if (!names) return null;
  const agentsIn = (list, prefix = '') => (list || []).filter((n) => /^agent-.+\.jsonl$/.test(n)).map((n) => prefix + n);
  const keys = agentsIn(names);
  if (names.includes('workflows')) {
    for (const run of listFolder(path.join(dir, 'workflows')) || []) keys.push(...agentsIn(listFolder(path.join(dir, 'workflows', run)), `workflows/${run}/`));
  }
  return keys.map((key) => ({ key, file: path.join(dir, key) }));
}

/**
 * Read what was appended to a transcript and its subagent files since `offsets`.
 * @param {string} transcriptPath main transcript (`.jsonl`)
 * @param {Record<string, number>} [offsets] per file: `main` and one entry per subagent file (`key` of subagentFiles)
 * @param {{ skillState?: object, contextState?: object, requestState?: object, toolState?: object, projectDir?: string, maxReadBytes?: number, maxTotalBytes?: number }} [opts] `skillState` as returned by the previous read;
 *   `projectDir` locates `.claude/skills` to tell a skill from a built-in slash command
 * @returns {{ usage: object[], tools: object[], promptSignals: Array<{ prompt_id: string, interrupts: number }>, skillStarts: object[], agentTasks: object[], skillState: object, promptContexts: object[], contextState: object, requestState: object, toolState: object, prLinks: string[], version: string|null,
 *   status: 'ok'|'partial'|'unavailable', offsets: Record<string, number>, tail: boolean, more: boolean }}
 *   usage: one entry per message id; tools: one per tool_use id; skillStarts: one per start id; `tail` true when a partial line is left;
 *   `more` true when the byte caps left part of a file unread (the next call reads on; status stays 'ok', since nothing is lost); `maxTotalBytes` caps all files of one step together
 */
function readTranscriptDelta(transcriptPath, offsets = {}, opts = {}) {
  const next = { ...(offsets && typeof offsets === 'object' ? offsets : {}) };
  const requests = createRequestFacts(opts && opts.requestState);
  const skills = createSkillTracker(opts && opts.skillState, { projectDir: opts && opts.projectDir, requestPrompt: requests.promptOf });
  const context = createContextTracker(opts && opts.contextState);
  const acc = { more: false, budget: opts && Number.isInteger(opts.maxTotalBytes) && opts.maxTotalBytes > 0 ? opts.maxTotalBytes : Infinity, usage: new Map(), tools: new Map(), pendingTools: loadPendingTools(opts && opts.toolState), prLinks: new Set(), version: null, partial: false, valid: 0, invalid: 0,
    maxBytes: opts && Number.isInteger(opts.maxReadBytes) && opts.maxReadBytes > 0 ? opts.maxReadBytes : MAX_READ_BYTES, skills, context, requests, interrupts: createInterruptCounter(), thread: { key: MAIN, subagent: false } };
  const out = (status, tail = false) => (skills.settle(acc.more), {
    usage: [...acc.usage.values()], tools: [...acc.tools.values()], promptSignals: acc.interrupts.entries(), skillStarts: skills.starts(), agentTasks: skills.tasks(), skillState: skills.state(),
    promptContexts: context.prompts(), contextState: context.state(), requestState: acc.requests.state(), toolState: pendingToolState(acc.pendingTools),
    prLinks: [...acc.prLinks], version: acc.version, status, offsets: next, tail, more: acc.more,
  });
  try {
    if (typeof transcriptPath !== 'string' || !transcriptPath) return out('unavailable');
    const mainOffset = readFile(transcriptPath, count(next[MAIN]), acc);
    if (mainOffset === null) { unreadBytes(transcriptPath, count(next[MAIN]), acc); return out('unavailable'); }
    next[MAIN] = mainOffset;
    // A main slice that stopped before the end leaves Agent and Skill spawn lines unread: the subagent files wait until main
    // has caught up, or their starts would lose the prompt and parent skill the spawn line gives them
    const waitForMain = acc.more;
    let tail = false;
    try { tail = fs.statSync(transcriptPath).size > mainOffset; } catch { /* gone */ }
    const agents = subagentFiles(transcriptPath);
    // Offsets of agent files that are gone do not stay in the saved state forever (only when the folder could be listed)
    if (agents) {
      const listed = new Set(agents.map((a) => a.key));
      for (const key of Object.keys(next)) if (key !== MAIN && !listed.has(key) && !stillThere(path.join(subagentFolder(transcriptPath), key))) delete next[key];
    }
    for (const { key, file } of waitForMain ? [] : agents || []) {
      // a finished agent file whose size equals the saved offset has nothing new: one stat instead of open, fstat and read
      try { if (next[key] !== undefined && fs.statSync(file).size === next[key]) continue; } catch { /* read it below */ }
      if (acc.budget <= 0) { acc.more = true; break; }
      acc.thread = subagentThread(key, file, skills.spawns, skills.spawnPrompts);
      const sub = readFile(file, count(next[key]), acc);
      if (sub === null) { acc.partial = true; unreadBytes(file, count(next[key]), acc); }
      else next[key] = sub;
    }
    if (acc.invalid > 0 && acc.valid === 0) return out('unavailable', tail);
    return out(acc.partial || acc.invalid > 0 ? 'partial' : 'ok', tail);
  } catch {
    return out('unavailable');
  }
}

module.exports = { readTranscriptDelta, subagentFiles };
