'use strict';
// Read-only verification of the exact saved M04 link after a browser edit.
const assert = require('node:assert/strict');
const { createHash } = require('node:crypto');
const { parseLink } = require('./verify-m04');

async function verify(token, baseline, config, pool, fetchFn = fetch) {
  assert(config.db.host === '127.0.0.1' && config.db.database === 'katya_photography' && config.host === '127.0.0.1', 'Expected local coursework environment');
  const hash = createHash('sha256').update(token, 'ascii').digest();
  const [rows] = await pool.execute(`SELECT b.id, b.slot_id, b.photo_type_id, b.status, b.comment, b.email,
    DATE_FORMAT(d.work_date, '%Y-%m-%d') AS work_date,
    TIME_FORMAT(s.start_time, '%H:%i') AS start_time,
    OCTET_LENGTH(b.edit_token_hash) AS token_hash_bytes
    FROM bookings b JOIN time_slots s ON s.id=b.slot_id
    JOIN work_days d ON d.id=s.work_day_id WHERE b.edit_token_hash=?`, [hash]);
  assert.equal(rows.length, 1, 'Saved link must match one booking');
  const row = rows[0];
  assert.equal(Number(row.id), baseline.id, 'Expected the original M04 booking ID');
  assert.equal(row.status, 'booked', 'Booking is not active');
  assert.equal(Number(row.token_hash_bytes), 32, 'Unexpected token hash length');
  assert(row.work_date !== baseline.date || row.start_time !== baseline.time, 'Change the original date or time in the browser and save first');
  assert.equal(row.comment, 'Тест M05', 'Set the comment to Тест M05 in the browser and save');
  console.log(`PASS 1: original booking #${row.id} updated in MySQL (${row.work_date} ${row.start_time})`);
  const base = `http://127.0.0.1:${config.port}`;
  const manage = await fetchFn(`${base}/api/bookings/manage`, { headers: { Authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(8000) });
  assert.equal(manage.status, 200, 'Management API rejected saved link');
  const booking = await manage.json();
  assert(booking.id === Number(row.id) && booking.slotId === Number(row.slot_id) && booking.photoTypeId === Number(row.photo_type_id) &&
    booking.date === row.work_date && booking.startTime === row.start_time && booking.comment === row.comment &&
    booking.email === row.email && booking.status === row.status && booking.editable === true, 'Management API and MySQL differ');
  console.log('PASS 2: same saved link returns the updated booking through API');
  async function availability(date) {
    const response = await fetchFn(`${base}/api/availability?date=${encodeURIComponent(date)}`, { signal: AbortSignal.timeout(8000) });
    assert.equal(response.status, 200, 'Availability API did not return HTTP 200');
    return response.json();
  }
  const current = await availability(row.work_date);
  assert(current.slots.some(s => Number(s.id) === Number(row.slot_id) && s.available === false), 'New slot must be reserved');
  console.log('PASS 3: new slot is reserved');
  const old = baseline.date === row.work_date ? current : await availability(baseline.date);
  assert(old.slots.some(s => s.startTime === baseline.time && s.available === true), 'Original slot must be free (check whether another booking or blocked day exists)');
  console.log('PASS 4: original slot is available again');
  console.log('M05: 4/4 checks passed. Booking retained for admin testing.');
}
async function main() {
  const [id, date, time] = process.argv.slice(2);
  if (!/^[1-9]\d*$/.test(id || '') || !/^\d{4}-\d{2}-\d{2}$/.test(date || '') || !/^(1[0-7]):00$/.test(time || '')) {
    throw new Error('Specify original booking ID, date and time (YYYY-MM-DD HH:00).');
  }
  if (process.stdin.isTTY) throw new Error('Copy the saved edit link and pipe it from the clipboard.');
  let input = '';
  for await (const chunk of process.stdin) input += chunk;
  const token = parseLink(input);
  const config = require('./config').loadConfig();
  const pool = require('./db').createPool(config.db);
  try { await verify(token, { id: Number(id), date, time }, config, pool); } finally { await pool.end(); }
}
if (require.main === module) main().catch(err => {
  console.error('M05 verification failed:', err instanceof assert.AssertionError || (!err.code && !err.cause && err.message !== 'fetch failed') ? err.message : 'Check backend/DB availability; no sensitive details printed.');
  process.exitCode = 1;
});
module.exports = { verify };
