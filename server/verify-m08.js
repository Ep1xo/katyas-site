'use strict';
// Local-only SMTP QA. Never changes existing bookings or admin credentials.
const assert=require('node:assert/strict');
const fs=require('node:fs/promises');
const path=require('node:path');
const {randomBytes}=require('node:crypto');
const {loadConfig}=require('./config');
const {createPool}=require('./db');
const {kyivNow,addDays}=require('./services/calendar');
const {settings,editURL}=require('./services/notifications');
const {INBOX,readMessages}=require('./services/mailCapture');
const stateFile=path.join(INBOX,'m08-qa-state.json');
async function main(){
  const command=process.argv[2]; assert(['prepare','verify'].includes(command),'Use prepare or verify');
  const config=loadConfig(), mail=settings();
  assert.equal(mail.mode,'capture','QA is only allowed in local SMTP capture mode');
  assert.equal(config.host,'127.0.0.1'); assert.equal(config.db.host,'127.0.0.1');assert.equal(config.db.database,'katya_photography');
  const request=async(p,method='GET',body,token)=>{
    const headers={Accept:'application/json'};if(body!==undefined)headers['Content-Type']='application/json';if(token)headers.Authorization=`Bearer ${token}`;
    const response=await fetch(`http://127.0.0.1:${config.port}${p}`,{method,headers,body:body===undefined?undefined:JSON.stringify(body),signal:AbortSignal.timeout(25000)});
    return {status:response.status,data:await response.json()};
  };
  const expect=(r,status)=>{assert.equal(r.status,status,`Expected HTTP ${status}, got ${r.status} (${r.data?.code||'no code'})`);return r.data;};
  const availability=async date=>expect(await request(`/api/availability?date=${date}`),200);
  const messages=async state=>(await readMessages()).filter(m=>m.bookingId===String(state.id)&&m.to===state.email);
  const loadState=async()=>JSON.parse(await fs.readFile(stateFile,'utf8').catch(e=>{if(e.code==='ENOENT')throw new Error('No M08 fixture. Run prepare first.');throw e;}));
  if(command==='prepare'){
    try{await fs.access(stateFile);const old=await loadState();console.log(`M08 fixture already exists: booking #${old.id}. Do not create another. Continue in admin panel or run verify.`);return;}catch(e){if(e.code!=='ENOENT')throw e;}
    const types=expect(await request('/api/photo-types'),200);let date,slots;
    for(let i=1;i<30;i++){const d=addDays(kyivNow().date,i),a=await availability(d);const free=a.slots.filter(s=>s.available);if(!a.blocked&&free.length>=2){date=d;slots=free;break;}}
    assert(date,'Two free slots are required');
    const email=`m08-${randomBytes(6).toString('hex')}@example.invalid`;
    const form={photoTypeId:types[0].id,slotId:slots[0].id,date,clientName:'M08 QA',phone:'+380501234567',email,socialContact:'',comment:'Synthetic SMTP test'};
    const created=expect(await request('/api/bookings','POST',form),201);
    const state={id:created.id,email,date,oldSlot:slots[0].id,newSlot:slots[1].id,oldTime:slots[0].startTime,newTime:slots[1].startTime};
    // Save ID before subsequent assertions so a failure never requires another booking.
    await fs.writeFile(stateFile,JSON.stringify(state,null,2),{flag:'wx'});
    assert.equal(created.notification,'captured','Booking saved, but SMTP receipt was not confirmed');
    let entries=await messages(state);assert.equal(entries.length,1);assert.equal(entries[0].kind,'created');assert(entries[0].text.includes(editURL(mail.base,created.editToken)));assert(entries[0].text.includes(state.oldTime));
    console.log('PASS 1: confirmation delivered through local SMTP, with valid edit link');
    const changed={...form,slotId:slots[1].id,comment:'M08 updated'};delete changed.email;
    const result=expect(await request('/api/bookings/manage','PATCH',changed,created.editToken),200);assert(result.changed);assert.equal(result.notification,'captured');assert.equal(result.booking.startTime,state.newTime);
    entries=await messages(state);assert.equal(entries.length,2);const updated=entries.find(m=>m.kind==='updated');assert(updated?.text.includes(state.newTime));assert(updated.text.includes(editURL(mail.base,created.editToken)));
    console.log('PASS 2: updated booking delivered through SMTP with same edit link');
    const same=expect(await request('/api/bookings/manage','PATCH',changed,created.editToken),200);assert.equal(same.changed,false);assert.equal(same.notification,'skipped');assert.equal((await messages(state)).length,2);
    console.log('PASS 3: unchanged booking sends no duplicate notification');
    expect(await request('/api/bookings','POST',{...form,slotId:state.newSlot}),409);assert.equal((await messages(state)).length,2);
    console.log('PASS 4: rejected booking sends no notification');
    state.prepared=true;await fs.writeFile(stateFile,JSON.stringify(state,null,2));
    console.log(`M08 QA booking #${state.id} ready. In admin panel search for M08 QA and cancel ONLY this booking.`);
    console.log('Then run: node .\\server\\verify-m08.js verify');
    return;
  }
  const state=await loadState();assert.equal(state.prepared,true,'Prepare did not complete all four checks; report the earlier error.');
  const pool=createPool(config.db);
  try {
    const [[row]]=await pool.execute('SELECT id, status, slot_id FROM bookings WHERE id=? AND email=?',[state.id,state.email]);
    assert(row,'M08 fixture not found');assert.equal(row.status,'cancelled','Cancel the M08 QA booking in admin panel first');assert.equal(row.slot_id,state.newSlot);
    const entries=await messages(state);assert.equal(entries.length,3,'Expected exactly three captured notifications for M08 booking');
    assert.deepEqual(entries.map(m=>m.kind).sort(),['cancelled','created','updated']);
    const cancelled=entries.find(m=>m.kind==='cancelled');assert(cancelled.text.includes(state.newTime));assert(!cancelled.text.includes('#/booking/edit/'));
    console.log('PASS 5: cancellation delivered through local SMTP; no secret edit link in cancellation');
    const a=await availability(state.date);assert(a.slots.find(s=>s.id===state.oldSlot).available);assert(a.slots.find(s=>s.id===state.newSlot).available);
    console.log('PASS 6: cancellation persisted, history retained, both test slots free');
    console.log('M08: 6/6 checks passed (prepare + verify). No external mail sent.');
  }finally{await pool.end();}
}
main().catch(err=>{console.error('M08 verification failed:',err.code==='ERR_ASSERTION'?err.message:err.code||err.message);process.exitCode=1;});
