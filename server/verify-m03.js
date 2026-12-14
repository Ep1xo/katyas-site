'use strict';
// Local HTTP + SQL integration tests. Synthetic data only; root is used solely
// to delete this run's test records, never by the Express application.
const { randomBytes, createHash } = require('node:crypto');
const { spawnSync } = require('node:child_process');
const { loadConfig } = require('./config');
const { createPool } = require('./db');
const { addDays, kyivNow } = require('./services/calendar');

const marker = randomBytes(12).toString('hex');
const email = `m03-${marker}@example.invalid`;
let passes = 0;
function check(condition, message) { if (!condition) throw new Error(message); }
function pass(message) { console.log(`PASS ${++passes}: ${message}`); }
async function request(base, path, method = 'GET', body, token) {
  const headers = {};
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  if (token) headers.Authorization = `Bearer ${token}`;
  const response = await fetch(base + path, { method, headers, body: body === undefined ? undefined : JSON.stringify(body), signal: AbortSignal.timeout(10000) });
  return { status: response.status, data: await response.json() };
}
function expect(response, status, code) {
  check(response.status === status, `Expected HTTP ${status}, received ${response.status} (${response.data?.code || 'no code'})`);
  if (code) check(response.data?.code === code, `Expected ${code}, received ${response.data?.code || 'no code'}`);
}
async function cleanup(pool, config) {
  const [[count]] = await pool.execute('SELECT COUNT(*) AS n FROM bookings WHERE email=?', [email]);
  if (!Number(count.n)) return;
  // Even if root cleanup fails, no synthetic active reservation should remain.
  await pool.execute("UPDATE bookings SET status='cancelled' WHERE email=? AND status='booked'", [email]);
  const exe = process.env.MYSQL_EXE || 'C:\\Program Files\\MySQL\\MySQL Server 26.10\\bin\\mysql.exe';
  console.log('Cleanup: enter the existing MySQL ROOT password (only synthetic M03 records are removed).');
  // email is generated internally from random hex; no user input in SQL.
  const sql = `DELETE FROM katya_photography.bookings WHERE email='${email}';`;
  const result = spawnSync(exe, ['--protocol=TCP', '--default-character-set=utf8mb4', '-h', config.db.host, '-P', String(config.db.port), '-u', 'root', '-p', '-e', sql], { stdio: 'inherit', windowsHide: false });
  if (result.error || result.status !== 0) throw new Error(`Cleanup failed. Test records cancelled; remove only records with email ${email}.`);
  const [[remaining]] = await pool.execute('SELECT COUNT(*) AS n FROM bookings WHERE email=?', [email]);
  check(Number(remaining.n) === 0, 'Synthetic records were not removed');
}
async function main() {
  const config = loadConfig();
  check(config.db.host === '127.0.0.1' && config.db.database === 'katya_photography' && config.host === '127.0.0.1', 'Run only against the local coursework database');
  const base = `http://127.0.0.1:${config.port}`;
  const pool = createPool(config.db);
  const req = (...args) => request(base, ...args);
  const availability = async date => {
    const response = await req(`/api/availability?date=${date}`);
    expect(response, 200); return response.data.slots;
  };
  const get = token => req('/api/bookings/manage', 'GET', undefined, token);
  const create = data => req('/api/bookings', 'POST', data);
  const edit = (token, data) => req('/api/bookings/manage', 'PATCH', data, token);
  try {
    const health = await req('/api/health'); expect(health, 200);
    check(health.data.database === 'connected' && health.data.name === config.db.database, 'Wrong API database');
    const types = await req('/api/photo-types'); expect(types, 200);
    check(types.data.length === 7, 'Seven photo types expected');
    const today = kyivNow().date;
    let first, second;
    for (let i = 1; i < 30 && !second; i++) {
      const date = addDays(today, i);
      const slots = (await availability(date)).filter(s => s.available);
      if (!first && slots.length >= 2) first = { date, slots };
      else if (first && slots.length) second = { date, slots };
    }
    check(first && second, 'Need two free slots on one future day and one on another day');
    const [a, b] = first.slots;
    const c = second.slots[0];
    const form = { photoTypeId: types.data[0].id, date: first.date, slotId: a.id, clientName: 'M03 QA client', phone: '+380 501234567', email, socialContact: '', comment: 'Synthetic QA' };
    pass('API connected; free test slots found');
    expect(await create({ ...form, phone: 'invalid' }), 400, 'INVALID_BOOKING');
    expect(await create({ ...form, date: addDays(today, -1) }), 400, 'INVALID_DATE');
    expect(await create({ ...form, date: second.date }), 409, 'SLOT_UNAVAILABLE');
    expect(await create({ ...form, photoTypeId: 4294967295 }), 400, 'INVALID_PHOTO_TYPE');
    pass('invalid contacts, past date, wrong-day slot and unknown type rejected');
    const attempts = await Promise.all([create(form), create(form)]);
    check(attempts.filter(r => r.status === 201).length === 1 && attempts.filter(r => r.status === 409 && r.data.code === 'SLOT_UNAVAILABLE').length === 1, 'Concurrent creation did not produce exactly one booking and one slot conflict');
    const created = attempts.find(r => r.status === 201).data;
    check(created.status === 'booked' && /^[a-f0-9]{64}$/.test(created.editToken), 'Missing booked status or secure edit token');
    pass('two concurrent requests: one HTTP 201 and one HTTP 409');
    const [[stored]] = await pool.execute('SELECT id, status, edit_token_hash FROM bookings WHERE id=? AND email=?', [created.id, email]);
    check(stored?.status === 'booked' && Buffer.isBuffer(stored.edit_token_hash) && stored.edit_token_hash.equals(createHash('sha256').update(created.editToken).digest()), 'Booking or token hash not stored correctly');
    const [[active]] = await pool.execute("SELECT COUNT(*) AS n FROM bookings WHERE email=? AND status='booked'", [email]);
    check(Number(active.n) === 1, 'Duplicate test booking persisted');
    pass('MySQL persisted one record and only SHA-256 token hash');
    expect(await get(), 401, 'TOKEN_REQUIRED');
    expect(await get('0'.repeat(64)), 404, 'BOOKING_NOT_FOUND');
    const own = await get(created.editToken); expect(own, 200);
    check(own.data.id === created.id && own.data.email === email && own.data.editable && !Object.hasOwn(own.data, 'edit_token_hash') && !Object.hasOwn(own.data, 'editToken'), 'Incorrect private booking response');
    pass('private record accessible only with valid secret token');
    check((await availability(first.date)).find(s => s.id === a.id)?.available === false, 'Booked slot still available');
    pass('booked slot removed from availability');
    const other = await create({ ...form, slotId: b.id, clientName: 'M03 QA other' }); expect(other, 201);
    const denied = await edit(created.editToken, { ...form, slotId: b.id }); expect(denied, 409, 'SLOT_UNAVAILABLE');
    const afterDenied = await get(created.editToken); expect(afterDenied, 200);
    check(afterDenied.data.slotId === a.id, 'Failed edit changed original booking');
    pass('occupied target rejected; original booking retained');
    const moved = { ...form, date: second.date, slotId: c.id, clientName: 'M03 QA edited', comment: 'Moved by client' };
    const change = await edit(created.editToken, moved); expect(change, 200);
    check(change.data.changed && change.data.booking.id === created.id && change.data.booking.slotId === c.id, 'Move did not update the same record');
    const reread = await get(created.editToken); expect(reread, 200);
    check(reread.data.slotId === c.id && reread.data.comment === moved.comment, 'Edited values not persisted');
    check((await availability(first.date)).find(s => s.id === a.id)?.available === true && (await availability(second.date)).find(s => s.id === c.id)?.available === false, 'Slot transfer inconsistent');
    pass('reschedule across dates persisted; old slot released and new slot reserved');
    const noop = await edit(created.editToken, moved); expect(noop, 200);
    check(noop.data.changed === false, 'Unchanged request reported as changed');
    expect(await edit(created.editToken, { ...moved, email: 'other@example.invalid' }), 400, 'EMAIL_IMMUTABLE');
    pass('unchanged edit and immutable email handled correctly');
    // Simulate the future admin cancellation on this synthetic record only.
    await pool.execute("UPDATE bookings SET status='cancelled' WHERE id=? AND email=?", [created.id, email]);
    const cancelled = await get(created.editToken); expect(cancelled, 200);
    check(cancelled.data.status === 'cancelled' && !cancelled.data.editable, 'Cancelled record not marked read-only');
    expect(await edit(created.editToken, moved), 409, 'BOOKING_NOT_EDITABLE');
    check((await availability(second.date)).find(s => s.id === c.id)?.available === true, 'Cancelled slot not released');
    pass('cancelled booking is read-only and its slot is free');
  } finally {
    try { await cleanup(pool, config); } finally { await pool.end(); }
  }
  pass('synthetic test records removed; no active QA bookings retained');
  console.log(`M03: ${passes}/11 integration checks passed.`);
}
main().catch(err => { console.error('M03 verification failed:', err.message); process.exitCode = 1; });
