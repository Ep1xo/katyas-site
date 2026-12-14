'use strict';
// End-to-end local QA. Only the unique synthetic booking is cancelled.
// Existing bookings are never modified. The cancelled fixture is retained as history.
const assert = require('node:assert/strict');
const { randomBytes } = require('node:crypto');
const { loadConfig } = require('./config');
const { createPool } = require('./db');
const { kyivNow, addDays } = require('./services/calendar');
const email = `m07-${randomBytes(8).toString('hex')}@example.invalid`;
let passes = 0;
function pass(s) { console.log(`PASS ${++passes}: ${s}`); }
async function main() {
  if (process.stdin.isTTY) throw new Error('Provide the developer password via the hidden PowerShell prompt documented in M07.md.');
  let input=''; for await (const chunk of process.stdin) { input+=chunk.toString(); if(input.length>4096) throw new Error('Invalid password input'); }
  const password=JSON.parse(input); assert(typeof password==='string' && password.length>0,'Password required');
  const config=loadConfig(); assert.equal(config.db.host,'127.0.0.1'); assert.equal(config.db.database,'katya_photography'); assert.equal(config.host,'127.0.0.1');
  const pool=createPool(config.db); let token, id, date, attemptedBlock=false;
  async function request(path, method='GET', body, auth) {
    const headers={Accept:'application/json'}; if(auth) headers.Authorization=`Bearer ${auth}`; if(body!==undefined) headers['Content-Type']='application/json';
    const response=await fetch(`http://127.0.0.1:${config.port}${path}`,{method,headers,body:body===undefined?undefined:JSON.stringify(body),signal:AbortSignal.timeout(10000)});
    return {status:response.status,data:await response.json()};
  }
  const admin=(path,method='GET',body)=>request(`/api/admin${path}`,method,body,token);
  function expect(r,status,code) { assert.equal(r.status,status,`Expected HTTP ${status}, got ${r.status} (${r.data?.code||'no code'})`); if(code) assert.equal(r.data.code,code); return r.data; }
  const availability=async d=>expect(await request(`/api/availability?date=${d}`),200);
  try {
    const login=expect(await request('/api/admin/login','POST',{username:'developer',password}),200); token=login.token; assert.equal(login.admin.username,'developer');
    for(const [p,m,b] of [['/bookings','GET'],['/stats','GET'],['/blocked-days','GET'],['/bookings/0','DELETE'],['/blocked-days','POST',{date:'invalid'}],['/blocked-days/invalid','DELETE']]) expect(await request('/api/admin'+p,m,b),401);
    pass('developer login works; all six dashboard routes require authorization');
    const initial=expect(await admin('/bookings'),200); assert(Array.isArray(initial.bookings));
    assert(initial.bookings.every(r=>!('edit_token_hash' in r)&&!('editToken' in r)&&!('password_hash' in r)));
    expect(await admin('/bookings?sort=invalid'),400);
    const desc=expect(await admin('/bookings?sort=desc'),200).bookings;
    assert.deepEqual(desc.map(r=>r.id),initial.bookings.map(r=>r.id).reverse());
    pass('joined booking list, sorting and filter validation');
    const days=expect(await admin('/blocked-days'),200); assert(Array.isArray(days.dates));
    const types=expect(await request('/api/photo-types'),200); let slots;
    for(let i=1;i<30;i++){ const d=addDays(kyivNow().date,i), a=await availability(d); if(!a.blocked && a.slots.length===8 && a.slots.every(s=>s.available)){date=d;slots=a.slots;break;} }
    assert(date && slots,'No completely free future day found; do not cancel real bookings for QA');
    const statsBefore=expect(await admin('/stats'),200);
    const form={photoTypeId:types[0].id,slotId:slots[0].id,date,clientName:'M07 QA',phone:'+380501234567',email,socialContact:'',comment:'Synthetic dashboard test'};
    const created=expect(await request('/api/bookings','POST',form),201); id=created.id;
    const filtered=expect(await admin(`/bookings?search=${encodeURIComponent(email)}&status=booked&date=${date}`),200).bookings;
    assert.equal(filtered.length,1); assert.equal(filtered[0].id,id); assert.equal(filtered[0].clientName,'M07 QA');
    pass('new synthetic booking appears in admin list and search/status/date filters');
    const statsAfter=expect(await admin('/stats'),200); assert.equal(statsAfter.total,statsBefore.total+1); assert.equal(statsAfter.booked,statsBefore.booked+1); assert.equal(statsAfter.byType.find(t=>t.id===form.photoTypeId).total,statsBefore.byType.find(t=>t.id===form.photoTypeId).total+1);
    pass('SQL statistics reflect the new booking');
    expect(await admin('/blocked-days','POST',{date}),409,'DAY_HAS_BOOKINGS'); assert.equal((await availability(date)).blocked,false);
    pass('blocking a day with a future booking is rejected');
    const cancelled=expect(await admin(`/bookings/${id}`,'DELETE'),200); assert.equal(cancelled.booking.status,'cancelled'); assert.equal(cancelled.changed,true);
    const [[stored]]=await pool.execute('SELECT status FROM bookings WHERE id=? AND email=?',[id,email]); assert.equal(stored.status,'cancelled');
    assert.equal((await availability(date)).slots.find(s=>s.id===form.slotId).available,true);
    const managed=expect(await request('/api/bookings/manage','GET',undefined,created.editToken),200); assert.equal(managed.editable,false);
    pass('cancellation persists, releases slot, preserves history, disables client editing');
    const again=expect(await admin(`/bookings/${id}`,'DELETE'),200); assert.equal(again.changed,false);
    assert.equal(expect(await admin(`/bookings?search=${encodeURIComponent(email)}&status=cancelled`),200).bookings[0].id,id);
    const statsCancelled=expect(await admin('/stats'),200); assert.equal(statsCancelled.cancelled,statsBefore.cancelled+1); assert.equal(statsCancelled.booked,statsBefore.booked);
    pass('repeated cancellation is safe; cancelled filter and counters updated');
    attemptedBlock=true;
    expect(await admin('/blocked-days','POST',{date}),200); const closed=await availability(date); assert(closed.blocked && closed.slots.every(s=>!s.available));
    assert(expect(await admin('/blocked-days'),200).dates.includes(date));
    expect(await request('/api/bookings','POST',{...form,slotId:slots[1].id}),409,'SLOT_UNAVAILABLE');
    pass('blocked day is stored and new customer booking is rejected');
    expect(await admin(`/blocked-days/${date}`,'DELETE'),200); attemptedBlock=false;
    const opened=await availability(date); assert(!opened.blocked && opened.slots.every(s=>s.available));
    assert(!expect(await admin('/blocked-days'),200).dates.includes(date));
    pass('unblocking restores public availability');
    console.log(`M07: ${passes}/9 checks passed. Synthetic cancelled booking #${id} retained; original records unchanged.`);
  } finally {
    try {
      if(token && attemptedBlock && date) expect(await admin(`/blocked-days/${date}`,'DELETE'),200);
      if(token){const [rows]=await pool.execute("SELECT id FROM bookings WHERE email=? AND status='booked'",[email]);for(const row of rows) expect(await admin(`/bookings/${row.id}`,'DELETE'),200);}
    } catch {console.error('QA cleanup incomplete. Review only the synthetic fixture and selected test date before continuing.');process.exitCode=1;}
    await pool.end();
  }
}
main().catch(err=>{console.error('M07 verification failed:',err.code==='ERR_ASSERTION'?err.message:err.code||err.message);process.exitCode=1;});
