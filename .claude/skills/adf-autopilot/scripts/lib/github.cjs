'use strict';

/**
 * Questions as GitHub issues, and the answers of the people named in `githubLogin` in their comments. The only place that calls `gh`.
 * An answer approves something, and `gh` runs with a person's own login, so a comment counts only when it is provably theirs:
 * written by one of those logins, edited by nobody but its author, and not one of ours (recorded id or mark).
 */

const { execFileSync } = require('child_process');
const { createHash } = require('crypto');
const { originUrl, parseRemoteUrl } = require('../../../../hooks/lib/git-remote-url.cjs');
const { maskText } = require('../../../../hooks/lib/secret-patterns.cjs');
const { issueTitle, issueBody, namedIn, forGitHub } = require('./message.cjs');

/** An interface: people and other tools find the questions by it. Never rename it. (Before 1.51.0: needs-confirm.) */
const LABEL = 'adf-autopilot-questions';
const MARK = '<!-- adf-autopilot -->';
const markOf = (uid) => `<!-- adf-autopilot:${uid} -->`;
/** Ties an issue to the person whose comment starts its release or deploy, and to the commit and text they read there. */
const deployMark = (login, { commit, deploy }) => `<!-- adf-autopilot-deploy: ${login.toLowerCase()} ${createHash('sha256').update(`${commit}\n${deploy}`).digest('hex')} -->`;
/** In the comment that says it starts. The issue approves nothing after that, in whatever checkout has a copy of the queue. */
const STARTED = '<!-- adf-autopilot-started -->';
const phraseOf = (item) => `approve ${item.id}`;
const isMarked = (body) => /<!-- adf-autopilot(:[\w-]+)? -->/.test(body);
const TIMEOUT_MS = 15000;

/** @returns {string} what `gh` printed; throws when it fails or does not answer in time */
function runGh(args, input) {
  return execFileSync('gh', args, {
    encoding: 'utf8', input, timeout: TIMEOUT_MS, maxBuffer: 32 * 1024 * 1024, windowsHide: true,
    stdio: [input === undefined ? 'ignore' : 'pipe', 'pipe', 'pipe'], env: { ...process.env, GH_PROMPT_DISABLED: '1', GH_NO_UPDATE_NOTIFIER: '1' },
  });
}

/** One line on why a call failed. */
function reasonOf(e) {
  if (e.code === 'ENOENT') return 'gh is not installed';
  if (e.code === 'ETIMEDOUT') return 'GitHub did not answer in time';
  return maskText(String(e.stderr || e.message).trim().split('\n')[0], { entropy: false }).text;
}

const api = (gh, host, args, body) => gh(['api', '--hostname', host, ...args, ...(body ? ['--input', '-'] : [])], body && JSON.stringify(body));

/** The project's own `origin`. `gh` would pick the parent repository of a fork. */
function repoOfOrigin(root) {
  const parsed = parseRemoteUrl(originUrl(root) || '');
  if (!parsed || parsed.path.split('/').length !== 2) throw new Error('origin is not a GitHub repository');
  return { host: parsed.host, repo: parsed.path };
}

/** Can GitHub assign an issue to this login? */
function isAssignable(gh, host, repo, login) {
  try { api(gh, host, [`repos/${repo}/assignees/${login}`]); return true; } catch (e) {
    if (/HTTP 404/.test(String(e.stderr))) return false;
    throw e;
  }
}

/**
 * Checks the repository once per run and makes the label.
 * @returns {{ host: string, repo: string, me: string, assignees: string[], unassignable: string[] }}
 */
function prepare(gh, { host, repo }, logins) {
  const { visibility } = JSON.parse(api(gh, host, [`repos/${repo}`]));
  if (!['private', 'internal'].includes(visibility)) throw new Error(`${repo} is public: questions are not posted there`);
  const me = JSON.parse(api(gh, host, ['user'])).login;
  try { api(gh, host, [`repos/${repo}/labels/${LABEL}`]); } catch {
    try { api(gh, host, [`repos/${repo}/labels`], { name: LABEL, color: 'D93F0B', description: 'Question of adf-autopilot: answer in a comment. Used by the tool, do not rename' }); } catch { /* without the right to make labels the issue has none */ }
  }
  const assignees = logins.filter((l) => isAssignable(gh, host, repo, l));
  return { host, repo, me, assignees, unassignable: logins.filter((l) => !assignees.includes(l)) };
}

/** The issue of a question, null for a settled one that has none. One left by a run that stopped before it could record it is found by the item's uid. */
function createIssue(gh, { host, repo, me, assignees }, item, { language, logins, deployLogin, warn }) {
  const found = api(gh, host, ['--paginate', `repos/${repo}/issues?state=open&per_page=100&creator=${me}`,
    '--jq', `.[] | select((.body // "") | contains("${markOf(item.uid)}")) | {number, html_url, title, body}`]).trim().split('\n')[0];
  if (!found && item.status !== 'open') return null;
  const approver = item.deploy && deployLogin ? deployLogin : '';
  const marks = [markOf(item.uid), ...(approver ? [deployMark(approver, item)] : [])].join('\n');
  const made = JSON.parse(found || api(gh, host, [`repos/${repo}/issues`],
    { title: issueTitle(item), body: `${marks}\n${issueBody(item, { language, logins, approver })}`, labels: [LABEL], assignees }));
  if (!found) { // GitHub drops both without an error when the account may not set them
    const has = (list, key, value) => (list || []).some((x) => x[key].toLowerCase() === value.toLowerCase());
    const lost = [...assignees.filter((l) => !has(made.assignees, 'login', l)), ...(has(made.labels, 'name', LABEL) ? [] : [`the label ${LABEL}`])];
    if (lost.length) warn(`GitHub left out ${lost.join(', ')}: a search by label or assignee does not find this issue`);
  }
  const takesWords = approver && String(made.body).includes(deployMark(approver, item)); // one found again may be from before deployLogin was set
  return { host, repo, number: made.number, url: made.html_url, title: made.title, ...(takesWords ? { approver } : {}) };
}

const QUERY = `query($o:String!,$r:String!,$n:Int!){repository(owner:$o,name:$r){visibility issue(number:$n){state title body lastEditedAt editor{login}
comments(last:100){totalCount nodes{databaseId createdAt lastEditedAt body url author{__typename login} editor{login}}}
timelineItems(last:1,itemTypes:[COMMENT_DELETED_EVENT,CLOSED_EVENT,REOPENED_EVENT,RENAMED_TITLE_EVENT]){nodes{
...on CommentDeletedEvent{createdAt} ...on ClosedEvent{createdAt} ...on ReopenedEvent{createdAt} ...on RenamedTitleEvent{createdAt}}}}}}`;

/** What another try does not change. */
const lasting = (why) => Object.assign(new Error(why), { isLasting: true });

/** The issue as it is now. Throws unless it is the item's own, in a repository that is not public. */
function readIssue(gh, item) {
  const { host, repo, number } = item.issue;
  const [o, r] = repo.split('/');
  let answer;
  try { answer = api(gh, host, ['graphql', '-f', `query=${QUERY}`, '-f', `o=${o}`, '-f', `r=${r}`, '-F', `n=${number}`]); } catch (e) {
    throw /Could not resolve to an Issue/.test(String(e.stderr)) ? lasting('GitHub has no such issue any more') : e;
  }
  const { visibility, issue } = JSON.parse(answer).data.repository;
  if (!['PRIVATE', 'INTERNAL'].includes(visibility)) throw lasting(`${repo} is public now`);
  if (!issue.body.includes(markOf(item.uid))) throw lasting('this issue no longer holds the mark of the question');
  return issue;
}

const isSame = (who, login) => String(who?.login).toLowerCase() === String(login).toLowerCase();
const ANEW = 'Say once with comment that it takes the words again';

/**
 * Does the issue approve the release or deploy of its question? It does while its last comment, by whomever, is the phrase by the person it
 * names, and nothing changed: neither what the question asks for nor, since that comment, anything there. So no comment has to be weighed.
 * @param {string|null} login `deployLogin`
 * @returns {{ by?: { login: string, at: string, url: string }, why?: string }}
 */
function approvalOf(issue, item, login) {
  const comments = issue.comments.nodes;
  const last = comments.at(-1);
  const isSince = (at) => Boolean(at) && Date.parse(at) >= Date.parse(last.createdAt);
  const no = (why) => ({ why });
  if (!login) return no('deployLogin names nobody, so it is approved in Claude Code only');
  if (issue.body.split(/\r?\n/)[1] !== deployMark(login, item)) return no(`its issue names somebody else than ${login}, nobody, or another commit or text. Settle it with done and ask again`);
  if (issue.editor || issue.lastEditedAt || issue.title !== item.issue.title) return no('the question was changed on GitHub. Settle it with done and ask again');
  if (issue.state !== 'OPEN') return no('the issue is closed. Settle it with done, and ask again only when a comment there wants it');
  if (issue.comments.totalCount > comments.length) return no('the issue has more comments than can be checked. Settle it with done and ask again');
  if (comments.some((c) => c.body.includes(STARTED))) return no('it was started before, maybe from another checkout. Leave it alone');
  if (!last || !isSame(last.author, login) || last.author.__typename !== 'User' || last.body.trim().toLowerCase() !== phraseOf(item).toLowerCase()) return no(`the last comment is not "${phraseOf(item)}", nothing else in it, by ${login}. Answer a question or an objection. To a yes in other words, say once with comment that it takes these`);
  if (last.editor || comments.some((c) => isSince(c.lastEditedAt))) return no(`a comment was edited since the approval. ${ANEW}`);
  if (issue.timelineItems.nodes.some((e) => !(Date.parse(e?.createdAt) < Date.parse(last.createdAt)))) return no(`a comment was deleted, or the issue closed, reopened or renamed, since the approval. ${ANEW}`);
  return { by: { login: last.author.login, at: last.createdAt, url: last.url } };
}

const readApproval = (gh, item, login) => approvalOf(readIssue(gh, item), item, login);

/**
 * @param {string[]} configured who may answer; only those the question names count
 * @param {string|null} deployLogin who of them may approve a release or deploy
 * @returns {{ state: string, logins: string[], approval: object|null, entries: Array<{ kind: 'answer'|'asked'|'ignored', key?: string, login?: string, at?: string, url?: string, text?: string, why?: string }> }}
 * oldest first by last edit; `key` changes when the text was edited, so an edited reply is a new one. When the question itself was changed by somebody else, one `ignored` entry and nothing more
 */
function readAnswers(gh, item, configured, deployLogin) {
  const issue = readIssue(gh, item);
  const approval = item.deploy ? approvalOf(issue, item, deployLogin) : null;
  const logins = namedIn(issue.body, configured);
  const editedByOther = (x, login) => (x.editor || x.lastEditedAt) && !isSame(x.editor, login); // an editor GitHub no longer knows is null
  // with several people any edit counts: one could change what another approved
  const changed = configured.length > 1 ? issue.editor || issue.lastEditedAt : editedByOther(issue, configured[0]);
  if (changed || issue.title !== item.issue.title) return { state: issue.state, logins, approval, entries: [{ kind: 'ignored', why: 'the question was changed on GitHub: no answer there counts. Settle it with done, then ask again' }] };
  const entries = issue.comments.nodes.map((c) => {
    const base = { key: `${c.databaseId}@${c.lastEditedAt || ''}`, at: c.lastEditedAt || c.createdAt, url: c.url };
    const ignored = (why) => ({ ...base, kind: 'ignored', why: `${c.url}: ${why}` });
    if ((item.our_comments || []).includes(c.databaseId)) return { ...base, kind: 'asked', text: c.body.replace(MARK, '').replace(STARTED, '').trim() };
    const login = logins.find((l) => isSame(c.author, l));
    if (!login && configured.some((l) => isSame(c.author, l))) return ignored(`the question does not name ${c.author.login}, who was added later. Settle it with done and ask again if they should answer`);
    if (!login || c.author.__typename !== 'User') return ignored(`not written by ${logins.join(' or ')}`);
    if (editedByOther(c, login)) return { ...ignored('edited by somebody else'), overwrote: login };
    if (isMarked(c.body)) return ignored('written by an agent');
    return { ...base, kind: 'answer', login, text: c.body.trim() };
  });
  // The overwritten text may have withdrawn an earlier answer, so that one does not count any more either.
  for (const lost of entries.filter((e) => e.overwrote)) {
    for (const e of entries) {
      if (e.kind === 'answer' && e.login === lost.overwrote && Date.parse(e.at) <= Date.parse(lost.at)) Object.assign(e, { kind: 'ignored', why: `${e.url}: somebody else edited a comment of ${e.login} since; only a newer answer of theirs counts` });
    }
  }
  return { state: issue.state, logins, approval, entries: entries.sort((a, b) => Date.parse(a.at) - Date.parse(b.at)) };
}

/** @returns {number} the id of the new comment */
function comment(gh, item, text, mark = '') {
  readIssue(gh, item);
  const { host, repo, number } = item.issue;
  return JSON.parse(api(gh, host, [`repos/${repo}/issues/${number}/comments`], { body: `${MARK}${mark}\n${forGitHub(text)}` })).id;
}
const commentStart = (gh, item, text) => comment(gh, item, text, STARTED);

function close(gh, item, text) {
  const { state } = readIssue(gh, item);
  comment(gh, item, text);
  if (state === 'CLOSED') return; // the person answered with "Close with comment"
  const { host, repo, number } = item.issue;
  api(gh, host, ['--method', 'PATCH', `repos/${repo}/issues/${number}`], { state: 'closed' });
}

module.exports = { runGh, reasonOf, repoOfOrigin, prepare, createIssue, readAnswers, readApproval, comment, commentStart, close, MARK, markOf };
