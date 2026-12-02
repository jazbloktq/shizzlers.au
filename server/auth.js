'use strict';
const crypto = require('crypto');
const { promisify } = require('util');
const db = require('./db');

const scrypt = promisify(crypto.scrypt);
const SESSION_DAYS = 30;
const SESSION_REFRESH_AFTER_DAYS = 5;
const COOKIE = 'shz_session';
const PROD = process.env.NODE_ENV === 'production';

const cfg = {
  inviteRequired: process.env.INVITE_REQUIRED !== '0',
  googleClientId: process.env.GOOGLE_CLIENT_ID || '',
  googleCertsUrl: process.env.GOOGLE_CERTS_URL || 'https://www.googleapis.com/oauth2/v3/certs',
  cookieDomain: process.env.COOKIE_DOMAIN || '',
};

class AuthError extends Error {
  constructor(message, status = 400) { super(message); this.status = status; }
}

/* ---------------- validation (mirrors signin page) ---------------- */
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const RESERVED_NAMES = ['admin', 'administrator', 'root', 'system', 'mod', 'moderator', 'staff', 'shizzlers', 'support'];

function cleanDisplay(v) {
  v = String(v ?? '').trim().replace(/\s+/g, ' ');
  if (v.length < 2) throw new AuthError('Display name: at least 2 characters.');
  if (v.length > 24) throw new AuthError('Display name: 24 characters max.');
  if (!/^[A-Za-z0-9][A-Za-z0-9 ._-]*$/.test(v)) throw new AuthError('Display name: letters, numbers, spaces, dots, dashes, underscores.');
  if (RESERVED_NAMES.includes(v.toLowerCase())) throw new AuthError('That display name is reserved.');
  return v;
}
function cleanReal(v) {
  v = String(v ?? '').trim().replace(/\s+/g, ' ');
  if (v.length < 2 || v.length > 60) throw new AuthError('Add your real name.');
  if (!/[A-Za-z\u00C0-\u024F\u0370-\u03FF\u0400-\u04FF\u4E00-\u9FFF]/.test(v)) throw new AuthError("That doesn't look like a name.");
  return v;
}
function cleanEmail(v) {
  v = String(v ?? '').trim().toLowerCase();
  if (v.length > 254 || !EMAIL_RE.test(v)) throw new AuthError('Enter a valid email.');
  return v;
}
function cleanPassword(v) {
  v = String(v ?? '');
  if (v.length < 8) throw new AuthError('Password: at least 8 characters.');
  if (v.length > 200) throw new AuthError('Password: 200 characters max.');
  return v;
}

/* ---------------- passwords ---------------- */
async function hashPassword(pw) {
  const salt = crypto.randomBytes(16);
  const hash = await scrypt(pw, salt, 64);
  return `s1$${salt.toString('base64')}$${hash.toString('base64')}`;
}
async function verifyPassword(pw, stored) {
  const p = String(stored || '').split('$');
  if (p.length !== 3 || p[0] !== 's1') return false;
  const salt = Buffer.from(p[1], 'base64'), want = Buffer.from(p[2], 'base64');
  const got = await scrypt(String(pw), salt, want.length);
  return crypto.timingSafeEqual(got, want);
}
// Burn the same time when the account doesn't exist, so response time doesn't reveal which emails are registered.
let DUMMY = null;
async function dummyVerify(pw) {
  DUMMY = DUMMY || await hashPassword('dummy-password');
  await verifyPassword(pw, DUMMY);
}

/* ---------------- sessions ---------------- */
const sha = (s) => crypto.createHash('sha256').update(s).digest('hex');
const now = () => Math.floor(Date.now() / 1000);

function createSession(userId, ua) {
  const token = crypto.randomBytes(32).toString('base64url');
  const t = now();
  db.prepare('INSERT INTO sessions(token_hash,user_id,created_at,expires_at,ua) VALUES(?,?,?,?,?)')
    .run(sha(token), userId, t, t + SESSION_DAYS * 86400, String(ua || '').slice(0, 200));
  return token;
}
function parseCookies(h) {
  const out = {};
  String(h || '').split(';').forEach((p) => {
    const i = p.indexOf('=');
    if (i > 0) out[p.slice(0, i).trim()] = decodeURIComponent(p.slice(i + 1).trim());
  });
  return out;
}
function cookieHeader(value, maxAgeSec) {
  let c = `${COOKIE}=${value}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAgeSec}`;
  if (PROD) c += '; Secure';
  if (cfg.cookieDomain) c += `; Domain=${cfg.cookieDomain}`;
  return c;
}
const setCookie = (token) => cookieHeader(token, SESSION_DAYS * 86400);
const clearCookie = () => cookieHeader('', 0);

/** -> { user, token, refreshed } or null. Sliding expiry: extended whenever it's used after a few days. */
function sessionFromRequest(req) {
  const token = parseCookies(req.headers.cookie)[COOKIE];
  if (!token) return null;
  const h = sha(token), t = now();
  const row = db.prepare(`SELECT s.expires_at, u.id, u.display_name, u.is_admin
                          FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token_hash = ?`).get(h);
  if (!row) return null;
  if (row.expires_at <= t) { db.prepare('DELETE FROM sessions WHERE token_hash=?').run(h); return null; }
  let refreshed = false;
  if (row.expires_at - t < (SESSION_DAYS - SESSION_REFRESH_AFTER_DAYS) * 86400) {
    db.prepare('UPDATE sessions SET expires_at=? WHERE token_hash=?').run(t + SESSION_DAYS * 86400, h);
    refreshed = true;
  }
  return { token, refreshed, user: { id: row.id, displayName: row.display_name, isAdmin: !!row.is_admin } };
}
function destroySession(req) {
  const token = parseCookies(req.headers.cookie)[COOKIE];
  if (token) db.prepare('DELETE FROM sessions WHERE token_hash=?').run(sha(token));
}
setInterval(() => { try { db.prepare('DELETE FROM sessions WHERE expires_at<=?').run(now()); } catch {} }, 3600e3).unref();

/* ---------------- Google ID-token verification ---------------- */
let certCache = { keys: null, exp: 0 };
async function googleKeys(force) {
  if (!force && certCache.keys && Date.now() < certCache.exp) return certCache.keys;
  const r = await fetch(cfg.googleCertsUrl);
  if (!r.ok) throw new Error('certs fetch failed');
  const j = await r.json();
  const m = /max-age=(\d+)/.exec(r.headers.get('cache-control') || '');
  certCache = { keys: j.keys, exp: Date.now() + (m ? +m[1] : 3600) * 1000 };
  return j.keys;
}
const b64uJson = (s) => JSON.parse(Buffer.from(s, 'base64url').toString('utf8'));

async function verifyGoogle(idToken) {
  if (!cfg.googleClientId) throw new AuthError("Google sign-in isn't switched on yet.");
  const bad = () => new AuthError('Google sign-in failed. Try again.', 401);
  const parts = String(idToken || '').split('.');
  if (parts.length !== 3) throw bad();
  let header, payload;
  try { header = b64uJson(parts[0]); payload = b64uJson(parts[1]); } catch { throw bad(); }
  if (header.alg !== 'RS256') throw bad();

  let keys;
  try { keys = await googleKeys(false); } catch { throw new AuthError("Couldn't reach Google. Try again in a minute.", 502); }
  let jwk = keys.find((k) => k.kid === header.kid);
  if (!jwk) { try { jwk = (await googleKeys(true)).find((k) => k.kid === header.kid); } catch {} }
  if (!jwk) throw bad();

  const ok = crypto.verify('RSA-SHA256', Buffer.from(parts[0] + '.' + parts[1]),
    crypto.createPublicKey({ key: jwk, format: 'jwk' }), Buffer.from(parts[2], 'base64url'));
  if (!ok) throw bad();
  if (!['https://accounts.google.com', 'accounts.google.com'].includes(payload.iss)) throw bad();
  if (payload.aud !== cfg.googleClientId) throw bad();
  if (!(payload.exp > now())) throw bad();
  if (!payload.sub || !payload.email || payload.email_verified !== true) throw bad();
  return { sub: String(payload.sub), email: String(payload.email).toLowerCase(), name: payload.name || '' };
}

/* ---------------- tiny in-memory rate limiter ---------------- */
const hits = new Map();
function rateBlocked(key, max, windowMs) {            // look only
  const t = Date.now(), arr = (hits.get(key) || []).filter((x) => t - x < windowMs);
  hits.set(key, arr);
  return arr.length >= max;
}
function rateRecord(key) { const a = hits.get(key) || []; a.push(Date.now()); hits.set(key, a); }
function rateOk(key, max, windowMs) {                  // look and count
  if (rateBlocked(key, max, windowMs)) return false;
  rateRecord(key); return true;
}
setInterval(() => { const t = Date.now(); for (const [k, a] of hits) if (!a.length || t - a[a.length - 1] > 3600e3) hits.delete(k); }, 600e3).unref();

module.exports = {
  cfg, AuthError, cleanDisplay, cleanReal, cleanEmail, cleanPassword,
  hashPassword, verifyPassword, dummyVerify,
  createSession, sessionFromRequest, destroySession, setCookie, clearCookie,
  verifyGoogle, rateOk, rateBlocked, rateRecord, now,
};
