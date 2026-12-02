'use strict';
// npm test: runs the server against a throwaway database and checks the whole sign-in/sign-up flow.
const os = require('os'), path = require('path'), fs = require('fs'), http = require('http'), crypto = require('crypto');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'shz-'));
process.env.DB_PATH = path.join(tmp, 't.db');
process.env.NODE_ENV = 'development';
process.env.GOOGLE_CLIENT_ID = 'test-client';

const { publicKey, privateKey } = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 });
const jwk = Object.assign(publicKey.export({ format: 'jwk' }), { kid: 'k1', alg: 'RS256', use: 'sig' });
const certs = http.createServer((q, r) => { r.setHeader('Cache-Control', 'max-age=600'); r.setHeader('Content-Type', 'application/json'); r.end(JSON.stringify({ keys: [jwk] })); });

function idToken(over = {}, key = privateKey) {
  const b = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
  const head = b({ alg: 'RS256', kid: 'k1', typ: 'JWT' });
  const pay = b(Object.assign({ iss: 'https://accounts.google.com', aud: 'test-client', sub: 'g-123', email: 'gee@example.com', email_verified: true, name: 'Gee Person', exp: Math.floor(Date.now() / 1000) + 600 }, over));
  const sig = crypto.sign('RSA-SHA256', Buffer.from(head + '.' + pay), key).toString('base64url');
  return `${head}.${pay}.${sig}`;
}

let pass = 0, failed = 0;
const ok = (c, name, extra) => { if (c) { pass++; console.log('  ok   ' + name); } else { failed++; console.log('  FAIL ' + name + (extra ? '  -> ' + extra : '')); } };

(async () => {
  await new Promise((r) => certs.listen(0, '127.0.0.1', r));
  process.env.GOOGLE_CERTS_URL = `http://127.0.0.1:${certs.address().port}/`;
  const server = require('./index'); const db = require('./db');
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${server.address().port}`;
  db.prepare('INSERT INTO invites(code,uses_left,created_at) VALUES(?,?,?)').run('dev', 100, 1);
  db.prepare('INSERT INTO invites(code,uses_left,created_at) VALUES(?,?,?)').run('once', 1, 1);

  let jar = '';
  const call = async (method, url, body, headers = {}) => {
    const r = await fetch(base + url, { method, redirect: 'manual', headers: Object.assign(body !== undefined ? { 'Content-Type': 'application/json' } : {}, jar ? { Cookie: jar } : {}, headers), body: body !== undefined ? (typeof body === 'string' ? body : JSON.stringify(body)) : undefined });
    const sc = r.headers.get('set-cookie');
    if (sc) { const v = sc.split(';')[0]; jar = /=$/.test(v) ? '' : v; }
    let j = null; try { j = await r.clone().json(); } catch {}
    return { s: r.status, j, h: r.headers, sc };
  };
  const T = { version: '2026-12-02', at: new Date().toISOString() };
  const su = (o = {}) => Object.assign({ invite: 'dev', displayName: 'Sam', realName: 'Sam Smith', email: 'sam@example.com', password: 'correct horse', terms: T }, o);

  console.log('signed out: everything is gated');
  for (const [p, want] of [['/signin', 200], ['/css/style.css', 200], ['/css/signin.css', 200], ['/js/auth.js', 200], ['/js/transition.js', 200], ['/assets/favicon.png', 200], ['/favicon.ico', 200], ['/config.js', 200],
    ['/', 302], ['/index.html', 302], ['/games', 302], ['/vpn', 302], ['/nope', 302], ['/404', 302], ['/games/x/index.html', 302], ['/server/index.js', 302], ['/.env', 302], ['/package.json', 302]]) {
    const r = await call('GET', p); ok(r.s === want, `anonymous GET ${p} -> ${want}`, r.s);
  }
  let g = await call('GET', '/'); ok(g.h.get('location') === '/signin', '/ redirects to /signin', g.h.get('location'));
  g = await call('GET', '/games?x=1'); ok(g.h.get('location') === '/signin?next=' + encodeURIComponent('/games?x=1'), 'remembers where you were going', g.h.get('location'));
  ok((await call('GET', '/')).h.get('content-security-policy'), 'CSP header sent');

  console.log('signup');
  let r = await call('GET', '/api/me'); ok(r.j.user === null, 'anonymous /api/me -> null');
  r = await call('POST', '/api/auth/signup', su({ invite: 'nope' })); ok(r.s === 400 && /invite/i.test(r.j.error), 'bad invite rejected', JSON.stringify(r.j));
  r = await call('POST', '/api/auth/signup', su({ invite: '' })); ok(r.s === 400, 'missing invite rejected');
  r = await call('POST', '/api/auth/signup', su({ password: 'short' })); ok(r.s === 400, 'short password rejected');
  r = await call('POST', '/api/auth/signup', su({ displayName: 'x' })); ok(r.s === 400, 'short display name rejected');
  r = await call('POST', '/api/auth/signup', su({ displayName: 'admin' })); ok(r.s === 400, 'reserved display name rejected');
  r = await call('POST', '/api/auth/signup', su({ email: 'nope' })); ok(r.s === 400, 'bad email rejected');
  r = await call('POST', '/api/auth/signup', su({ terms: undefined })); ok(r.s === 400, 'terms required');
  ok(db.prepare('SELECT uses_left FROM invites WHERE code=?').get('dev').uses_left === 100, 'failed signups do not use up the invite');
  r = await call('POST', '/api/auth/signup', su());
  ok(r.s === 200 && r.j.ok && r.j.name === 'Sam', 'signup works', JSON.stringify(r.j));
  ok(/HttpOnly/.test(r.sc) && /SameSite=Lax/.test(r.sc), 'cookie is HttpOnly + SameSite=Lax');
  r = await call('GET', '/api/me'); ok(r.j.user && r.j.user.displayName === 'Sam' && r.j.user.isAdmin === true, 'auto sign-in: /api/me returns the user; first account is admin', JSON.stringify(r.j));
  ok(!JSON.stringify(r.j).includes('sam@example.com'), '/api/me does not leak email');
  console.log('signed in: pages');
  for (const [p, want] of [['/', 200], ['/signin', 200], ['/games', 404], ['/nope', 404], ['/404', 404], ['/server/index.js', 404], ['/server/db.js', 404], ['/package.json', 404], ['/.env', 404], ['/data/t.db', 404], ['/js/../server/auth.js', 404], ['/%2e%2e/package.json', 404]]) {
    const r = await call('GET', p); ok(r.s === want, `signed-in GET ${p} -> ${want}`, r.s);
  }
  ok(/Not here yet/.test(await (await fetch(base + '/nope', { headers: { Cookie: jar } })).text()), '404 page is the styled one');
  ok(/transition\.js/.test(await (await fetch(base + '/nope', { headers: { Cookie: jar } })).text()), '404 page loads the transition script');
  const row = db.prepare('SELECT pass_hash FROM users WHERE id=1').get(); ok(row.pass_hash.startsWith('s1$') && !row.pass_hash.includes('correct horse'), 'password stored hashed');

  console.log('signout / signin');
  r = await call('POST', '/api/auth/signout', {}); ok(r.s === 200, 'signout');
  r = await call('GET', '/api/me'); ok(r.j.user === null, 'signed out');
  r = await call('POST', '/api/auth/signup', su({ displayName: 'Other', realName: 'Other One' })); ok(r.s === 400 && /already/.test(r.j.error), 'duplicate email rejected');
  r = await call('POST', '/api/auth/signup', su({ email: 'o@example.com', displayName: 'sam' })); ok(r.s === 400 && /taken/.test(r.j.error), 'duplicate display name (any case) rejected');
  r = await call('POST', '/api/auth/signin', { email: 'sam@example.com', password: 'wrong wrong' }); ok(r.s === 401, 'wrong password -> 401');
  r = await call('POST', '/api/auth/signin', { email: 'nobody@example.com', password: 'whatever12' }); ok(r.s === 401 && r.j.error === 'Wrong email or password.', 'unknown email -> same error');
  r = await call('POST', '/api/auth/signin', { email: ' SAM@Example.com ', password: 'correct horse' }); ok(r.s === 200 && r.j.name === 'Sam', 'signin works (email case/space insensitive)');
  r = await call('GET', '/api/me'); ok(r.j.user && r.j.user.displayName === 'Sam', 'signed in again');

  console.log('sessions');
  db.prepare('UPDATE sessions SET expires_at=?').run(Math.floor(Date.now() / 1000) + 86400);
  r = await call('GET', '/api/me'); ok(r.j.user && /shz_session=/.test(r.sc || ''), 'old session is renewed (sliding expiry)');
  db.prepare('UPDATE sessions SET expires_at=?').run(Math.floor(Date.now() / 1000) - 5);
  r = await call('GET', '/api/me'); ok(r.j.user === null, 'expired session rejected');
  jar = 'shz_session=garbage'; r = await call('GET', '/api/me'); ok(r.j.user === null, 'garbage cookie rejected'); jar = '';

  console.log('request checks');
  r = await call('POST', '/api/auth/signin', { email: 'sam@example.com', password: 'correct horse' }, { Origin: 'http://evil.example' }); ok(r.s === 403, 'cross-origin POST blocked');
  r = await call('POST', '/api/auth/signin', 'email=a&password=b', { 'Content-Type': 'application/x-www-form-urlencoded' }); ok(r.s === 415, 'non-JSON POST refused');
  r = await call('POST', '/api/auth/signin', '{bad json', {}); ok(r.s === 400, 'bad JSON refused');
  r = await call('POST', '/api/auth/signin', 'x'.repeat(30000)); ok(r.s === 413 || r.s === 400, 'oversized body refused', r.s);

  console.log('invite codes');
  r = await call('POST', '/api/auth/signup', su({ invite: 'once', email: 'a@example.com', displayName: 'Aaa' })); ok(r.s === 200, 'single-use invite works once');
  r = await call('POST', '/api/auth/signup', su({ invite: 'once', email: 'b@example.com', displayName: 'Bbb' })); ok(r.s === 400, 'single-use invite refused the second time');

  console.log('google');
  jar = '';
  r = await call('POST', '/api/auth/signin', { google: idToken() }); ok(r.s === 404, 'google signin with no account -> asks to create one', JSON.stringify(r.j));
  r = await call('POST', '/api/auth/signup', { invite: 'dev', displayName: 'Gee', realName: 'Gee Person', email: 'attacker@evil.com', google: idToken(), terms: T });
  ok(r.s === 200, 'google signup works (no password)', JSON.stringify(r.j));
  ok(db.prepare('SELECT email FROM users WHERE google_sub=?').get('g-123').email === 'gee@example.com', "uses Google's verified email, not the form's");
  r = await call('POST', '/api/auth/signout', {});
  r = await call('POST', '/api/auth/signin', { google: idToken() }); ok(r.s === 200 && r.j.name === 'Gee', 'google signin works');
  r = await call('POST', '/api/auth/signin', { email: 'gee@example.com', password: 'anything12' }); ok(r.s === 401 && /Google/.test(r.j.error), 'google-only account cannot password-login');
  const other = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 }).privateKey;
  for (const [name, tok] of [['forged signature', idToken({}, other)], ['wrong audience', idToken({ aud: 'someone-else' })], ['expired token', idToken({ exp: 1 })], ['unverified email', idToken({ email_verified: false })], ['wrong issuer', idToken({ iss: 'https://evil.example' })], ['garbage', 'a.b.c']]) {
    r = await call('POST', '/api/auth/signin', { google: tok }); ok(r.s === 401, `google ${name} rejected`, r.s);
  }
  // existing password account gets linked on first Google sign-in with the same verified email
  r = await call('POST', '/api/auth/signin', { google: idToken({ sub: 'g-sam', email: 'sam@example.com' }) });
  ok(r.s === 200 && r.j.name === 'Sam', 'google links to existing account with same verified email');

  console.log('rate limits');
  let limited = false;
  for (let i = 0; i < 8; i++) { r = await call('POST', '/api/auth/signup', su({ email: `r${i}@example.com`, displayName: 'R' + i, invite: 'bad' })); if (r.s === 429) limited = true; }
  ok(limited, 'signup is rate limited');
  limited = false;
  for (let i = 0; i < 12; i++) { r = await call('POST', '/api/auth/signin', { email: 'victim@example.com', password: 'guess' + i }); if (r.s === 429) limited = true; }
  ok(limited, 'password guessing is rate limited');

  console.log(`\n${pass} passed, ${failed} failed`);
  server.close(); certs.close(); fs.rmSync(tmp, { recursive: true, force: true });
  process.exit(failed ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
