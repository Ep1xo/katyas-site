import { test } from 'node:test';
import assert from 'node:assert/strict';
import { listBookings, getStats, getBlockedDays, cancelBooking, setDayBlocked } from '../src/admin/adminApi.js';
const token='head.body.sig';
const res=(data,status=200)=>new Response(JSON.stringify(data),{status});
test('admin list encodes filters and sends bearer token',async t=>{
  t.mock.method(globalThis,'fetch',async(url,init)=>{
    const u=new URL(url); assert.equal(u.pathname,'/api/admin/bookings'); assert.equal(u.searchParams.get('search'),'A & B'); assert.equal(u.searchParams.get('status'),'booked'); assert.equal(init.headers.Authorization,`Bearer ${token}`); return res({bookings:[]});
  });
  assert.deepEqual(await listBookings(token,{search:'A & B',status:'booked'}),{bookings:[]});
});
test('admin stats and calendar endpoints use authenticated GET',async t=>{
  const mock=t.mock.method(globalThis,'fetch',async(url,init)=>{assert.equal(init.headers.Authorization,`Bearer ${token}`);assert(!init.method || init.method==='GET'); return res({});});
  await getStats(token); await getBlockedDays(token); assert(mock.mock.calls[0].arguments[0].endsWith('/stats')); assert(mock.mock.calls[1].arguments[0].endsWith('/blocked-days'));
});
test('cancellation and blocking use correct methods, no client data edit',async t=>{
  const mock=t.mock.method(globalThis,'fetch',async(url,init)=>{assert.equal(init.headers.Authorization,`Bearer ${token}`);return res({changed:true});});
  await cancelBooking(token,8); await setDayBlocked(token,'2026-12-15',true); await setDayBlocked(token,'2026-12-15',false);
  assert.deepEqual(mock.mock.calls.map(c=>[new URL(c.arguments[0]).pathname,c.arguments[1].method]),[['/api/admin/bookings/8','DELETE'],['/api/admin/blocked-days','POST'],['/api/admin/blocked-days/2026-12-15','DELETE']]);
  assert.deepEqual(JSON.parse(mock.mock.calls[1].arguments[1].body),{date:'2026-12-15'});
});
test('admin mutation propagates 409 and 401 for UI handling',async t=>{
  const mock=t.mock.method(globalThis,'fetch',async()=>res({code:'DAY_HAS_BOOKINGS',message:'Busy'},409));
  await assert.rejects(setDayBlocked(token,'2026-12-15',true),{status:409,code:'DAY_HAS_BOOKINGS'});
  mock.mock.mockImplementation(async()=>res({message:'Denied'},401)); await assert.rejects(cancelBooking(token,8),{status:401});
});
