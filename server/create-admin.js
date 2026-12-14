'use strict';
// Provision only the two local admin accounts, never reset existing passwords implicitly.
const fs = require('node:fs');
const path = require('node:path');
const { parseEnv } = require('node:util');
const { randomBytes } = require('node:crypto');
const bcrypt = require('bcryptjs');
const { loadConfig } = require('./config');
const { createPool } = require('./db');
const { validSecret } = require('./services/AdminAuth');
const names = ['photographer', 'developer'];
async function main() {
  const file = path.join(__dirname, '.env');
  if (!fs.existsSync(file)) throw new Error('Missing server/.env. Run M02 setup first.');
  const existing = fs.readFileSync(file, 'utf8');
  const values = parseEnv(existing);
  if (values.ADMIN_JWT_SECRET && !validSecret(values.ADMIN_JWT_SECRET)) throw new Error('Invalid ADMIN_JWT_SECRET in .env; not changed.');
  if (!values.ADMIN_JWT_SECRET) {
    const secret = randomBytes(32).toString('hex');
    // Preserve every existing DB credential and comment.
    if (/^ADMIN_JWT_SECRET\s*=/m.test(existing)) {
      fs.writeFileSync(file, existing.replace(/^ADMIN_JWT_SECRET\s*=.*$/m, `ADMIN_JWT_SECRET=${secret}`), { mode: 0o600 });
    } else fs.appendFileSync(file, `\nADMIN_JWT_SECRET=${secret}\n`, { mode: 0o600 });
  }
  const config = loadConfig();
  const pool = createPool(config.db);
  try {
    for (const username of names) {
      const [[row]] = await pool.execute('SELECT id FROM admins WHERE username=? LIMIT 1', [username]);
      if (row) { console.log(`${username}: already exists (password unchanged)`); continue; }
      const password = randomBytes(18).toString('base64url');
      const hash = await bcrypt.hash(password, 12);
      await pool.execute('INSERT INTO admins (username, password_hash) VALUES (?, ?)', [username, hash]);
      console.log(`${username}: ${password}`);
    }
    console.log('M06: accounts ready. Save NEW passwords privately. Do not share this terminal or take screenshots of it.');
  } finally { await pool.end(); }
}
main().catch(err => { console.error('Admin setup failed:', err.code || (err.message.startsWith('Missing') || err.message.startsWith('Invalid') ? err.message : err.name)); process.exitCode = 1; });
