'use strict';
// Read-only end-to-end checks against the locally running API.
const assert = require('node:assert/strict');
const { kyivNow, addDays } = require('./services/calendar');
const base = 'http://127.0.0.1:3001';
async function get(path, headers) {
  const res = await fetch(base + path, { headers, signal: AbortSignal.timeout(8000) });
  return { res, body: await res.json() };
}
async function main() {
  const health = await get('/api/health');
  assert.equal(health.res.status, 200);
  assert.equal(health.body.database, 'connected');
  assert.equal(health.body.name, 'katya_photography');
  console.log(`PASS 1: MySQL connected (${health.body.mysqlVersion})`);
  const types = await get('/api/photo-types');
  assert.equal(types.res.status, 200);
  assert.equal(types.body.length, 7);
  assert.equal(new Set(types.body.map(t => t.id)).size, 7);
  console.log('PASS 2: 7 photo types retrieved from MySQL');
  const tomorrow = addDays(kyivNow().date, 1);
  const availability = await get(`/api/availability?date=${tomorrow}`);
  assert.equal(availability.res.status, 200);
  assert.equal(availability.body.slots.length, 8);
  assert.deepEqual(availability.body.slots.map(s => s.startTime), ['10:00','11:00','12:00','13:00','14:00','15:00','16:00','17:00']);
  assert(availability.body.slots.every(s => typeof s.available === 'boolean'));
  console.log(`PASS 3: ${tomorrow}, 8 slots, ${availability.body.slots.filter(s => s.available).length} available`);
  const invalid = await get('/api/availability?date=2026-02-30');
  assert.equal(invalid.res.status, 400);
  const outside = await get(`/api/availability?date=${addDays(kyivNow().date, 30)}`);
  assert.equal(outside.res.status, 400);
  console.log('PASS 4: invalid and out-of-window dates rejected');
  const allowed = await get('/api/photo-types', { Origin: 'http://localhost:3000' });
  assert.equal(allowed.res.status, 200);
  assert.equal(allowed.res.headers.get('access-control-allow-origin'), 'http://localhost:3000');
  const denied = await get('/api/photo-types', { Origin: 'https://example.invalid' });
  assert.equal(denied.res.status, 403);
  console.log('PASS 5: frontend origin policy');
  const missing = await get('/api/unknown');
  assert.equal(missing.res.status, 404);
  console.log('PASS 6: unknown API route rejected');
  console.log('M02: 6/6 API checks passed. No bookings were created.');
}
main().catch(err => { console.error('M02 verification failed:', err.message); process.exitCode = 1; });
