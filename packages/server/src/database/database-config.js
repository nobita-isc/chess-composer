/**
 * database-config.js
 * Reads DATABASE_DRIVER, DATABASE_URL, PG_POOL_MAX, SQLITE_PATH from env.
 * DATABASE_URL alone selects Postgres; DATABASE_DRIVER wins when it is set.
 * Returns a validated config object for driver factory.
 */

import path from 'path';
import { fileURLToPath } from 'url';

const PROJECT_ROOT = fileURLToPath(new URL('../../../../', import.meta.url));

/** Relative paths count from the project root, where .env lies, whatever folder the command runs in. */
export function resolveSqlitePath(file) {
  return file && file !== ':memory:' ? path.resolve(PROJECT_ROOT, file) : file;
}

/**
 * Replaces the password component in a postgres URL with ***.
 * Safe to log.
 * @param {string} url
 * @returns {string}
 */
export function redactUrl(url) {
  if (!url) return url;
  try {
    const u = new URL(url);
    if (u.password) {
      u.password = '***';
    }
    return u.toString();
  } catch {
    // Not a valid URL — redact anything after the @ if present
    return url.replace(/:([^@]+)@/, ':***@');
  }
}

/**
 * Build and validate database config from environment.
 * @returns {{ driver: 'sqlite'|'postgres', sqlitePath: string|null, databaseUrl: string|null, poolMax: number }}
 * @throws {Error} if driver=postgres and DATABASE_URL is missing
 */
export function getDatabaseConfig() {
  const driver = (process.env.DATABASE_DRIVER || (process.env.DATABASE_URL ? 'postgres' : 'sqlite')).toLowerCase();

  if (driver !== 'sqlite' && driver !== 'postgres') {
    throw new Error(`Unsupported DATABASE_DRIVER: "${driver}". Must be "sqlite" or "postgres".`);
  }

  const databaseUrl = process.env.DATABASE_URL || null;
  const sqlitePath = process.env.SQLITE_PATH || null;

  if (driver === 'postgres' && !databaseUrl) {
    throw new Error('DATABASE_URL is required when DATABASE_DRIVER=postgres');
  }

  const poolMax = Math.max(1, parseInt(process.env.PG_POOL_MAX, 10) || 10);

  return { driver, sqlitePath: resolveSqlitePath(sqlitePath), databaseUrl, poolMax };
}
