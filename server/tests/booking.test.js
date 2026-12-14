'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { createHash } = require('node:crypto');
const { BookingService, validateBooking, hashToken, readBearer } = require('../services/BookingService');
const now = { date: '2026-12-14', time: '12:00:00' };
const token = 'a'.repeat(64);
const body = { photoTypeId: '2', slotId: '11', date: '2026-12-15', clientName: '  Test client  ', phone: '+380 501234567', email: 'test@example.invalid', socialContact: '', comment: 'Test' };
function fixture() {
  const calls = [];
  const state = { blocked: false, absentSlot: false, absentType: false, missing: false, error: null,
    current: { id: 5, photo_type_id: 2, slot_id: 11, client_name: 'Test client', phone: body.phone,
      email: body.email, social_contact: null, comment: 'Test', status: 'booked', photo_type_name: 'Love story', work_date: body.date, start_time: '10:00:00' } };
  const conn = {
    beginTransaction: async () => calls.push('begin'),
    commit: async () => calls.push('commit'),
    rollback: async () => calls.push('rollback'),
    release: () => calls.push('release'),
    execute: async (sql, params) => {
      calls.push({ sql, params });
      if (sql.includes('FROM work_days')) return [[{ id: 3, is_blocked: Number(state.blocked) }]];
      if (sql.includes('FROM time_slots')) return [state.absentSlot ? [] : [{ id: params[0], start_time: '10:00:00' }]];
      if (sql.includes('FROM photo_types')) return [state.absentType ? [] : [{ id: params[0], name: 'Love story' }]];
      if (sql.includes('FOR UPDATE')) return [state.missing ? [] : [{ ...state.current }]];
      if (sql.includes('INSERT INTO bookings') || sql.includes('UPDATE bookings')) {
        if (state.error) throw state.error;
        return [{ insertId: 5, affectedRows: 1 }];
      }
      throw new Error('Unexpected mock query');
    }
  };
  const pool = { getConnection: async () => conn, execute: async (sql, params) => {
    calls.push({ sql, params }); return [state.missing ? [] : [{ ...state.current }]];
  } };
  return { calls, state, service: new BookingService(pool, { ensureSchedule: async () => calls.push('schedule') }, () => now) };
}

test('input validation normalizes IDs, names, and optional fields', () => {
  const data = validateBooking(body);
  assert.equal(data.photoTypeId, 2); assert.equal(data.slotId, 11);
  assert.equal(data.clientName, 'Test client'); assert.equal(data.socialContact, null);
  for (const bad of [{ phone: 'abc' }, { email: 'bad' }, { slotId: '-1' }, { clientName: ' ' }, { comment: 'x'.repeat(501) }, { status: 'cancelled' }]) {
    assert.throws(() => validateBooking({ ...body, ...bad }), { publicCode: 'INVALID_BOOKING' });
  }
});
test('token uses SHA-256 and rejects missing or malformed credentials', () => {
  assert.equal(hashToken(token).length, 32);
  assert.deepEqual(hashToken(token), createHash('sha256').update(token).digest());
  assert.equal(readBearer(`Bearer ${token}`), token);
  assert.throws(() => readBearer(undefined), { status: 401 });
  assert.throws(() => readBearer('Bearer invalid'), { status: 404 });
});
test('create locks calendar and commits, storing only a token hash', async () => {
  const { service, calls } = fixture();
  const result = await service.create(body);
  assert.equal(result.status, 'booked'); assert.match(result.editToken, /^[a-f0-9]{64}$/);
  assert.equal(result.booking.id, 5);
  const write = calls.find(c => c.sql?.includes('INSERT INTO bookings'));
  assert.deepEqual(write.params.at(-1), hashToken(result.editToken));
  assert.ok(calls.findIndex(c => c.sql?.includes('FROM work_days')) < calls.indexOf(write));
  assert.deepEqual(calls.slice(-2), ['commit', 'release']);
  assert.equal(Object.hasOwn(result.booking, 'edit_token_hash'), false);
});
test('invalid date rejected without touching DB', async () => {
  const { service, calls } = fixture();
  await assert.rejects(service.create({ ...body, date: '2026-12-13' }), { publicCode: 'INVALID_DATE' });
  assert.equal(calls.length, 0);
});
test('blocked, wrong-day, and past slots are rejected and rolled back', async () => {
  for (const [change, input] of [[{ blocked: true }, body], [{ absentSlot: true }, body], [{}, { ...body, date: now.date }]]) {
    const { service, state, calls } = fixture(); Object.assign(state, change);
    await assert.rejects(service.create(input), { publicCode: 'SLOT_UNAVAILABLE' });
    assert.deepEqual(calls.slice(-2), ['rollback', 'release']);
    assert.ok(!calls.some(c => c.sql?.includes('INSERT INTO bookings')));
  }
});
test('unknown photo type is rejected before insert', async () => {
  const { service, state, calls } = fixture(); state.absentType = true;
  await assert.rejects(service.create(body), { publicCode: 'INVALID_PHOTO_TYPE' });
  assert.deepEqual(calls.slice(-2), ['rollback', 'release']);
});
test('unique active slot rejects duplicate and rolls back', async () => {
  const { service, state, calls } = fixture();
  state.error = { code: 'ER_DUP_ENTRY', sqlMessage: "Duplicate entry '11' for key 'bookings.uq_bookings_active_slot'" };
  await assert.rejects(service.create(body), { status: 409, publicCode: 'SLOT_UNAVAILABLE' });
  assert.deepEqual(calls.slice(-2), ['rollback', 'release']);
});
test('token lookup returns only booking fields and missing token gives 404', async () => {
  const { service, state, calls } = fixture();
  const data = await service.get(token);
  assert.equal(data.editable, true); assert.equal(data.id, 5);
  assert.deepEqual(calls[0].params, [hashToken(token)]);
  assert.ok(!Object.hasOwn(data, 'editToken') && !Object.hasOwn(data, 'edit_token_hash'));
  state.missing = true; await assert.rejects(service.get(token), { status: 404 });
});
test('edit locks both days in order, updates one record and preserves email', async () => {
  const { service, calls } = fixture();
  const updated = await service.update(token, { ...body, date: '2026-12-16', slotId: 12, clientName: 'Updated', email: undefined });
  assert.equal(updated.changed, true); assert.equal(updated.booking.slotId, 12); assert.equal(updated.booking.email, body.email);
  const locks = calls.filter(c => c.sql?.includes('FROM work_days')).map(c => c.params[0]);
  assert.deepEqual(locks, ['2026-12-15', '2026-12-16']);
  const write = calls.find(c => c.sql?.includes('UPDATE bookings'));
  assert.equal(write.params.at(-1), 5); assert.ok(!write.sql.includes('email='));
  assert.deepEqual(calls.slice(-2), ['commit', 'release']);
});
test('no-change edit does not issue UPDATE', async () => {
  const { service, calls } = fixture();
  assert.equal((await service.update(token, body)).changed, false);
  assert.ok(!calls.some(c => c.sql?.includes('UPDATE bookings')));
});
test('cancelled or past booking cannot be changed; email is immutable', async () => {
  const { service, state } = fixture();
  await assert.rejects(service.update(token, { ...body, email: 'changed@example.invalid' }), { publicCode: 'EMAIL_IMMUTABLE' });
  state.current.status = 'cancelled';
  assert.equal((await service.get(token)).editable, false);
  await assert.rejects(service.update(token, body), { publicCode: 'BOOKING_NOT_EDITABLE' });
  state.current.status = 'booked'; state.current.work_date = '2026-12-13';
  await assert.rejects(service.update(token, body), { publicCode: 'BOOKING_NOT_EDITABLE' });
});
test('failed move rolls back, including a deadlock reported as retryable conflict', async () => {
  const { service, state, calls } = fixture();
  state.error = { code: 'ER_DUP_ENTRY', sqlMessage: 'bookings.uq_bookings_active_slot' };
  await assert.rejects(service.update(token, { ...body, slotId: 12 }), { publicCode: 'SLOT_UNAVAILABLE' });
  assert.deepEqual(calls.slice(-2), ['rollback', 'release']);
  state.error = { code: 'ER_LOCK_DEADLOCK' };
  await assert.rejects(service.update(token, { ...body, slotId: 12 }), { publicCode: 'BOOKING_CHANGED' });
  assert.deepEqual(calls.slice(-2), ['rollback', 'release']);
});
