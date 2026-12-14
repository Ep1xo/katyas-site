'use strict';
// Read-only verification using the saved management link, not hard-coded contacts.
const assert = require('node:assert/strict');
const { createHash } = require('node:crypto');
function parseLink(input) {
  const value = input.trim();
  const match = /#\/booking\/edit\/([a-f0-9]{64})$/.exec(value);
  if (!match) throw new Error('Copy the complete saved booking edit link and repeat the command.');
  let url;
  try { url = new URL(value); } catch { throw new Error('Invalid booking link.'); }
  assert(['http:', 'https:'].includes(url.protocol) && ['localhost', '127.0.0.1'].includes(url.hostname), 'Expected a local booking link');
  return match[1];
}
async function verify(token, config, pool, fetchFn = fetch) {
  assert.equal(config.db.host, '127.0.0.1', 'Unexpected DB host');
  assert.equal(config.db.database, 'katya_photography', 'Unexpected database name');
  assert.equal(config.host, '127.0.0.1', 'Unexpected API host');
  const hash = createHash('sha256').update(token, 'ascii').digest();
  const [rows] = await pool.execute(`SELECT b.id, b.slot_id, b.status,
    DATE_FORMAT(d.work_date, '%Y-%m-%d') AS work_date,
    TIME_FORMAT(s.start_time, '%H:%i') AS start_time,
    OCTET_LENGTH(b.edit_token_hash) AS token_hash_bytes
    FROM bookings b JOIN time_slots s ON s.id=b.slot_id
    JOIN work_days d ON d.id=s.work_day_id WHERE b.edit_token_hash=?`, [hash]);
  assert.equal(rows.length, 1, 'No unique booking matches the saved link');
  const row = rows[0];
  assert.equal(row.status, 'booked', 'Booking is not active');
  console.log(`PASS 1: booking #${row.id} persisted in MySQL (${row.work_date} ${row.start_time})`);
  assert.equal(Number(row.token_hash_bytes), 32, 'Unexpected token hash length');
  const base = `http://127.0.0.1:${config.port}`;
  const manage = await fetchFn(`${base}/api/bookings/manage`, { headers: { Authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(8000) });
  assert.equal(manage.status, 200, 'Management API rejected the saved link');
  const booking = await manage.json();
  assert.equal(Number(booking.id), Number(row.id), 'Management API returned a different booking');
  assert.equal(booking.editable, true, 'Booking is no longer editable');
  console.log('PASS 2: secure token hash stored; saved link opens the same booking through API');
  const response = await fetchFn(`${base}/api/availability?date=${row.work_date}`, { signal: AbortSignal.timeout(8000) });
  assert.equal(response.status, 200, 'Availability API did not return HTTP 200');
  const data = await response.json();
  const slot = data.slots.find(s => Number(s.id) === Number(row.slot_id));
  assert(slot && slot.available === false, 'Booked slot must be unavailable');
  console.log('PASS 3: booked slot unavailable through API');
  console.log('M04: 3/3 checks passed. Booking retained for M05 editing.');
}
async function main() {
  if (process.stdin.isTTY) throw new Error('Copy the saved edit link, then use: Get-Clipboard -Raw | node .\\server\\verify-m04.js');
  let input = '';
  for await (const chunk of process.stdin) input += chunk;
  const token = parseLink(input);
  const config = require('./config').loadConfig();
  const pool = require('./db').createPool(config.db);
  try { await verify(token, config, pool); } finally { await pool.end(); }
}
if (require.main === module) main().catch(err => {
  console.error('M04 verification failed:', err.code || 'ERROR', '-', err.code && err.code !== 'ERR_ASSERTION' ? 'Check server/DB availability; no sensitive details printed.' : err.message === 'fetch failed' ? 'Start backend and retry.' : err instanceof assert.AssertionError || !err.code && !err.cause ? err.message : 'Check backend and retry.');
  process.exitCode = 1;
});
module.exports = { parseLink, verify };
