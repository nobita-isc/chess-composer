'use strict';

/** Questions only the person can answer (Q-001, ...) and one-way messages; kept until sent, repeated once when unanswered. */

const { randomUUID } = require('crypto');
const { files, readJson, update } = require('./store.cjs');
const { checkText, checkLink, checkSize, render } = require('./message.cjs');

const HOUR_MS = 3600 * 1000;
const CLAIM_MS = 60 * 1000; // longer than the send timeout; a claim older than this belongs to a process that died
const FILING_MS = 5 * 60 * 1000; // the same for making an issue, which takes several calls
const empty = () => ({ next: 1, nextMessage: 1, items: [] });
const isOpen = (i) => i.kind === 'question' && i.status === 'open';
const iso = (ms) => new Date(ms).toISOString();
/** A started release or deploy waits for its result, not for the person. */
const isAsking = (i) => isOpen(i) && !i.started_at;

const readQueue = (root) => ({ ...empty(), ...readJson(files(root).queue, {}) });
const change = (root, fn) => update(root, 'queue', empty(), (q) => fn(Object.assign(q, { ...empty(), ...q })));

/**
 * @param {object} fields a question that asks for a release or deploy has both `commit`, the full id of what goes out, and `deploy`: where, what runs there now, how it is undone
 * @returns {{ item: object, isNew: boolean }} an open question with the same title is returned instead of a second one
 */
function addQuestion(root, fields, { now, ctx }) {
  const text = {};
  for (const key of ['title', 'need', 'deploy', 'why', 'recommend', 'blocks']) text[key] = fields[key] ? checkText(key, fields[key].trim()) : '';
  if (!text.title || !text.need) throw new Error('add needs a title and a need');
  text.commit = (fields.commit || '').trim().toLowerCase();
  if (text.commit || text.deploy) {
    if (!text.deploy || !/^([\da-f]{40}|[\da-f]{64})$/.test(text.commit)) throw new Error('a release or deploy needs commit, the full id of what goes out, and deploy: where, what runs there now, how it is undone');
  }
  checkSize(text);
  const link = fields.link ? checkLink(fields.link) : '';
  return change(root, (q) => {
    const same = q.items.find((i) => isOpen(i) && i.title === text.title);
    if (same && ['commit', 'deploy'].some((key) => (same[key] || '') !== text[key])) throw new Error(`${same.id} is open with this title and another commit or deploy: settle it with done, then add this one`);
    if (same) return { item: same, isNew: false };
    const item = { id: `Q-${String(q.next).padStart(3, '0')}`, kind: 'question', status: 'open', created_at: iso(now), ...text, link, ctx };
    q.next += 1;
    q.items.push(item);
    return { item, isNew: true };
  });
}

/**
 * @param {'note'|'daily'} kind
 * @param {{ keep: boolean }} opts keep: false (no webhook) records it as done, so old messages do not pile up and go out together later
 */
function addMessage(root, kind, text, { now, ctx, link = '', keep = true }) {
  if (!text || !text.trim()) throw new Error(`${kind} needs a text`);
  checkText(kind, text);
  if (link) checkLink(link);
  return change(root, (q) => {
    if (kind === 'daily') q.items = q.items.filter((i) => i.kind !== 'daily' || i.status !== 'open'); // a newer summary replaces an unsent one
    const item = { id: `${kind}-${q.nextMessage}`, kind, status: keep ? 'open' : 'done', created_at: iso(now), text: text.trim(), link, ctx };
    q.nextMessage += 1;
    q.items.push(item);
    return item;
  });
}

/** @returns {object} the question whose release or deploy can still start; throws for any other */
function startable(item, id) {
  if (!item || !isOpen(item) || !item.deploy) throw new Error(`${id} is no open question about a release or deploy`);
  if (item.started_at) throw new Error(`${id} was started ${item.started_at}, and never starts twice: list says what to do with it`);
  return item;
}

/** Takes the one attempt a release or deploy has. It stays taken when the process dies. Nothing begins before sayGo. */
const claimStart = (root, id, { now, session }) => patchItem(root, id, (i) => { Object.assign(startable(i, id), { started_at: iso(now), started_by: session }); });
const releaseStart = (root, id) => patchItem(root, id, (i) => { delete i.started_at; delete i.started_by; });
/** Between the claim and the go. Afterwards nobody says go any more, so one without `go_at` never began. */
const isStarting = (item, now) => isFresh(item.started_at, now, CLAIM_MS);
/** @returns {boolean} whether it may begin: not when the question was settled meanwhile, or the process slept and what it read of the issue is old */
const sayGo = (root, id, now) => Boolean(patchItem(root, id, (i) => { if (isOpen(i) && isStarting(i, now)) i.go_at = iso(now); }).go_at);

/** Our own comment in the issue: no answer, and it replies to those shown before. */
const recordComment = (root, id, comment) => patchItem(root, id, (i) => { i.our_comments = [...(i.our_comments || []), comment]; i.replied = i.seen || []; });

function markDone(root, id, now) {
  return change(root, (q) => {
    const item = q.items.find((i) => i.kind === 'question' && i.id === id);
    if (!item) throw new Error(`no item ${id}`);
    if (item.status === 'open') Object.assign(item, { status: 'done', done_at: iso(now) });
    return item;
  });
}

/** Is this claim still held? One dated in the future (the clock was set back) is not. */
function isFresh(at, now, ms) {
  const age = now - Date.parse(at);
  return age >= 0 && age < ms;
}
const isClaimed = (item, now) => isFresh(item.sending_at, now, CLAIM_MS);
const isFiling = (item, now) => isFresh(item.filing_at, now, FILING_MS);

/** Changes one item under the lock; `fn` gets the item as it is by then. */
const patchItem = (root, id, fn) => change(root, (q) => {
  const item = q.items.find((i) => i.kind === 'question' && i.id === id);
  if (!item) throw new Error(`no item ${id}`);
  fn(item);
  return item;
});

/**
 * Gives every open question without an issue one, looks for the issue of a settled question whose filing never ended (to close it), and stops at the first failure so that a GitHub that hangs does not hold back the messages.
 * After a timeout the claim stays until it expires: the issue may exist, and the list to find it in needs a moment.
 * @param {{ now: () => number, create: (item: object) => object }} deps `create` returns the issue, for a settled question the one that exists or null; an error with `mayExist` is a timeout
 * @returns {{ filed: object[], tried: string[], error: Error|null }} `filed` items carry their `status`: one answered meanwhile is done and its issue has to be closed
 */
function fileIssues(root, { now, create }) {
  const filed = [];
  const tried = [];
  for (;;) {
    const claimed = change(root, (q) => {
      const item = q.items.find((i) => i.kind === 'question' && !i.issue && !isFiling(i, now()) && (isAsking(i) || i.filing_at));
      if (!item) return null;
      item.uid = item.uid || randomUUID();
      item.filing_at = iso(now());
      return { ...item };
    });
    if (!claimed) return { filed, tried, error: null };
    tried.push(claimed.id);
    let issue;
    try { issue = create(claimed); } catch (error) {
      if (!error.mayExist) patchItem(root, claimed.id, (i) => { delete i.filing_at; });
      return { filed, tried, error };
    }
    const item = patchItem(root, claimed.id, (i) => { if (issue) i.issue = issue; delete i.filing_at; });
    if (issue) filed.push({ ...item });
  }
}

function isWaiting(item, now, remindHours) {
  if (item.status !== 'open' || item.started_at) return false;
  if (!item.sent_at) return true;
  return item.kind === 'question' && remindHours !== null && !item.reminded_at && now - Date.parse(item.sent_at) >= remindHours * HOUR_MS;
}

/**
 * Sends what waits, one item at a time: claim under the lock, send without it, then record the result on the queue as it is by then.
 * At least once: when the reply is lost or the process dies after sending, the item goes out again.
 * @param {{ now: () => number, send: ((text: string) => Promise<string>)|null, config: object, filedHere?: string[] }} deps `send` is null without a webhook;
 * a question whose issue another process is making is left to that process, those in `filedHere` are ours
 * @returns {Promise<Array<{ id: string, reminder: boolean, result: string }>>}
 */
async function flush(root, { now, send, config, filedHere = [] }) {
  const results = [];
  const tried = new Set();
  if (!send) return readQueue(root).items.filter((i) => isWaiting(i, now(), config.remindHours)).map((i) => ({ id: i.id, reminder: Boolean(i.sent_at), result: 'not sent (no webhook)' }));
  for (;;) {
    const claim = change(root, (q) => {
      const item = q.items.find((i) => !tried.has(i.id) && isWaiting(i, now(), config.remindHours) && !isClaimed(i, now()) && (filedHere.includes(i.id) || !isFiling(i, now())));
      if (!item) return null;
      item.sending_at = iso(now());
      return { item: { ...item }, open: q.items.filter(isAsking).map(({ id, title, issue }) => ({ id, title, url: issue?.url })) };
    });
    if (!claim) return results;
    const { id, sent_at: before } = claim.item;
    tried.add(id);
    let result = 'failed';
    try { result = await send(render(claim.item, { open: claim.open, language: config.language })); } finally {
      change(root, (q) => {
        const item = q.items.find((i) => i.id === id);
        if (!item) return;
        delete item.sending_at;
        if (result !== 'sent') return;
        if (before) item.reminded_at = iso(now()); else item.sent_at = iso(now());
        if (item.kind !== 'question') item.status = 'done';
      });
    }
    results.push({ id, reminder: Boolean(before), result });
  }
}

module.exports = { readQueue, addQuestion, addMessage, startable, claimStart, releaseStart, isStarting, sayGo, recordComment, markDone, patchItem, fileIssues, flush, isOpen, isAsking, CLAIM_MS };
