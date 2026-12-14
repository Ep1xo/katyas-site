'use strict';
// Rotate the disclosed developer credential locally, then run the original M07 QA.
const assert = require('node:assert/strict');
const { randomBytes } = require('node:crypto');
const { spawnSync } = require('node:child_process');
const path = require('node:path');

async function rotateDeveloper(pool, bcrypt, generate = () => randomBytes(18).toString('base64url')) {
  const conn = await pool.getConnection();
  let started = false;
  try {
    await conn.beginTransaction(); started = true;
    const [[db]] = await conn.execute('SELECT DATABASE() AS name');
    assert.equal(db.name, 'katya_photography', 'Unexpected database; no changes made.');
    const [[account]] = await conn.execute('SELECT id FROM admins WHERE username=? FOR UPDATE', ['developer']);
    assert(account, 'Developer account not found.');
    const password = generate();
    assert(/^[A-Za-z0-9_-]{24}$/.test(password), 'Invalid generated password.');
    const hash = await bcrypt.hash(password, 12);
    const [result] = await conn.execute('UPDATE admins SET password_hash=? WHERE id=? AND username=?', [hash, account.id, 'developer']);
    assert.equal(result.affectedRows, 1, 'Unexpected update result.');
    const [[stored]] = await conn.execute('SELECT password_hash FROM admins WHERE id=?', [account.id]);
    assert(stored && await bcrypt.compare(password, stored.password_hash), 'Password does not match stored hash.');
    await conn.commit(); started = false;
    return password;
  } catch (error) {
    if (started) await conn.rollback();
    throw error;
  } finally { conn.release(); }
}
async function main() {
  if (!process.argv.includes('--confirm')) throw new Error('Use --confirm to replace the developer password.');
  const { loadConfig } = require('./config');
  const { createPool } = require('./db');
  const bcrypt = require('bcryptjs');
  const config = loadConfig();
  assert.equal(config.db.host, '127.0.0.1');
  assert.equal(config.db.database, 'katya_photography');
  assert.equal(config.host, '127.0.0.1');
  const health = await fetch(`http://127.0.0.1:${config.port}/api/health`, { signal: AbortSignal.timeout(5000) });
  const info = await health.json();
  assert(health.ok && info.name === 'katya_photography' && info.database === 'connected', 'Start local backend first.');
  const pool = createPool(config.db);
  let password;
  try { password = await rotateDeveloper(pool, bcrypt); } finally { await pool.end(); }
  console.log('PASS: new developer password verified against MySQL. Photographer account unchanged.');
  console.log('NEW DEVELOPER PASSWORD (save privately, do not screenshot):');
  console.log(password);
  console.log('\n--- M07 API verification: screenshot only below this line ---');
  const result = spawnSync(process.execPath, [path.join(__dirname, 'verify-m07.js')], {
    input: JSON.stringify(password), encoding: 'utf8', stdio: ['pipe', 'inherit', 'inherit'], windowsHide: true
  });
  if (result.error || result.status !== 0) {
    console.error('M07 verification did not finish successfully. New password remains valid in MySQL. Do not run recovery again before reviewing the result.');
    process.exitCode = 1;
  }
}
if (require.main === module) main().catch(err => {
  console.error('Recovery stopped:', err.code === 'ERR_ASSERTION' ? err.message : err.code || err.name);
  process.exitCode = 1;
});
module.exports = { rotateDeveloper };
