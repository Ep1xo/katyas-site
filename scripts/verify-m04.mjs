import { test } from 'node:test';
import assert from 'node:assert/strict';
import { getPhotoTypes, getAvailability, createBooking, request, ApiError } from '../src/api.js';
import { bookingWindow, availableSlot, bookingPayload, contactError, editLink } from '../src/bookingUtils.js';
const date = '2026-12-15';
const token = 'a'.repeat(64);
const slots = Array.from({ length: 8 }, (_, i) => ({ id: i + 1, startTime: `${i + 10}:00`, available: i !== 1 }));
const body = { photoTypeId: 1, slotId: 1, date, clientName: 'QA', phone: '+380501234567', email: 'm04@example.invalid', socialContact: '', comment: '' };
const saved = { id: 99, status: 'booked', editToken: token, booking: { ...body, id: 99, status: 'booked', startTime: '10:00', photoTypeName: 'Test' } };
const json = (value, status = 200) => new Response(JSON.stringify(value), { status });
function mockFetch(t, fn) { t.mock.method(globalThis, 'fetch', fn); }

test('Kyiv calendar includes today plus 29 days, including DST and year rollover', () => {
  assert.deepEqual(bookingWindow(new Date('2026-12-31T22:30:00Z')), { minDate: '2027-01-01', maxDate: '2027-01-30' });
  assert.deepEqual(bookingWindow(new Date('2026-07-31T21:30:00Z')), { minDate: '2026-08-01', maxDate: '2026-08-30' });
});
test('only a free slot belonging to the selected date can be submitted', () => {
  const a = { date, blocked: false, slots };
  assert.equal(availableSlot(a, date, '1').id, 1);
  assert.equal(availableSlot(a, date, '2'), undefined);
  assert.equal(availableSlot(a, '2026-12-16', '1'), undefined);
  assert.equal(availableSlot({ ...a, blocked: true }, date, '1'), undefined);
});
test('contact validation and payload exactly match M03 fields', () => {
  assert.equal(contactError(body), '');
  assert.notEqual(contactError({ ...body, phone: 'bad' }), '');
  assert.notEqual(contactError({ ...body, email: 'bad' }), '');
  assert.deepEqual(bookingPayload('1', '1', date, { ...body, clientName: ' QA ', status: 'cancelled' }), body);
});
test('GET photo types calls the real route and preserves server IDs', async t => {
  const data = [{ id: 7, name: 'Test' }];
  mockFetch(t, async (url, options) => { assert.match(url, /\/api\/photo-types$/); assert.equal(options.cache, 'no-store'); return json(data); });
  assert.deepEqual(await getPhotoTypes(), data);
});
test('GET availability uses selected date and rejects invalid shapes', async t => {
  const mock = t.mock.method(globalThis, 'fetch', async url => { assert.match(url, /\/api\/availability\?date=2026-12-15$/); return json({ blocked: false, slots }); });
  assert.deepEqual(await getAvailability(date), { date, blocked: false, slots });
  mock.mock.mockImplementation(async () => json({ blocked: false, slots: [] }));
  await assert.rejects(getAvailability(date), { code: 'INVALID_RESPONSE' });
});
test('POST sends JSON and requires a real booking receipt and secure token', async t => {
  const mock = t.mock.method(globalThis, 'fetch', async (url, options) => {
    assert.match(url, /\/api\/bookings$/); assert.equal(options.method, 'POST');
    assert.equal(options.headers['Content-Type'], 'application/json'); assert.deepEqual(JSON.parse(options.body), body);
    return json(saved, 201);
  });
  assert.deepEqual(await createBooking(body), saved);
  mock.mock.mockImplementation(async () => json({ id: 99 }, 201));
  await assert.rejects(createBooking(body), { code: 'INVALID_RESPONSE' });
});
test('HTTP 409 and network errors never produce fake success', async t => {
  const mock = t.mock.method(globalThis, 'fetch', async () => json({ code: 'SLOT_UNAVAILABLE', message: 'Conflict' }, 409));
  await assert.rejects(createBooking(body), { status: 409, code: 'SLOT_UNAVAILABLE' });
  mock.mock.mockImplementation(async () => { throw new TypeError('fetch failed'); });
  await assert.rejects(createBooking(body), e => e instanceof ApiError && e.code === 'NETWORK_ERROR');
});
test('private links stay in the fragment; bearer tokens go in headers only', async t => {
  const link = editLink(token, { origin: 'http://localhost:3000', pathname: '/katyas-site' });
  assert.equal(link, `http://localhost:3000/katyas-site#/booking/edit/${token}`);
  assert.throws(() => editLink('invalid', { origin: '', pathname: '' }));
  mockFetch(t, async (url, options) => {
    assert(!url.includes(token)); assert.equal(options.headers.Authorization, `Bearer ${token}`); return json({ id: 99 });
  });
  assert.deepEqual(await request('/api/bookings/manage', { token }), { id: 99 });
});
