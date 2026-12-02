'use strict';
const http = require('http');
const fs = require('fs');
const path = require('path');
const db = require('./db');
const A = require('./auth');

const PORT = +process.env.PORT || 3000;
const PROD = process.env.NODE_ENV === 'production';
const TRUST_PROXY = process.env.TRUST_PROXY === '1';
const ROOT = path.join(__dirname, '..');

/* ---------------- helpers ---------------- */
const MIME = {
  '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8', '.png': 'image/png', '.webp': 'image/webp', '.jpg': 'image/jpeg',
  '.svg': 'image/svg+xml', '.ico': 'image/x-icon', '.woff2': 'font/woff2', '.txt': 'text/plain; charset=utf-8',
  '.mp3': 'audio/mpeg', '.ogg': 'audio/ogg', '.wasm': 'application/wasm',
};
const CSP = [
  "default-src 'self'",
  "script-src 'self' https://accounts.google.com/gsi/client",
  "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com https://accounts.google.com/gsi/style",
  "font-src https://fonts.gstatic.com",
  "img-src 'self' data: https://*.googleusercontent.com",
  "connect-src 'self' https://accounts.google.com/gsi/",
  "frame-src https://accounts.google.com/gsi/",
  "object-src 'none'", "base-uri 'self'", "form-action 'self'", "frame-ancestors 'none'",
].join('; ');

function baseHeaders(extra) {
  return Object.assign({
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'strict-origin-when-cross-origin',
    'X-Frame-Options': 'DENY',
    'Content-Security-Policy': CSP,
  }, PROD ? { 'Strict-Transport-Security': 'max-age=15552000' } : {}, extra);
}
function json(res, status, body, extra) {
  const s = JSON.stringify(body);
  res.writeHead(status, baseHeaders(Object.assign({ 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' }, extra)));
  res.end(s);
}
const fail = (res, status, error) => json(res, status, { error });

function clientIp(req) {
  if (TRUST_PROXY) return String(req.headers['x-real-ip'] || '').trim() || req.socket.remoteAddress;
  return req.socket.remoteAddress;
}
function readJson(req, limit = 20000) {
  return new Promise((resolve, reject) => {
    if (!/^application\/json\b/i.test(req.headers['content-type'] || '')) return reject(new A.AuthError('Bad request.', 415));
    let size = 0, over = false; const chunks = [];
    req.on('data', (c) => {
      if (over) return;
      size += c.length;
      if (size > limit) { over = true; chunks.length = 0; reject(new A.AuthError('Too much data.', 413)); } else chunks.push(c);
    });
    req.on('end', () => {
      if (over) return;
      try { const v = JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}'); resolve(v && typeof v === 'object' ? v : {}); } catch { reject(new A.AuthError('Bad request.')); }
    });
    req.on('error', reject);
  });
}
// Cookies are SameSite=Lax, and POSTs must be JSON, so cross-site forms can't hit these routes.
// This extra check also refuses cross-origin fetches.
function sameOrigin(req) {
  const o = req.headers.origin;
  if (!o) return true;
  try { return new URL(o).host === req.headers.host; } catch { return false; }
}

/* ---------------- auth routes ---------------- */
function startSession(req, res, user) {
  const token = A.createSession(user.id, req.headers['user-agent']);
  return json(res, 200, { ok: true, name: user.display_name }, { 'Set-Cookie': A.setCookie(token) });
}

async function signup(req, res) {
  const ip = clientIp(req);
  if (!A.rateOk('su:' + ip, 40, 3600e3) || A.rateBlocked('inv:' + ip, 8, 3600e3)) return fail(res, 429, 'Too many tries. Wait a bit and try again.');
  const b = await readJson(req);

  const displayName = A.cleanDisplay(b.displayName);
  const realName = A.cleanReal(b.realName);
  let email = A.cleanEmail(b.email);
  const invite = String(b.invite || '').trim().toLowerCase();
  const terms = b.terms && typeof b.terms === 'object' ? b.terms : {};
  if (!terms.version || typeof terms.version !== 'string') throw new A.AuthError('Accept the terms to continue.');

  let passHash = null, googleSub = null;
  if (b.google) {
    const g = await A.verifyGoogle(b.google);
    googleSub = g.sub; email = g.email;           // trust Google's verified email, not the form's
  } else {
    passHash = await A.hashPassword(A.cleanPassword(b.password));
  }

  if (A.cfg.inviteRequired && !invite) throw new A.AuthError('Enter your invite code.');
  if (db.prepare('SELECT 1 FROM users WHERE email=?').get(email)) throw new A.AuthError('That email already has an account. Try signing in.');
  if (db.prepare('SELECT 1 FROM users WHERE display_lower=?').get(displayName.toLowerCase())) throw new A.AuthError('That display name is taken.');
  if (googleSub && db.prepare('SELECT 1 FROM users WHERE google_sub=?').get(googleSub)) throw new A.AuthError('That Google account already has an account. Try signing in.');

  let userId;
  db.exec('BEGIN IMMEDIATE');
  try {
    if (A.cfg.inviteRequired) {
      const r = db.prepare('UPDATE invites SET uses_left = uses_left - 1 WHERE code=? AND uses_left > 0').run(invite);
      if (!r.changes) { A.rateRecord('inv:' + ip); throw new A.AuthError("That invite code isn't valid."); }
    }
    const first = !db.prepare('SELECT 1 FROM users LIMIT 1').get();   // very first account is the admin
    const r = db.prepare(`INSERT INTO users(display_name,display_lower,real_name,email,pass_hash,google_sub,is_admin,terms_version,terms_at,created_at)
                          VALUES(?,?,?,?,?,?,?,?,?,?)`)
      .run(displayName, displayName.toLowerCase(), realName, email, passHash, googleSub, first ? 1 : 0,
        terms.version.slice(0, 40), String(terms.at || '').slice(0, 40), A.now());
    userId = Number(r.lastInsertRowid);
    db.exec('COMMIT');
  } catch (e) {
    db.exec('ROLLBACK');
    if (/UNIQUE/.test(String(e.message))) throw new A.AuthError('That email or display name is already taken.');
    throw e;
  }
  return startSession(req, res, { id: userId, display_name: displayName });
}

async function signin(req, res) {
  const ip = clientIp(req);
  if (!A.rateOk('si:' + ip, 20, 15 * 60e3)) return fail(res, 429, 'Too many tries. Wait a few minutes and try again.');
  const b = await readJson(req);

  if (b.google) {
    const g = await A.verifyGoogle(b.google);
    let u = db.prepare('SELECT * FROM users WHERE google_sub=?').get(g.sub);
    if (!u) {
      // an existing account with the same (Google-verified) email gets linked on first Google sign-in
      u = db.prepare('SELECT * FROM users WHERE email=?').get(g.email);
      if (u) db.prepare('UPDATE users SET google_sub=? WHERE id=? AND google_sub IS NULL').run(g.sub, u.id);
    }
    if (!u) throw new A.AuthError('No account for that Google account yet. Create one first.', 404);
    return startSession(req, res, u);
  }

  const email = String(b.email || '').trim().toLowerCase();
  const password = String(b.password || '');
  if (!email || !password || password.length > 200) throw new A.AuthError('Wrong email or password.', 401);
  if (!A.rateOk('sie:' + email, 10, 15 * 60e3)) return fail(res, 429, 'Too many tries. Wait a few minutes and try again.');
  const u = db.prepare('SELECT * FROM users WHERE email=?').get(email);
  if (!u || !u.pass_hash) {
    await A.dummyVerify(password);
    if (u && !u.pass_hash) throw new A.AuthError('That account signs in with Google.', 401);
    throw new A.AuthError('Wrong email or password.', 401);
  }
  if (!(await A.verifyPassword(password, u.pass_hash))) throw new A.AuthError('Wrong email or password.', 401);
  return startSession(req, res, u);
}

async function api(req, res, pathname) {
  if (pathname === '/api/me' && req.method === 'GET') {
    const s = A.sessionFromRequest(req);
    return json(res, 200, { user: s ? s.user : null }, s && s.refreshed ? { 'Set-Cookie': A.setCookie(s.token) } : undefined);
  }
  if (req.method === 'POST' && pathname.startsWith('/api/auth/')) {
    if (!sameOrigin(req)) return fail(res, 403, 'Bad request.');
    if (pathname === '/api/auth/signup') return signup(req, res);
    if (pathname === '/api/auth/signin') return signin(req, res);
    if (pathname === '/api/auth/signout') {
      A.destroySession(req);
      return json(res, 200, { ok: true }, { 'Set-Cookie': A.clearCookie() });
    }
  }
  return fail(res, 404, 'Not found.');
}

/* ---------------- static files ---------------- */
// Only these are ever served: top-level .html pages and the folders below.
// server/, data/, package.json, .env, .git etc. are never reachable.
const PUBLIC_DIRS = new Set(['css', 'js', 'assets', 'games']);
// reachable while signed out:
const isPublic = (p) => p === '/signin' || p === '/signin.html' || p === '/favicon.ico' ||
  p.startsWith('/css/') || p.startsWith('/js/') || p.startsWith('/assets/');

function findFile(pathname) {
  let p = pathname;
  if (p === '/') p = '/index.html';
  if (p === '/favicon.ico') p = '/assets/favicon.png';
  const parts = p.split('/').filter(Boolean);
  if (!parts.length || parts.some((x) => x === '..' || x.startsWith('.') || x.includes('\0') || x.includes('\\'))) return null;
  const tries = [];
  if (parts.length === 1) {
    if (parts[0] !== '404.html' && parts[0] !== '404') tries.push(parts[0].endsWith('.html') ? parts[0] : (path.extname(parts[0]) ? null : parts[0] + '.html'));
  } else if (PUBLIC_DIRS.has(parts[0])) {
    tries.push(parts.join('/'), parts.join('/') + '/index.html', parts.join('/') + '.html');
  }
  for (const t of tries) {
    if (!t) continue;
    const f = path.join(ROOT, t);
    if (!f.startsWith(ROOT + path.sep)) continue;
    try { const st = fs.statSync(f); if (st.isFile()) return { file: f, st }; } catch {}
  }
  return null;
}
function sendFile(req, res, file, st, status = 200) {
  const ext = path.extname(file).toLowerCase();
  const isPage = ext === '.html';
  const cache = isPage || !PROD ? 'no-cache' : (ext === '.css' || ext === '.js' ? 'public, max-age=300' : 'public, max-age=86400');
  const lm = st.mtime.toUTCString();
  if (status === 200 && req.headers['if-modified-since'] === lm) { res.writeHead(304, baseHeaders({ 'Cache-Control': cache })); return res.end(); }
  res.writeHead(status, baseHeaders({
    'Content-Type': MIME[ext] || 'application/octet-stream', 'Content-Length': st.size,
    'Cache-Control': cache, 'Last-Modified': lm,
  }));
  if (req.method === 'HEAD') return res.end();
  fs.createReadStream(file).pipe(res);
}

/* ---------------- server ---------------- */
const server = http.createServer(async (req, res) => {
  // if we answered before the whole body arrived (e.g. 413), drop the connection once the reply is out
  res.on('finish', () => { if (!req.complete) req.destroy(); });
  try {
    let pathname;
    try { pathname = decodeURIComponent(new URL(req.url, 'http://x').pathname); } catch { return fail(res, 400, 'Bad request.'); }

    if (pathname === '/config.js') {
      const c = { googleClientId: A.cfg.googleClientId, needInvite: A.cfg.inviteRequired };
      res.writeHead(200, baseHeaders({ 'Content-Type': MIME['.js'], 'Cache-Control': 'no-store' }));
      return res.end('window.SHZ_CONFIG=' + JSON.stringify(c) + ';');
    }
    if (pathname.startsWith('/api/')) return await api(req, res, pathname);

    if (req.method !== 'GET' && req.method !== 'HEAD') { res.writeHead(405, baseHeaders({ Allow: 'GET, HEAD' })); return res.end(); }

    // Everything needs an account except the sign-in page and the css/js/assets it uses.
    // (Unknown URLs are gated too, so signed-out visitors can't probe which pages exist.)
    if (!isPublic(pathname) && !A.sessionFromRequest(req)) {
      const next = pathname + (new URL(req.url, 'http://x').search || '');
      res.writeHead(302, baseHeaders({ Location: '/signin' + (next === '/' ? '' : '?next=' + encodeURIComponent(next)), 'Cache-Control': 'no-store' }));
      return res.end();
    }
    const hit = findFile(pathname);
    if (hit) return sendFile(req, res, hit.file, hit.st);
    const nf = path.join(ROOT, '404.html');
    return sendFile(req, res, nf, fs.statSync(nf), 404);
  } catch (e) {
    if (e instanceof A.AuthError) return fail(res, e.status, e.message);
    console.error(e);
    if (!res.headersSent) fail(res, 500, 'Something went wrong. Try again in a minute.');
    else res.end();
  }
});

if (require.main === module) {
  if (!PROD && !db.prepare('SELECT 1 FROM users LIMIT 1').get() && !db.prepare('SELECT 1 FROM invites LIMIT 1').get()) {
    db.prepare('INSERT INTO invites(code,uses_left,note,created_at) VALUES(?,?,?,?)').run('dev', 1000, 'local testing', A.now());
    console.log('Dev mode: created invite code "dev" (the first account you make becomes admin).');
  }
  server.listen(PORT, TRUST_PROXY ? '127.0.0.1' : '0.0.0.0', () => console.log(`shizzlers.au on http://localhost:${PORT}  (${PROD ? 'production' : 'development'})`));
}
module.exports = server;
