'use strict';

/** Turns an item into the text of one Google Chat message, and refuses text that must not leave the machine. */

const { maskText } = require('../../../../hooks/lib/secret-patterns.cjs');

const MAX_FIELD = 3000;
const MAX_TITLE = 200;
const MAX_BYTES = 20000; // all fields of one item; Google Chat takes 32,000 bytes a message, the rest is for the context lines
const MAX_LISTED = 20;
const WEBHOOK_RE = /chat\.googleapis\.com\/v1\/spaces\//i;

/** In code marks, so that nobody is notified. */
const quoted = (logins) => logins.map((l) => `\`${l}\``).join(', ');

const LABELS = {
  en: { need: 'Needed from you', commit: 'Commit', deploy: 'Release or deploy', why: 'Why', recommend: 'Recommended', blocks: 'Blocks', link: 'Link', reminder: 'Reminder', answer: 'Answer in Claude Code', other: 'your choice', or: 'or', daily: 'Daily summary', waiting: 'Waiting for you', none: 'nothing', items: 'open item(s)', unknown: 'unknown', answerIssue: 'Answer on GitHub', orAnswer: 'Or in Claude Code', done: 'Done.', starts: (id, login) => `${id} starts now, approved ${login ? `by ${login}` : 'in Claude Code'}`, startsWhen: (id, login) => `The release or deploy starts when \`${login}\` writes \`approve ${id}\` there`, howStart: (logins, id, login) => `The release or deploy named above starts only when ${quoted([login])} writes \`approve ${id}\` as a comment of its own. Any comment after it, by anybody, takes that back, also a question or an objection. Comments of ${quoted(logins)} are read here. Any other change in production and a change of autopilot's settings are approved in Claude Code only.`, howIssue: (logins) => `Answer in a comment: \`ok\` to agree, or write your choice. Only comments of ${quoted(logins)} count.${logins.length > 1 ? ' One answer is enough unless the question asks for everybody. If you disagree with each other, nothing is done until you settle it here.' : ''} A deploy, another change in production and a change of autopilot's settings are approved in Claude Code only.` },
  vi: { need: 'Cần bạn', commit: 'Commit', deploy: 'Release hoặc deploy', why: 'Lý do', recommend: 'Đề xuất', blocks: 'Đang chặn', link: 'Link', reminder: 'Nhắc lại', answer: 'Trả lời trong Claude Code', other: 'lựa chọn', or: 'hoặc', daily: 'Tổng kết ngày', waiting: 'Chờ bạn', none: 'không có mục nào', items: 'mục', unknown: 'không rõ', answerIssue: 'Trả lời trên GitHub', orAnswer: 'Hoặc trong Claude Code', done: 'Đã xong.', starts: (id, login) => `Bắt đầu ${id}, ${login ? `${login} đã duyệt` : 'đã duyệt trong Claude Code'}`, startsWhen: (id, login) => `Release hoặc deploy bắt đầu khi \`${login}\` viết \`approve ${id}\` ở đó`, howStart: (logins, id, login) => `Release hoặc deploy nêu ở trên chỉ bắt đầu khi ${quoted([login])} viết riêng một bình luận \`approve ${id}\`. Bình luận nào viết sau đó, của bất kỳ ai, kể cả câu hỏi hay ý kiến phản đối, cũng huỷ lần duyệt này. Bình luận của ${quoted(logins)} được đọc tại đây. Mọi thay đổi khác trên production và thay đổi cài đặt của autopilot chỉ duyệt được trong Claude Code.`, howIssue: (logins) => `Trả lời bằng một bình luận: \`ok\` để đồng ý, hoặc viết lựa chọn của bạn. Chỉ bình luận của ${quoted(logins)} được tính.${logins.length > 1 ? ' Một người trả lời là đủ, trừ khi câu hỏi cần tất cả đồng ý. Nếu ý kiến trái ngược nhau thì chưa làm gì cho đến khi mọi người thống nhất tại đây.' : ''} Việc deploy, các thay đổi khác trên production và thay đổi cài đặt của autopilot chỉ duyệt được trong Claude Code.` },
};
const labelsOf = (language) => (/^(vi\b|vietnam|tiếng việt)/i.test(String(language || '').trim()) ? LABELS.vi : LABELS.en);

/** Throws when free text holds a secret or a webhook address. Names the rule, never the text. */
function checkText(field, text) {
  const max = field === 'title' ? MAX_TITLE : MAX_FIELD;
  if (text.length > max) throw new Error(`${field} is longer than ${max} characters`);
  if (WEBHOOK_RE.test(text)) throw new Error(`${field} holds a webhook address: leave it out`);
  const masked = maskText(text);
  if (masked.count) throw new Error(`${field} looks like it holds a secret (${/\[REDACTED:([\w-]+)\]/.exec(masked.text)?.[1] || 'credential'}): leave it out`);
  return text;
}

function checkSize(fields) {
  if (Buffer.byteLength(plain(Object.values(fields).join('\n'))) > MAX_BYTES) throw new Error(`the item is longer than ${MAX_BYTES} bytes: shorten it, put the detail behind a link`);
}

function checkLink(link) {
  if (!/^https?:\/\/[^\s<>|]+$/i.test(link)) throw new Error('link must be an http(s) address');
  if (link.length > MAX_FIELD || WEBHOOK_RE.test(link) || maskText(link, { entropy: false }).count) throw new Error('link looks like it holds a secret: leave it out');
  return link;
}

/**
 * Google Chat has no escape character, so its markup characters become look-alikes. `<` matters most: `<users/all>` calls
 * everybody in the space and `<url|text>` hides where a link goes. An underscore inside a word is plain text there, and stays.
 */
const defuse = (text) => text.replace(/</g, '‹').replace(/>/g, '›').replace(/\*/g, '∗').replace(/`/g, 'ʼ').replace(/~/g, '∼')
  .replace(/(?<![\p{L}\p{N}])_|_(?![\p{L}\p{N}])/gu, '‗');

/** Web addresses stay as they are, or they would no longer open. */
const plain = (text) => String(text || '').split(/(https?:\/\/[^\s<>|*`~]+)/).map((part, i) => (i % 2 ? part : defuse(part))).join('');

/** GitHub text: `@name` must not notify anybody, and an HTML comment must not hide text or pass for our mark. */
const forGitHub = (text) => text.split(/(https?:\/\/[^\s<>|*`~]+)/).map((part, i) => (i % 2 ? part : part
  .replace(/&(?=#0*64\b|#x0*40\b|commat\b)/gi, '&amp;').replace(/(?<![\p{L}\p{N}])@(?=[\p{L}\p{N}])/gu, '@\u200b').replace(/<!--/g, '<\u200b!--'))).join('');

const issueTitle = (item) => forGitHub(`[${item.id}] ${item.title}`.replace(/\s+/g, ' '));

/** What the readers of the repository see: the question only, never where it was asked. `approver`: whose comment starts its release or deploy, '' = nobody's. */
function issueBody(item, { language, logins, approver }) {
  const t = labelsOf(language);
  const rows = ['need', 'commit', 'deploy', 'why', 'recommend', 'blocks', 'link'].filter((key) => item[key]).map((key) => `**${t[key]}:** ${forGitHub(item[key])}`);
  return [...rows, '---', approver ? t.howStart(logins, item.id, approver) : t.howIssue(logins)].join('\n\n');
}

const shellQuote = (s) => (/^[\w@%+=:,./-]+$/.test(s) ? s : `'${s.replace(/'/g, "'\\''")}'`);

/** @param {object} item @param {{ open: object[], language: string }} opts `open` = the questions still waiting */
function render(item, { open, language }) {
  const t = labelsOf(language);
  const c = item.ctx || {};
  const project = plain((c.url || c.root || '').split(/[\\/]/).pop());
  const row = (label, value) => value && `*${label}:* ${plain(value)}`;
  let head;
  if (item.kind === 'question') {
    head = [`${item.sent_at ? `⏰ *${t.reminder}* ` : '🔔 '}*[${project}] ${item.id}: ${plain(item.title)}*`,
      row(t.need, item.need), row(t.commit, item.commit), row(t.deploy, item.deploy), row(t.why, item.why), row(t.recommend, item.recommend), row(t.blocks, item.blocks),
      item.issue && `*${t.answerIssue}:* ${item.issue.url}`, item.issue?.approver && `${t.startsWhen(item.id, item.issue.approver)}.`, `*${item.issue ? t.orAnswer : t.answer}:* \`${item.id} ok\` ${t.or} \`${item.id} <${t.other}>\``];
  } else if (item.kind === 'daily') {
    head = [`ℹ️ *[${project}] ${t.daily}*`, plain(item.text), `*${t.waiting}:* ${open.length ? open.slice(0, MAX_LISTED).map((q) => `\n• ${q.id}: ${plain(q.title)}${q.url ? ` ${q.url}` : ''}`).join('') + (open.length > MAX_LISTED ? '\n…' : '') : t.none}`];
  } else if (item.kind === 'start') head = [`🚀 *[${project}] ${plain(item.text)}*`, row(t.commit, item.commit), row(t.deploy, item.deploy)];
  else head = [`ℹ️ *[${project}]* ${plain(item.text)}`];
  return [...head, item.link && `*${t.link}:* ${item.link}`, '────────',
    `💻 ${plain(`${c.user || t.unknown}@${c.host}`)}`, `📁 ${plain(c.cwd)}`,
    c.url && `🔗 ${c.url} (${plain(c.branch || 'detached')} @ ${c.commit || t.unknown})`,
    `🤖 ${plain(c.model || t.unknown)}, Claude Code ${plain(c.version || t.unknown)}`,
    c.session && `▶️ \`${`cd ${shellQuote(c.root)} && claude --resume ${c.session}`.replace(/[`<>]/g, '?')}\``, // no markup inside a code span
    `🕒 ${new Date(item.created_at).toLocaleString(t === LABELS.vi ? 'vi-VN' : 'en-GB', { hour12: false })} · ${t.waiting}: ${open.length} ${t.items}`,
  ].filter(Boolean).join('\n');
}

/** Those of `logins` whom the closing text of an issue names: somebody added to the list later was not asked. */
function namedIn(body, logins) {
  const howTo = body.slice(Math.max(0, body.lastIndexOf('\n---\n'))).toLowerCase();
  return logins.filter((l) => howTo.includes(`\`${l.toLowerCase()}\``));
}

module.exports = { checkText, checkLink, checkSize, plain, render, labelsOf, forGitHub, issueTitle, issueBody, namedIn };
