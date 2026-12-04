'use strict';
/**
 * Authentication primitives for the Velocity demonstration server.
 * Only Node built-ins are used (node:crypto): no third-party crypto.
 *
 * - Passwords: scrypt (memory-hard KDF, RFC 7914) with a per-user random salt.
 *   Parameters are stored with each hash so they can be raised later.
 * - Sessions: 256-bit random bearer tokens. The server stores only the
 *   SHA-256 of each token, so a copy of state.json cannot be replayed.
 * - Comparisons use crypto.timingSafeEqual.
 */
const crypto = require('node:crypto');

/** OWASP-recommended scrypt cost (N=2^17, r=8, p=1). */
const DEFAULT_SCRYPT = { N: 2 ** 17, r: 8, p: 1, keyLen: 64 };
const USERNAME = /^[a-z0-9][a-z0-9._-]{2,31}$/;
const MIN_PASSWORD = 10;
const MAX_PASSWORD = 128;

function scrypt(password, salt, { N, r, p, keyLen }) {
  return new Promise((resolve, reject) => {
    crypto.scrypt(password, salt, keyLen, { N, r, p, maxmem: 256 * N * r + 1024 * 1024 }, (err, key) =>
      err ? reject(err) : resolve(key),
    );
  });
}

function validateUsername(username) {
  return typeof username === 'string' && USERNAME.test(username);
}

/** Policy for new passwords (login only checks type/length to avoid leaking policy details). */
function validateNewPassword(password) {
  if (typeof password !== 'string') return 'La contraseña es obligatoria.';
  if (password.length < MIN_PASSWORD) return `La contraseña debe tener al menos ${MIN_PASSWORD} caracteres.`;
  if (password.length > MAX_PASSWORD) return `La contraseña admite hasta ${MAX_PASSWORD} caracteres.`;
  return null;
}

async function hashPassword(password, params) {
  params = params || DEFAULT_SCRYPT;
  const salt = crypto.randomBytes(16);
  const hash = await scrypt(password.normalize('NFKC'), salt, params);
  return { alg: 'scrypt', N: params.N, r: params.r, p: params.p, keyLen: params.keyLen, salt: salt.toString('base64'), hash: hash.toString('base64') };
}

async function verifyPassword(password, record) {
  if (!record || record.alg !== 'scrypt') return false;
  const expected = Buffer.from(record.hash, 'base64');
  const actual = await scrypt(password.normalize('NFKC'), Buffer.from(record.salt, 'base64'), record);
  return actual.length === expected.length && crypto.timingSafeEqual(actual, expected);
}

function newToken() {
  return crypto.randomBytes(32).toString('base64url');
}

function tokenDigest(token) {
  return crypto.createHash('sha256').update(token, 'utf8').digest('hex');
}

/**
 * Fixed-window rate limiter kept in memory. Bounded: old windows are pruned so
 * a flood of distinct keys cannot exhaust memory.
 */
function createRateLimiter({ limit, windowMs, now = Date.now, maxKeys = 10_000 }) {
  const hits = new Map();
  function prune(t) {
    for (const [key, entry] of hits) if (entry.resetAt <= t) hits.delete(key);
  }
  return {
    /** Returns null when allowed, or the seconds to wait. */
    consume(key) {
      const t = now();
      let entry = hits.get(key);
      if (!entry || entry.resetAt <= t) {
        if (hits.size >= maxKeys) prune(t);
        entry = { count: 0, resetAt: t + windowMs };
        hits.set(key, entry);
      }
      entry.count += 1;
      return entry.count > limit ? Math.ceil((entry.resetAt - t) / 1000) : null;
    },
    blocked(key) {
      const entry = hits.get(key);
      const t = now();
      return entry && entry.resetAt > t && entry.count >= limit ? Math.ceil((entry.resetAt - t) / 1000) : null;
    },
    reset(key) {
      hits.delete(key);
    },
  };
}

module.exports = {
  DEFAULT_SCRYPT,
  MIN_PASSWORD,
  MAX_PASSWORD,
  validateUsername,
  validateNewPassword,
  hashPassword,
  verifyPassword,
  newToken,
  tokenDigest,
  createRateLimiter,
};
