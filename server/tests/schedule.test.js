'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { createScheduleService } = require('../services/schedule');
const { HOURS } = require('../services/calendar');
function fixture() {
  const calls = [];
  const state = { date: '2026-12-14', time: '12:30:00', blocked: false, fail: false };
  const conn = {
    beginTransaction: async () => calls.push('begin'),
    commit: async () => calls.push('commit'),
    rollback: async () => calls.push('rollback'),
    release: () => calls.push('release'),
    query: async (sql, params) => {
      calls.push({ sql, params });
      if (state.fail) throw new Error('fake db error');
    }
  };
  const pool = {
    getConnection: async () => conn,
    execute: async (sql, params) => {
      calls.push({ sql, params });
      return [HOURS.map((start_time, i) => ({ id: i + 1, start_time, is_blocked: Number(state.blocked), occupied: Number(i === 4) }))];
    }
  };
  return { calls, state, service: createScheduleService(pool, () => state) };
}
test('schedule initializes 30 dates and eight hours once per day, including concurrent requests', async () => {
  const { calls, state, service } = fixture();
  await Promise.all([service.ensureSchedule(), service.ensureSchedule()]);
  assert.equal(calls.filter(c => c === 'begin').length, 1);
  assert.equal(calls[1].params.length, 30);
  assert.equal(calls[1].params[29], '2027-01-12');
  assert.deepEqual(calls[2].params, ['2026-12-14', '2027-01-12']);
  assert.match(calls[1].sql, /\(work_date, is_blocked\)/);
  assert.equal((calls[1].sql.match(/\(\?, 0\)/g) || []).length, 30);
  for (const hour of HOURS) assert.ok(calls[2].sql.includes(`CAST('${hour}' AS TIME)`));
  assert.equal((calls[2].sql.match(/\?/g) || []).length, 2);
  assert.match(calls[2].sql, /ON DUPLICATE KEY UPDATE id = time_slots.id/);
  assert.equal(calls[3], 'commit');
  assert.equal(calls[4], 'release');
  state.date = '2026-12-15';
  await service.ensureSchedule();
  assert.equal(calls.filter(c => c === 'begin').length, 2);
});
test('availability suppresses past, occupied and blocked slots without contact data', async () => {
  const { state, service } = fixture();
  const result = await service.getAvailability('2026-12-14');
  assert.deepEqual(result.slots.map(s => s.available), [false, false, false, true, false, true, true, true]);
  assert.deepEqual(Object.keys(result.slots[0]), ['id', 'startTime', 'available']);
  state.blocked = true;
  const blocked = await service.getAvailability('2026-12-15');
  assert.equal(blocked.blocked, true);
  assert.equal(blocked.slots.every(s => !s.available), true);
});
test('invalid date rejected before DB access', async () => {
  const { calls, service } = fixture();
  await assert.rejects(service.getAvailability('2027-01-13'), { status: 400, publicCode: 'INVALID_DATE' });
  assert.equal(calls.length, 0);
});
test('initialization failure rolls back and permits retry', async () => {
  const { calls, state, service } = fixture();
  state.fail = true;
  await assert.rejects(service.ensureSchedule(), { message: 'fake db error', scheduleStage: 'work_days' });
  assert.deepEqual(calls.slice(-2), ['rollback', 'release']);
  state.fail = false;
  await service.ensureSchedule();
  assert.deepEqual(calls.slice(-2), ['commit', 'release']);
});

test('CHECK failure identifies the schedule stage and known constraint', async () => {
  const failure = Object.assign(new Error('constraint failure'), {
    code: 'ER_CHECK_CONSTRAINT_VIOLATED', sqlMessage: "Check constraint 'chk_time_slots_hour' is violated."
  });
  let queries = 0;
  let rolledBack = false;
  const conn = {
    beginTransaction: async () => {},
    query: async () => { if (++queries === 2) throw failure; },
    rollback: async () => { rolledBack = true; },
    release: () => {}
  };
  const service = createScheduleService({ getConnection: async () => conn }, () => ({ date: '2026-12-14', time: '12:00:00' }));
  await assert.rejects(service.ensureSchedule(), { scheduleStage: 'time_slots', scheduleConstraint: 'chk_time_slots_hour' });
  assert.equal(rolledBack, true);
});
