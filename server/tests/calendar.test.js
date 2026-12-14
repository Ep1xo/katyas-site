'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { kyivNow, isDate, addDays, inWindow, isFuture } = require('../services/calendar');

test('Kyiv date changes before UTC midnight and respects DST', () => {
  assert.deepEqual(kyivNow(new Date('2026-12-14T22:00:00Z')), { date: '2026-12-15', time: '00:00:00' });
  assert.deepEqual(kyivNow(new Date('2026-07-01T21:00:00Z')), { date: '2026-07-02', time: '00:00:00' });
});
test('valid dates, leap days, and rollover', () => {
  assert.equal(isDate('2028-02-29'), true);
  for (const value of ['2026-02-29', '2026-02-30', '2026-2-02', '2026-13-01', undefined, ['2026-12-14']]) assert.equal(isDate(value), false);
  assert.equal(addDays('2026-12-14', 29), '2027-01-12');
});
test('window includes today and excludes day 30', () => {
  const now = { date: '2026-12-14', time: '12:00:00' };
  assert.equal(inWindow('2026-12-13', now), false);
  assert.equal(inWindow('2026-12-14', now), true);
  assert.equal(inWindow('2027-01-12', now), true);
  assert.equal(inWindow('2027-01-13', now), false);
  assert.equal(isFuture('2026-12-14', '12:00:00', now), false);
  assert.equal(isFuture('2026-12-14', '13:00:00', now), true);
  assert.equal(isFuture('2026-12-15', '10:00:00', now), true);
});
