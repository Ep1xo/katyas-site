'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { AdminService, listQuery, bookingId } = require('../services/AdminService');
const clock = () => ({ date: '2026-12-14', time: '12:00:00' });
function fixture(outer, inner = []) {
  const log = [];
  function executor(queue, source) { return async (sql, params) => {
    log.push({ source, sql, params }); assert(queue.length, `Unexpected SQL: ${sql}`);
    const result = queue.shift(); if (result instanceof Error) throw result; return [result];
  }; }
  const conn = { execute: executor(inner, 'tx'), beginTransaction: async () => log.push('begin'),
    commit: async () => log.push('commit'), rollback: async () => log.push('rollback'), release: () => log.push('release') };
  const pool = { execute: executor(outer, 'pool'), getConnection: async () => conn };
  const service = new AdminService(pool, { ensureSchedule: async () => log.push('schedule') }, clock);
  return { service, log };
}
test('search is parameterized; sort is whitelisted; no token hashes selected', () => {
  const input = "x%' OR 1=1";
  const {sql, params} = listQuery({search:input,status:'booked',date:'2026-12-15',sort:'desc'});
  assert(!sql.includes(input)); assert(!sql.includes('edit_token_hash')); assert.match(sql,/ORDER BY d.work_date DESC/);
  assert.deepEqual(params,['booked','2026-12-15',input,input,input,input]);
  assert.throws(()=>listQuery({sort:'ASC; DROP TABLE bookings'}),{status:400});
  assert.throws(()=>listQuery({date:'2026-02-30'}),{status:400});
  assert.throws(()=>listQuery({status:['booked']}),{status:400});
  assert.throws(()=>bookingId('1 OR 1=1'),{status:400});
});
test('listing returns joined booking records', async()=>{
  const row={id:8,clientName:'Test',photoTypeName:'Love story'}; const {service,log}=fixture([[row]]);
  assert.deepEqual(await service.list({status:'all'}),{bookings:[row]}); assert.match(log[0].sql,/JOIN photo_types/);
});
test('stats converts counts to numbers and retains zero-count types', async()=>{
  const {service}=fixture([[{total:'3',booked:'2',cancelled:'1'}],[{id:1,name:'A',total:'3'},{id:2,name:'B',total:'0'}]]);
  assert.deepEqual(await service.stats(),{total:3,booked:2,cancelled:1,byType:[{id:1,name:'A',total:3},{id:2,name:'B',total:0}]});
});
test('blocked date list uses Kyiv 30-day horizon', async()=>{
  const {service,log}=fixture([[{date:'2026-12-15'}]]);
  assert.deepEqual(await service.blockedDays(),{start:'2026-12-14',end:'2027-01-12',dates:['2026-12-15']});
  assert.deepEqual(log[1].params,['2026-12-14','2027-01-12']);
});
test('date with future booking cannot be blocked; transaction rolls back', async()=>{
  const {service,log}=fixture([],[[{id:2,is_blocked:0}],[{id:8,start_time:'10:00:00'}]]);
  await assert.rejects(service.setBlocked('2026-12-15',true),{status:409,publicCode:'DAY_HAS_BOOKINGS'});
  assert(log.includes('rollback')); assert(!log.some(x=>x.sql?.startsWith('UPDATE'))); assert.match(log[2].sql,/FOR UPDATE/);
});
test('free day is blocked and unblocked with fixed values under lock', async()=>{
  const {service,log}=fixture([],[[{id:2,is_blocked:0}],[],{affectedRows:1}]);
  assert.deepEqual(await service.setBlocked('2026-12-15',true),{date:'2026-12-15',blocked:true,changed:true});
  assert.match(log.find(x=>x.sql?.startsWith('UPDATE')).sql,/is_blocked=1/); assert(log.includes('commit'));
  const next=fixture([],[[{id:2,is_blocked:1}],{affectedRows:1}]);
  assert.equal((await next.service.setBlocked('2026-12-15',false)).changed,true); assert.match(next.log.find(x=>x.sql?.startsWith('UPDATE')).sql,/is_blocked=0/);
});
test('invalid date is rejected before SQL; same block status is idempotent', async()=>{
  const {service,log}=fixture([],[[{id:1,is_blocked:1}]]);
  await assert.rejects(service.setBlocked('2026-12-13',true),{status:400}); assert.equal(log.length,0);
  assert.equal((await service.setBlocked('2026-12-15',true)).changed,false); assert(!log.some(x=>x.sql?.startsWith('UPDATE')));
});
test('cancellation locks calendar before booking and updates status only', async()=>{
  const row={id:8,status:'cancelled'}; const {service,log}=fixture([[{slot_id:11,date:'2026-12-15'}]],[[{id:2}],[{id:8,slot_id:11,status:'booked'}],{affectedRows:1},[row]]);
  assert.deepEqual(await service.cancel('8'),{changed:true,booking:row});
  const tx=log.filter(x=>x.source==='tx'); assert.match(tx[0].sql,/work_days.*FOR UPDATE/); assert.match(tx[1].sql,/bookings.*FOR UPDATE/);
  assert.equal(tx[2].sql,"UPDATE bookings SET status='cancelled' WHERE id=?"); assert(log.includes('commit'));
});
test('repeated cancellation is idempotent; concurrent move gives conflict', async()=>{
  const {service,log}=fixture([[{slot_id:11,date:'2026-12-15'}]],[[{id:2}],[{id:8,slot_id:11,status:'cancelled'}],[{id:8,status:'cancelled'}]]);
  assert.equal((await service.cancel(8)).changed,false); assert(!log.some(x=>x.sql?.startsWith('UPDATE')));
  const move=fixture([[{slot_id:11,date:'2026-12-15'}]],[[{id:2}],[{id:8,slot_id:12,status:'booked'}]]);
  await assert.rejects(move.service.cancel(8),{status:409}); assert(move.log.includes('rollback'));
});
test('unknown record gives 404; deadlock returns retryable conflict',async()=>{
  await assert.rejects(fixture([[]]).service.cancel(8),{status:404});
  const dead=fixture([], [Object.assign(new Error('deadlock'),{code:'ER_LOCK_DEADLOCK'})]);
  await assert.rejects(dead.service.setBlocked('2026-12-15',true),{status:409}); assert(dead.log.includes('rollback'));
});
