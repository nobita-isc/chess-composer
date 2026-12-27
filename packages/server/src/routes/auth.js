/**
 * Auth Routes
 * POST /api/auth/login - Login with credentials
 * POST /api/auth/refresh - Refresh access token
 * GET /api/auth/me - Get current user profile
 * PUT /api/auth/password - Change the own password; ends the other sessions
 */

import { Hono } from 'hono';
import { authService } from '../auth/AuthService.js';
import { clientAddress } from '../auth/client-address.js';
import { knownBrowser, rememberBrowser } from '../auth/known-browser.js';
import { createLoginAttempts } from '../auth/login-attempts.js';
import { authRequired } from '../middleware/authMiddleware.js';
import { userRepository } from '../users/UserRepository.js';

const MAX_USERNAME = 100;

const auth = new Hono();
const attempts = createLoginAttempts();

const isText = (value) => typeof value === 'string' && value.trim() !== '';

function tooMany(c, retryAfter) {
  const minutes = Math.ceil(retryAfter / 60);
  const wait = retryAfter < 60 ? 'a few seconds' : `${minutes} minute${minutes === 1 ? '' : 's'}`;
  return c.json({ success: false, error: `Too many attempts. Try again in ${wait}.` }, 429, { 'Retry-After': String(retryAfter) });
}

auth.post('/login', async (c) => {
  let attempt = null;
  try {
    const { username, password } = (await c.req.json().catch(() => null)) ?? {};
    if (!isText(username) || !isText(password) || username.length > MAX_USERNAME) {
      return c.json({ success: false, error: 'Username and password are required' }, 400);
    }

    attempt = attempts.start({ username, address: clientAddress(c), browser: knownBrowser(c, username) });
    if (attempt.retryAfter) return tooMany(c, attempt.retryAfter);

    const result = await authService.login(username, password);

    if (!result.success) {
      if (result.passwordWasRight) attempt.cancelled(); else attempt.failed();
      return c.json({ success: false, error: result.error }, 401);
    }

    attempt.succeeded();
    rememberBrowser(c, username);
    return c.json({ success: true, data: result.data });
  } catch (error) {
    attempt?.cancelled?.(); // an error of the server is no wrong password
    console.error('Login error:', error);
    return c.json({ success: false, error: 'Login failed' }, 500);
  }
});

auth.post('/refresh', async (c) => {
  try {
    const { refresh_token } = await c.req.json();

    if (!refresh_token) {
      return c.json({ success: false, error: 'Refresh token is required' }, 400);
    }

    const result = await authService.refreshAccessToken(refresh_token);

    if (!result.success) {
      return c.json({ success: false, error: result.error }, 401);
    }

    return c.json({ success: true, data: result.data });
  } catch (error) {
    console.error('Token refresh error:', error);
    return c.json({ success: false, error: 'Token refresh failed' }, 500);
  }
});

auth.get('/me', authRequired(), async (c) => {
  try {
    const user = c.get('user');
    return c.json({ success: true, data: user });
  } catch (error) {
    console.error('Get user profile error:', error);
    return c.json({ success: false, error: 'Failed to get user profile' }, 500);
  }
});

// Counted with the failed logins: an open session must not be a way to guess the password.
auth.put('/password', authRequired(), async (c) => {
  let attempt = null;
  try {
    const { current_password: current, new_password: next } = (await c.req.json().catch(() => null)) ?? {};
    if (!isText(current) || !isText(next)) return c.json({ success: false, error: 'The current and the new password are required' }, 400);

    const user = await userRepository.findPassword(c.get('user').id);
    if (!user) return c.json({ success: false, error: 'User not found' }, 404);
    attempt = attempts.start({ username: user.username, address: clientAddress(c), browser: knownBrowser(c, user.username) });
    if (attempt.retryAfter) return tooMany(c, attempt.retryAfter);

    const result = await authService.changePassword(user, { current, next });
    if (result.wrongPassword) attempt.failed(); else attempt.cancelled();
    // Not 401: the client takes that for a session that has ended.
    if (!result.success) return c.json({ success: false, error: result.error }, 400);
    return c.json({ success: true, data: result.data });
  } catch (error) {
    attempt?.cancelled?.();
    console.error('Password change error:', error);
    return c.json({ success: false, error: 'Failed to change the password' }, 500);
  }
});

export default auth;
