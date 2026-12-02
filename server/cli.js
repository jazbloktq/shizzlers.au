'use strict';
// npm run invite [uses] [note]   make an invite code
// npm run admin you@email.com    make someone an admin
// npm run users                  list accounts
const crypto = require('crypto');
const db = require('./db');
const [, , cmd, ...args] = process.argv;
const now = () => Math.floor(Date.now() / 1000);

if (cmd === 'invite') {
  const uses = Math.max(1, parseInt(args[0], 10) || 1);
  const note = args.slice(1).join(' ') || null;
  const code = crypto.randomBytes(5).toString('hex');
  db.prepare('INSERT INTO invites(code,uses_left,note,created_at) VALUES(?,?,?,?)').run(code, uses, note, now());
  console.log(`Invite code: ${code}   (${uses} use${uses === 1 ? '' : 's'})`);
} else if (cmd === 'admin') {
  const email = String(args[0] || '').toLowerCase();
  const r = db.prepare('UPDATE users SET is_admin=1 WHERE email=?').run(email);
  console.log(r.changes ? `${email} is now an admin.` : `No account with email ${email}.`);
} else if (cmd === 'users') {
  const rows = db.prepare('SELECT id,display_name,email,is_admin,created_at FROM users ORDER BY id').all();
  rows.forEach((u) => console.log(`${u.id}\t${u.display_name}\t${u.email}\t${u.is_admin ? 'admin' : ''}\t${new Date(u.created_at * 1000).toISOString().slice(0, 10)}`));
  if (!rows.length) console.log('No users yet.');
} else {
  console.log('Usage: npm run invite [uses] [note] | npm run admin <email> | npm run users');
}
