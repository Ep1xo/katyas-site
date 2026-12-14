import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseEditHash, getManagedBooking, draftFromBooking, editSlotAllowed, editPayload, saveManagedBooking } from '../src/bookingEditUtils.js';
import { verify } from '../server/verify-m05.js';
const token = 'b'.repeat(64);
const original = { id: 8, photoTypeId: 1, photoTypeName: 'Test', slotId: 21, date: '2026-12-24', startTime: '12:00', clientName: 'QA', phone: '+380501234567', email: 'qa@example.invalid', socialContact: null, comment: null, status: 'booked', editable: true };
const oldSlot = { id: 21, startTime: '12:00', available: false };
const freeSlot = { id: 22, startTime: '13:00', available: true };
const occupied = { id: 23, startTime: '14:00', available: false };
const availability = { date: original.date, blocked: false, slots: [oldSlot, freeSlot, occupied] };
const draft = { ...draftFromBooking(original), slotId: '22', contact: { ...draftFromBooking(original).contact, comment: 'Тест M05' } };
const body = editPayload(draft);
const updated = { ...original, slotId: 22, startTime: '13:00', comment: 'Тест M05' };
const response = (value, status = 200) => new Response(JSON.stringify(value), { status });
const mockFetch = (t, fn) => t.mock.method(globalThis, 'fetch', fn);

test('existing M04 fragment routes to private edit page; invalid tokens never become valid routes', () => {
  assert.deepEqual(parseEditHash(`#/booking/edit/${token}`), { isEdit: true, token });
  assert.deepEqual(parseEditHash('#/booking/edit/short'), { isEdit: true, token: null });
  assert.deepEqual(parseEditHash('#/'), { isEdit: false, token: null });
  assert.deepEqual(parseEditHash(''), { isEdit: false, token: null });
});
test('only owner can keep the reserved slot; other occupied slots, blocked and mismatched dates stay disabled', () => {
  assert(editSlotAllowed(availability, original.date, oldSlot, original));
  assert(editSlotAllowed(availability, original.date, freeSlot, original));
  assert(!editSlotAllowed(availability, original.date, occupied, original));
  assert(!editSlotAllowed(availability, '2026-12-25', oldSlot, original));
  assert(!editSlotAllowed({ ...availability, blocked: true }, original.date, oldSlot, original));
  assert(!editSlotAllowed(availability, original.date, oldSlot, { ...original, editable: false }));
});
test('form is prefilled and null optional contacts are normalized; PATCH omits email and internal fields', () => {
  assert.equal(draftFromBooking(original).contact.email, original.email);
  assert.equal(draftFromBooking(original).contact.comment, '');
  assert.deepEqual(body, { photoTypeId: 1, slotId: 22, date: original.date, clientName: 'QA', phone: original.phone, socialContact: '', comment: 'Тест M05' });
});
test('GET uses existing bearer API, supports cancelled bookings and rejects malformed tokens locally', async t => {
  const mock = mockFetch(t, async (url, options) => {
    assert.match(url, /\/api\/bookings\/manage$/); assert(!url.includes(token));
    assert.equal(options.headers.Authorization, `Bearer ${token}`); assert.equal(options.cache, 'no-store'); return response(original);
  });
  assert.deepEqual(await getManagedBooking(token), original);
  mock.mock.mockImplementation(async () => response({ ...original, status: 'cancelled', editable: false }));
  assert.equal((await getManagedBooking(token)).editable, false);
  await assert.rejects(getManagedBooking('short'), { code: 'BOOKING_NOT_FOUND' });
  assert.equal(mock.mock.callCount(), 2);
});
test('PATCH requires confirmed update of original booking and never changes email', async t => {
  const mock = mockFetch(t, async (url, options) => {
    assert.match(url, /\/api\/bookings\/manage$/); assert(!url.includes(token)); assert.equal(options.method, 'PATCH');
    assert.equal(options.headers.Authorization, `Bearer ${token}`); assert.deepEqual(JSON.parse(options.body), body);
    return response({ changed: true, booking: updated });
  });
  assert.deepEqual(await saveManagedBooking(token, body, original), { changed: true, booking: updated });
  mock.mock.mockImplementation(async () => response({ changed: true, booking: { ...updated, email: 'other@example.invalid' } }));
  await assert.rejects(saveManagedBooking(token, body, original), { code: 'INVALID_RESPONSE' });
  mock.mock.mockImplementation(async () => response({ changed: true, booking: { ...updated, id: 99 } }));
  await assert.rejects(saveManagedBooking(token, body, original), { code: 'INVALID_RESPONSE' });
});
test('unchanged edit is not reported as changed; optional nulls match empty strings', async t => {
  mockFetch(t, async () => response({ changed: false, booking: original }));
  assert.equal((await saveManagedBooking(token, editPayload(draftFromBooking(original)), original)).changed, false);
});
test('HTTP conflict, missing link and network failure cannot produce success', async t => {
  const mock = mockFetch(t, async () => response({ code: 'SLOT_UNAVAILABLE', message: 'Conflict' }, 409));
  await assert.rejects(saveManagedBooking(token, body, original), { status: 409, code: 'SLOT_UNAVAILABLE' });
  mock.mock.mockImplementation(async () => response({ code: 'BOOKING_NOT_FOUND', message: 'Not found' }, 404));
  await assert.rejects(getManagedBooking(token), { status: 404 });
  mock.mock.mockImplementation(async () => { throw new TypeError('fetch failed'); });
  await assert.rejects(saveManagedBooking(token, body, original), { code: 'NETWORK_ERROR' });
});
test('read-only verification compares actual persisted slot, old slot and management API', async () => {
  const config = { host: '127.0.0.1', port: 3001, db: { host: '127.0.0.1', database: 'katya_photography' } };
  const row = { id: 8, slot_id: 22, photo_type_id: 1, status: 'booked', comment: updated.comment, email: updated.email,
    work_date: updated.date, start_time: updated.startTime, token_hash_bytes: 32 };
  const pool = { execute: async (_sql, args) => { assert.equal(args[0].length, 32); return [[row]]; } };
  const fakeFetch = async url => url.includes('/manage') ? response(updated) : response({ slots: [{ ...oldSlot, available: true }, { ...freeSlot, available: false }] });
  const baseline = { id: original.id, date: original.date, time: original.startTime };
  await verify(token, baseline, config, pool, fakeFetch);
  await assert.rejects(verify(token, { ...baseline, time: updated.startTime }, config, pool, fakeFetch), /Change the original/);
});
