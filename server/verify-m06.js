'use strict';
// Local read-only API checks. Password input is hidden and no tokens are printed.
const assert = require('node:assert/strict');
const readline = require('node:readline/promises');
const { Writable } = require('node:stream');
const jwt = require('jsonwebtoken');
const bcrypt = require('bcryptjs');
const { loadConfig } = require('./config');
const { createPool } = require('./db');
const base = 'http://127.0.0.1:3001';
async function api(path, { token, body } = {}) {
  const headers = { Accept: 'application/json' };
  if (token) headers.Authorization = `Bearer ${token}`;
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  const res = await fetch(base + path, { headers, method: body === undefined ? 'GET' : 'POST', ...(body === undefined ? {} : { body: JSON.stringify(body) }), signal: AbortSignal.timeout(10000) });
  return { status: res.status, data: await res.json() };
}
async function passwordFor(name) {
  if (!process.stdin.isTTY) throw new Error('Run this script in an interactive terminal.');
  const sink = new Writable({ write(_chunk, _encoding, cb) { cb(); } });
  const rl = readline.createInterface({ input: process.stdin, output: sink, terminal: true, historySize: 0 });
  process.stdout.write(`Password for ${name} (hidden): `);
  try { return await rl.question(''); } finally { rl.close(); process.stdout.write('\n'); }
}
async function main() {
  // Windows PowerShell can supply hidden Read-Host input via stdin.
  // Do not echo, log, or store the supplied passwords.
  let supplied = null;
  if (!process.stdin.isTTY) {
    let raw = '';
    for await (const chunk of process.stdin) {
      raw += chunk.toString();
      if (raw.length > 4096) throw new Error('Invalid password input.');
    }
    try { supplied = JSON.parse(raw); }
    catch { throw new Error('Invalid password input.'); }
    if (!supplied || ['photographer', 'developer'].some(n => typeof supplied[n] !== 'string' || !supplied[n])) {
      throw new Error('Both administrator passwords are required.');
    }
  }
  const config = loadConfig();
  const pool = createPool(config.db);
  try {
    const [rows] = await pool.execute('SELECT username, password_hash FROM admins ORDER BY username');
    assert(rows.length === 2 && rows.map(r => r.username).join(',') === 'developer,photographer' && rows.every(r => /^\$2[aby]\$12\$[./A-Za-z0-9]{53}$/.test(r.password_hash)), 'Expected two admin accounts with bcrypt cost 12 hashes.');
    console.log('PASS 1: two separate admin accounts; bcrypt hashes stored');
    const noToken = await api('/api/admin/me');
    assert(noToken.status === 401, 'Unauthenticated admin access must be denied.');
    console.log('PASS 2: anonymous admin access denied');
    const invalid = await api('/api/admin/login', { body: { username: 'photographer', password: 'invalid-test-password' } });
    assert(invalid.status === 401, `Incorrect password check returned HTTP ${invalid.status}; expected 401.`);
    console.log('PASS 3: incorrect password rejected');
    let lastToken, lastId;
    for (const [i, username] of ['photographer', 'developer'].entries()) {
      const password = supplied ? supplied[username] : await passwordFor(username);
      const login = await api('/api/admin/login', { body: { username, password } });
      if (login.status !== 200) {
        const stored = rows.find(row => row.username === username);
        const matches = await bcrypt.compare(password, stored.password_hash);
        throw new Error(`Login failed for ${username}: HTTP ${login.status}; supplied password matches stored hash: ${matches ? 'YES' : 'NO'}.`);
      }
      assert(login.data.admin?.username === username && typeof login.data.token === 'string', `Unexpected login response for ${username}.`);
      const me = await api('/api/admin/me', { token: login.data.token });
      assert(me.status === 200 && me.data.admin?.username === username && !('password_hash' in me.data.admin) && !('password' in me.data.admin), 'Admin profile did not match or contained private fields.');
      console.log(`PASS ${4 + i}: ${username} login and protected profile`);
      lastToken = login.data.token; lastId = login.data.admin.id;
    }
    const [header, payload, signature] = lastToken.split('.');
    const changed = `${header}.${payload}.${signature[0] === 'A' ? 'B' : 'A'}${signature.slice(1)}`;
    const tampered = await api('/api/admin/me', { token: changed });
    const client = await api('/api/admin/me', { token: 'a'.repeat(64) });
    assert(tampered.status === 401 && client.status === 401, 'Tampered JWT or client booking token accepted.');
    console.log('PASS 6: tampered JWT and booking token rejected');
    const expired = jwt.sign({ role: 'admin' }, config.adminSecret, { algorithm: 'HS256', issuer: 'katya-photography', audience: 'katya-admin', subject: String(lastId), expiresIn: -1 });
    const expiredResponse = await api('/api/admin/me', { token: expired });
    assert(expiredResponse.status === 401, 'Expired JWT accepted.');
    console.log('PASS 7: expired JWT rejected');
    console.log('M06: 7/7 checks passed. No bookings or accounts changed.');
  } finally { await pool.end(); }
}
main().catch(err => { console.error('M06 verification failed:', err.code === 'ERR_ASSERTION' ? err.message : err.code || err.message); process.exitCode = 1; });
