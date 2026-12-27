/**
 * AuthManager.js
 * Client-side authentication state management
 */

import { decodeJwt, isTokenExpired } from './jwt-decode.js';

const ACCESS_TOKEN_KEY = 'chess_access_token';
const REFRESH_TOKEN_KEY = 'chess_refresh_token';
const TOKEN_LOCK = 'chess_tokens';
const ANSWER_LIMIT_MS = 30_000; // other tabs wait for the lock

/** fetch with a time limit. AbortSignal.timeout does not exist before iOS 16. */
async function sendJson(url, { method, headers, body }) {
  const limit = new AbortController();
  const timer = setTimeout(() => limit.abort(), ANSWER_LIMIT_MS);
  try {
    const response = await fetch(url, {
      method, headers: { 'Content-Type': 'application/json', ...headers }, body: JSON.stringify(body), signal: limit.signal
    });
    return { ok: response.ok, status: response.status, data: await response.json() };
  } finally {
    clearTimeout(timer);
  }
}

export class AuthManager {
  constructor(apiBaseUrl = '/api') {
    this.apiBaseUrl = apiBaseUrl;
    this._refreshPromise = null;
    this._last = Promise.resolve();
  }

  /** Requests that replace the tokens run one after the other, in all tabs: they share the tokens. */
  _alone(work) {
    if (globalThis.navigator?.locks) return navigator.locks.request(TOKEN_LOCK, work);
    const run = this._last.then(work);
    this._last = run.catch(() => {});
    return run;
  }

  getAccessToken() {
    return localStorage.getItem(ACCESS_TOKEN_KEY);
  }

  getRefreshToken() {
    return localStorage.getItem(REFRESH_TOKEN_KEY);
  }

  setTokens(accessToken, refreshToken) {
    localStorage.setItem(ACCESS_TOKEN_KEY, accessToken);
    localStorage.setItem(REFRESH_TOKEN_KEY, refreshToken);
  }

  clearTokens() {
    localStorage.removeItem(ACCESS_TOKEN_KEY);
    localStorage.removeItem(REFRESH_TOKEN_KEY);
  }

  isAuthenticated() {
    const token = this.getAccessToken();
    if (!token) return false;

    if (isTokenExpired(token)) {
      const refreshToken = this.getRefreshToken();
      return refreshToken && !isTokenExpired(refreshToken);
    }

    return true;
  }

  getCurrentUser() {
    const token = this.getAccessToken();
    if (!token) return null;

    const decoded = decodeJwt(token);
    if (!decoded) return null;

    return {
      id: decoded.id,
      username: decoded.username,
      role: decoded.role,
      student_id: decoded.student_id
    };
  }

  isAdmin() {
    const user = this.getCurrentUser();
    return user?.role === 'admin';
  }

  isStudent() {
    const user = this.getCurrentUser();
    return user?.role === 'student';
  }

  async login(username, password) {
    const response = await fetch(`${this.apiBaseUrl}/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username, password })
    });

    const data = await response.json();

    if (!response.ok || !data.success) {
      throw new Error(data.error || 'Login failed');
    }

    this.setTokens(data.data.access_token, data.data.refresh_token);
    return data.data.user;
  }

  async refreshAccessToken() {
    if (this._refreshPromise) {
      return this._refreshPromise;
    }

    this._refreshPromise = this._alone(() => this._doRefresh());

    try {
      return await this._refreshPromise;
    } finally {
      this._refreshPromise = null;
    }
  }

  async _doRefresh() {
    const refreshToken = this.getRefreshToken();

    if (!refreshToken || isTokenExpired(refreshToken)) {
      this.clearTokens();
      return false;
    }

    let tokens = null;
    try {
      const { ok, data } = await sendJson(`${this.apiBaseUrl}/auth/refresh`, { method: 'POST', body: { refresh_token: refreshToken } });
      if (ok && data.success) tokens = data.data;
    } catch { /* no answer */ }

    // Signed out, or signed in again, while waiting: this answer is about tokens nobody uses any more.
    if (this.getRefreshToken() !== refreshToken) return Boolean(this.getRefreshToken());
    if (tokens) this.setTokens(tokens.access_token, tokens.refresh_token);
    else this.clearTokens();
    return Boolean(tokens);
  }

  /**
   * Changes the own password. The other sessions end; this browser goes on with new tokens.
   * @throws {Error} with a message for the person
   */
  async changePassword(currentPassword, newPassword) {
    return this._alone(async () => {
      const send = async () => {
        const accessToken = this.getAccessToken();
        const answer = await sendJson(`${this.apiBaseUrl}/auth/password`, {
          method: 'PUT',
          headers: { Authorization: `Bearer ${accessToken}` },
          body: { current_password: currentPassword, new_password: newPassword }
        }).catch(() => { throw new Error('No answer from the server. If your current password no longer works, use the new one.'); });
        return { ...answer, accessToken };
      };
      const refresh = async () => { if (!await this._doRefresh()) throw new Error('Your session has ended. Sign in again.'); };

      if (isTokenExpired(this.getAccessToken())) await refresh();
      let answer = await send();
      if (answer.status === 401) { // the clock of this device is slow
        await refresh();
        answer = await send();
      }
      const { data, accessToken } = answer;
      if (!data.success) throw new Error(data.error || 'Failed to change the password');
      if (this.getAccessToken() === accessToken) this.setTokens(data.data.access_token, data.data.refresh_token);
    });
  }

  logout() {
    this.clearTokens();
    window.location.reload();
  }
}

export const authManager = new AuthManager();
