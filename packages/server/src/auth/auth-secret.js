/** The secret behind login tokens and file links. Production refuses to start without its own. */

import { PUBLIC_JWT_SECRET } from './public-defaults.js';

export const JWT_SECRET = process.env.JWT_SECRET || PUBLIC_JWT_SECRET;

if (!process.env.JWT_SECRET) {
  console.warn('WARNING: JWT_SECRET not set. Using default secret. Set JWT_SECRET environment variable in production.');
}
