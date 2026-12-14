'use strict';
// Explicit local recovery for the two coursework accounts only.
const { randomBytes } = require('node:crypto');
const { spawnSync } = require('node:child_process');
const path = require('node:path');
const assert = require('node:assert/strict');
const names = ['developer', 'photographer'];

async function resetPasswords(pool, bcrypt, generate = () => randomBytes(18).toString('base64url')) {
  const conn = await pool.getConnection();
  const credentials = {};
  let started = false;
  try {
    await conn.beginTransaction();
    started = true;
    const [[db]] = await conn.execute('SELECT DATABASE() AS name');
    assert.equal(db.name, 'katya_photography', 'Unexpected database. Nothing changed.');
    const [accounts] = await conn.execute('SELECT id, username FROM admins ORDER BY username FOR UPDATE');
    assert.deepEqual(accounts.map(a => a.username), names, 'Expected exactly the two coursework admin accounts. Nothing changed.');
    for (const account of accounts) {
      const password = generate();
      assert(/^[A-Za-z0-9_-]{24}$/.test(password), 'Invalid generated password.');
      const hash = await bcrypt.hash(password, 12);
      const [result] = await conn.execute('UPDATE admins SET password_hash=? WHERE id=? AND username=?', [hash, account.id, account.username]);
      assert.equal(result.affectedRows, 1, 'Unexpected update result.');
      const [[stored]] = await conn.execute('SELECT password_hash FROM admins WHERE id=?', [account.id]);
      assert(stored && await bcrypt.compare(password, stored.password_hash), `Database password round-trip failed for ${account.username}.`);
      credentials[account.username] = password;
    }
    await conn.commit();
    started = false;
    return credentials;
  } catch (err) {
    if (started) await conn.rollback();
    throw err;
  } finally { conn.release(); }
}
async function main() {
  if (!process.argv.includes('--confirm')) throw new Error('Use --confirm to replace both existing admin passwords.');
  const { loadConfig } = require('./config');
  const { createPool } = require('./db');
  const bcrypt = require('bcryptjs');
  const config = loadConfig();
  assert.equal(config.db.host, '127.0.0.1', 'Only local database recovery is supported.');
  assert.equal(config.db.database, 'katya_photography', 'Unexpected database configuration.');
  const health = await fetch('http://127.0.0.1:3001/api/health', { signal: AbortSignal.timeout(5000) });
  const info = await health.json();
  assert(health.ok && info.name === 'katya_photography' && info.database === 'connected', 'Start the local M06 backend first.');
  const pool = createPool(config.db);
  let credentials;
  try { credentials = await resetPasswords(pool, bcrypt); }
  finally { await pool.end(); }
  console.log('PASS: both new passwords match hashes read back from MySQL; changes committed.');
  console.log('NEW PASSWORDS - save privately; do not screenshot or share these lines:');
  for (const name of names) console.log(`${name}: ${credentials[name]}`);
  console.log('Old passwords are no longer valid.');
  console.log('\n--- M06 API verification (safe to screenshot below this line) ---');
  const result = spawnSync(process.execPath, [path.join(__dirname, 'verify-m06.js')], {
    input: JSON.stringify(credentials), encoding: 'utf8', stdio: ['pipe', 'inherit', 'inherit'], windowsHide: true
  });
  if (result.error || result.status !== 0) {
    console.error('API verification failed. New passwords are already saved in MySQL; do not reset again before reviewing the error.');
    process.exitCode = 1;
  }
}
if (require.main === module) main().catch(err => {
  console.error('Recovery stopped:', err.code === 'ERR_ASSERTION' ? err.message : err.code || err.message);
  process.exitCode = 1;
});
module.exports = { resetPasswords };
