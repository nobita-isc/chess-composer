/**
 * AuthService.js
 * Authentication logic: login, token generation, password hashing
 */

import { randomUUID } from 'crypto';
import bcrypt from 'bcrypt';
import jwt from 'jsonwebtoken';
import { userRepository } from '../users/UserRepository.js';
import { isProduction } from '../config/production-checks.js';
import { JWT_SECRET } from './auth-secret.js';
import { PUBLIC_PASSWORD } from './public-defaults.js';

const BCRYPT_ROUNDS = 10;
const ACCESS_TOKEN_EXPIRY = '15m';
const REFRESH_TOKEN_EXPIRY = '7d';

let unknownUser = null;
/** Hash of a password nobody has. */
const unknownUserHash = () => (unknownUser ??= bcrypt.hash(randomUUID(), BCRYPT_ROUNDS));

export class AuthService {
  async login(username, password) {
    if (!username || !password) {
      return { success: false, error: 'Username and password are required' };
    }

    const user = await userRepository.findByUsername(username);

    // Unknown names take as long as known ones, so the time does not tell which exist.
    const passwordValid = await bcrypt.compare(password, user?.password_hash ?? await unknownUserHash());

    if (!user || !passwordValid) {
      return { success: false, error: 'Invalid username or password' };
    }

    // Checked on the stored hash: other texts than the default can have the same hash.
    if (isProduction() && await bcrypt.compare(PUBLIC_PASSWORD, user.password_hash)) {
      return { success: false, passwordWasRight: true, error: 'This account needs a new password. Ask your teacher to set one.' };
    }

    return {
      success: true,
      data: {
        ...this.tokensFor(user),
        user: {
          id: user.id,
          username: user.username,
          role: user.role,
          student_id: user.student_id
        }
      }
    };
  }

  /** @param {{ id: string, username: string, role: string, student_id: string|null, token_version: number }} user */
  tokensFor({ id, username, role, student_id, token_version: version }) {
    const payload = { id, username, role, student_id };
    return { access_token: this.generateAccessToken(payload), refresh_token: this.generateRefreshToken({ ...payload, version }) };
  }

  generateAccessToken(payload) {
    return jwt.sign(payload, JWT_SECRET, { expiresIn: ACCESS_TOKEN_EXPIRY });
  }

  generateRefreshToken(payload) {
    return jwt.sign({ ...payload, type: 'refresh' }, JWT_SECRET, { expiresIn: REFRESH_TOKEN_EXPIRY });
  }

  /** For the cookie of a known browser; opens nothing. */
  generateBrowserToken(payload, expiresIn) {
    return jwt.sign({ ...payload, type: 'browser' }, JWT_SECRET, { expiresIn });
  }

  verifyToken(token) {
    try {
      return jwt.verify(token, JWT_SECRET);
    } catch (error) {
      return null;
    }
  }

  async refreshAccessToken(refreshToken) {
    const decoded = this.verifyToken(refreshToken);

    if (!decoded || decoded.type !== 'refresh') {
      return { success: false, error: 'Invalid refresh token' };
    }

    const user = await userRepository.findForToken(decoded.id);

    if (!user) {
      return { success: false, error: 'User no longer exists' };
    }
    // Tokens from before versions have none; the column begins with 0.
    if ((decoded.version ?? 0) !== user.token_version) {
      return { success: false, error: 'The password was changed. Sign in again' };
    }

    return { success: true, data: this.tokensFor(user) };
  }

  /**
   * @param {{ password_hash: string }} user - from findPassword
   * @returns {Promise<{ success: boolean, wrongPassword?: boolean, error?: string, data?: object }>} data: new tokens;
   *   those of all other sessions no longer work
   */
  async changePassword(user, { current, next }) {
    // First, whatever the new one is: otherwise the answer would tell the current one without counting the try.
    if (!await this.comparePassword(current, user.password_hash)) {
      return { success: false, wrongPassword: true, error: 'The current password is wrong' };
    }
    const { valid, errors } = this.validatePassword(next);
    if (!valid) return { success: false, error: errors.join('. ') };
    if (await this.comparePassword(next, user.password_hash)) return { success: false, error: 'The new password is the same as the current one' };

    const version = await userRepository.replacePassword(user.id, { oldHash: user.password_hash, newHash: await this.hashPassword(next) });
    if (version === null) return { success: false, error: 'The password was changed in the meantime. Try again' };
    return { success: true, data: this.tokensFor({ ...user, token_version: version }) };
  }

  async hashPassword(password) {
    return bcrypt.hash(password, BCRYPT_ROUNDS);
  }

  async comparePassword(password, hash) {
    return bcrypt.compare(password, hash);
  }

  validatePassword(password) {
    const errors = [];

    if (!password || password.length < 8) {
      errors.push('Password must be at least 8 characters');
    }
    if (password && !/[A-Z]/.test(password)) {
      errors.push('Password must contain at least one uppercase letter');
    }
    if (password && !/[a-z]/.test(password)) {
      errors.push('Password must contain at least one lowercase letter');
    }
    if (password && !/[0-9]/.test(password)) {
      errors.push('Password must contain at least one number');
    }
    if (password?.includes('\0')) {
      errors.push('Password contains a character that is not allowed');
    }
    if (isProduction() && password === PUBLIC_PASSWORD) {
      errors.push('This password is publicly known. Choose another one');
    }

    return {
      valid: errors.length === 0,
      errors
    };
  }
}

export const authService = new AuthService();
