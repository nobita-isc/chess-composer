'use strict';

/** The only place that sees the webhook address. The address is the credential: nothing here returns, prints or throws it. */

const fs = require('fs');
const path = require('path');

const NAME = 'GOOGLE_CHAT_WEBHOOK_URL';
const ORIGIN = 'https://chat.googleapis.com';
const TIMEOUT_MS = 20000;

/** The last value of NAME in the text of an env file: quotes stripped, a comment after an unquoted value dropped. */
function valueIn(text) {
  let value = '';
  for (const line of text.split('\n')) {
    const found = new RegExp(`^\\s*${NAME}\\s*=\\s*(.*?)\\s*$`).exec(line);
    if (!found) continue;
    const quoted = /^(["'])(.*)\1$/.exec(found[1]);
    value = quoted ? quoted[2] : found[1].split('#')[0].trim();
  }
  return value;
}

/**
 * From the process environment or this project's .claude/.env. Never ~/.claude/.env: a project without its own webhook must not
 * post into another project's space.
 * @returns {string} '' when none is set
 */
function webhookOf(root, env = process.env) {
  let url = env[NAME] || '';
  if (!url) {
    try { url = valueIn(fs.readFileSync(path.join(root, '.claude', '.env'), 'utf8')); } catch (e) {
      if (e.code !== 'ENOENT') throw new Error(`cannot read .claude/.env: ${e.code}`);
    }
  }
  if (!url) return '';
  let origin = '';
  try { origin = new URL(url).origin; } catch { /* reported below, without the value */ }
  if (origin !== ORIGIN) throw new Error(`${NAME} is not a ${ORIGIN} address`);
  return url;
}

/** @returns {Promise<string>} 'sent', or why not (a status code or 'network error') */
async function post(url, text, request = fetch) {
  try {
    const res = await request(url, {
      method: 'POST', redirect: 'error', headers: { 'content-type': 'application/json; charset=UTF-8' },
      body: JSON.stringify({ text }), signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    return res.status === 200 ? 'sent' : `failed (HTTP ${res.status})`;
  } catch { return 'failed (network error)'; }
}

module.exports = { NAME, valueIn, webhookOf, post };
