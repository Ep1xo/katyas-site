'use strict';
// Real MySQL + Express + SMTP, separate synthetic database and inbox.
// Does NOT load the application's .env or contact its running API.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { randomBytes, createHash } = require('node:crypto');
const { spawnSync } = require('node:child_process');
const { createPool } = require('./db');
const { createApp } = require('./server');
const { createScheduleService } = require('./services/schedule');
const { kyivNow, addDays } = require('./services/calendar');
const { startCapture, readMessages } = require('./services/mailCapture');
const { settings, createNotifier, editURL } = require('./services/notifications');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const nodemailer = require('nodemailer');
const root = path.resolve(__dirname, '..');
const suffix = randomBytes(5).toString('hex');
const database = 'katya_photography_test_' + suffix;
const username = 'katya_qa_' + suffix;
const password = randomBytes(32).toString('hex');
const secret = randomBytes(32).toString('hex');
const mysql = process.env.MYSQL_EXE || 'C:\\Program Files\\MySQL\\MySQL Server 26.10\\bin\\mysql.exe';
const dump = path.join(path.dirname(mysql),'mysqldump.exe');
const connection = ['--protocol=TCP','--default-character-set=utf8mb4','-h','127.0.0.1','-P','3306','-u','root','-p'];
let stage='backup', count=0;
function run(program,args,cwd) {
  const r=spawnSync(program,args,{cwd,stdio:'inherit',windowsHide:false});
  if(r.error || r.status!==0) throw Error('MySQL command failed');
}
function pass(msg){console.log(`PASS ${++count}: ${msg}`);}
function backup(){
  const folder=path.join(os.homedir(),'.katya-coursework-backups');
  fs.mkdirSync(folder,{recursive:true});
  const file=path.join(folder,`katya-${suffix}.sql`);
  console.log('Backup: enter existing MySQL ROOT password (1/2).');
  run(dump,[...connection,'--single-transaction','--no-tablespaces','--set-gtid-purged=OFF',`--result-file=${file}`,'--databases','katya_photography'],root);
  assert(fs.statSync(file).size>0,'Empty backup');
  console.log('Private backup saved outside repository: '+file);
}
function provision(dir){
  // Only the accepted schema/seed, with the database identifier replaced.
  const schema=fs.readFileSync(path.join(root,'database/schema.sql'),'utf8');
  const seed=fs.readFileSync(path.join(root,'database/seed.sql'),'utf8');
  assert(schema.includes('CREATE DATABASE IF NOT EXISTS katya_photography')&&seed.includes('USE katya_photography;'),'Unexpected M01 schema');
  const sql=(schema+'\n'+seed).replace(/\bkatya_photography\b/g,database);
  assert(!/\bkatya_photography\b/.test(sql),'Production database identifier remains');
  const account=`'${username}'@'127.0.0.1'`;
  fs.writeFileSync(path.join(dir,'qa-init.sql'),sql+`\nCREATE USER ${account} IDENTIFIED BY '${password}';\nGRANT SELECT, INSERT, UPDATE ON ${database}.* TO ${account};\n`,{flag:'wx',mode:0o600});
  console.log('Isolated QA database: '+database);
  console.log('Provision QA: enter existing MySQL ROOT password (2/2).');
  run(mysql,['--commands=ON',...connection,'-e','source qa-init.sql'],dir);
  fs.rmSync(path.join(dir,'qa-init.sql'),{force:true});
}
async function main(){
  assert(process.platform==='win32','This runner targets the approved Windows environment');
  assert(fs.existsSync(mysql)&&fs.existsSync(dump),'MySQL command-line tools not found');
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'katya-m09-'));
  const inbox=path.join(dir,'inbox');
  let pool,capture,transport,server;
  try{
    backup();stage='provision';provision(dir);
    pool=createPool({host:'127.0.0.1',port:3306,user:username,password,database});
    const [[identity]]=await pool.execute('SELECT DATABASE() AS name, CURRENT_USER() AS account');
    assert.equal(identity.name,database);assert.equal(identity.account,username+'@127.0.0.1');
    const schedule=createScheduleService(pool);await schedule.ensureSchedule();
    const passwords={photographer:randomBytes(20).toString('hex'),developer:randomBytes(20).toString('hex')};
    for(const [name,pw] of Object.entries(passwords)) await pool.execute('INSERT INTO admins (username,password_hash) VALUES (?,?)',[name,await bcrypt.hash(pw,12)]);
    const mail=settings({MAIL_MODE:'capture',MAIL_CAPTURE_PORT:'2526'});
    capture=await startCapture(mail.port,inbox);transport=nodemailer.createTransport(mail.transport);
    const normal=createNotifier(transport,mail), failing=createNotifier({sendMail:async()=>{throw Error('Simulated SMTP failure');}},mail);
    let simulateFailure=false;
    const app=createApp(pool,schedule,['http://localhost:3000','http://127.0.0.1:3000'],secret,(...args)=>(simulateFailure?failing:normal)(...args));
    server=await new Promise((resolve,reject)=>{const s=app.listen(0,'127.0.0.1',()=>resolve(s));s.once('error',reject);});
    const base='http://127.0.0.1:'+server.address().port;
    const request=async(p,method='GET',body,token,extra={})=>{
      const headers={Accept:'application/json',...extra};if(body!==undefined)headers['Content-Type']='application/json';if(token)headers.Authorization=`Bearer ${token}`;
      const r=await fetch(base+p,{method,headers,body:body===undefined?undefined:JSON.stringify(body),signal:AbortSignal.timeout(25000)});
      return {status:r.status,data:await r.json()};
    };
    const expect=(r,status)=>{assert.equal(r.status,status,`Expected HTTP ${status}; got ${r.status} (${r.data?.code||'no code'})`);return r.data;};
    let token;const admin=(p,method='GET',body)=>request('/api/admin'+p,method,body,token);
    const avail=async date=>expect(await request('/api/availability?date='+date),200);
    const messages=async id=>(await readMessages(inbox)).filter(m=>m.bookingId===String(id));
    stage='health/schedule';
    assert.equal(expect(await request('/api/health'),200).name,database);
    const types=expect(await request('/api/photo-types'),200);assert.equal(types.length,7);
    const date=addDays(kyivNow().date,1),slots=(await avail(date)).slots;assert.equal(slots.length,8);assert(slots.every(s=>s.available));
    expect(await request('/api/availability?date=not-a-date'),400);expect(await request('/api/health','GET',undefined,undefined,{Origin:'https://invalid.example'}),403);
    pass('isolated database, seven themes, eight slots, input and origin validation');
    stage='admin auth';
    expect(await request('/api/admin/bookings'),401);expect(await request('/api/admin/login','POST',{username:'developer',password:'wrong'}),401);
    let developer;
    for(const [name,pw] of Object.entries(passwords)){
      const login=expect(await request('/api/admin/login','POST',{username:name,password:pw}),200);
      assert.equal(expect(await request('/api/admin/me','GET',undefined,login.token),200).admin.username,name);
      if(name==='developer')developer=login;
    }
    token=developer.token;
    const expired=jwt.sign({role:'admin'},secret,{algorithm:'HS256',issuer:'katya-photography',audience:'katya-admin',subject:String(developer.admin.id),expiresIn:-1});
    expect(await request('/api/admin/me','GET',undefined,expired),401);
    pass('both admin accounts, anonymous access, invalid password, expired JWT');
    const form={photoTypeId:types[0].id,slotId:slots[0].id,date,clientName:'M09 QA',phone:'+380501234567',email:'m09@example.invalid',socialContact:'',comment:'Synthetic regression'};
    stage='concurrent booking';
    expect(await request('/api/bookings','POST',{...form,date:'2020-01-01'}),400);
    const results=await Promise.all([request('/api/bookings','POST',form),request('/api/bookings','POST',form)]);
    assert.deepEqual(results.map(r=>r.status).sort(),[201,409]);
    const created=results.find(r=>r.status===201).data;assert.equal(created.notification,'captured');
    const [[stored]]=await pool.execute('SELECT id,edit_token_hash FROM bookings WHERE id=?',[created.id]);
    assert(stored.edit_token_hash.equals(createHash('sha256').update(created.editToken,'ascii').digest()));
    assert.equal((await avail(date)).slots[0].available,false);
    pass('concurrent reservation: one HTTP 201, one HTTP 409; token hash persisted');
    stage='private edit';
    expect(await request('/api/bookings/manage'),401);expect(await request('/api/bookings/manage','GET',undefined,'0'.repeat(64)),404);
    const own=expect(await request('/api/bookings/manage','GET',undefined,created.editToken),200);assert.equal(own.id,created.id);assert(!('edit_token_hash' in own));
    const moved={...form,slotId:slots[1].id,comment:'Moved'};delete moved.email;
    expect(await request('/api/bookings/manage','PATCH',{...moved,email:'changed@example.invalid'},created.editToken),400);
    const change=expect(await request('/api/bookings/manage','PATCH',moved,created.editToken),200);assert(change.changed);assert.equal(change.notification,'captured');
    const after=await avail(date);assert(after.slots[0].available&&!after.slots[1].available);
    const same=expect(await request('/api/bookings/manage','PATCH',moved,created.editToken),200);assert.equal(same.notification,'skipped');
    pass('private editing, immutable email, previous slot released, no-op skipped');
    stage='SMTP confirmation and update';
    const mailEntries=await messages(created.id);assert.equal(mailEntries.length,2);
    for(const kind of ['created','updated'])assert(mailEntries.find(m=>m.kind===kind)?.text.includes(editURL(mail.base,created.editToken)));
    pass('two actual local SMTP receipts, same secret link, no duplicate message');
    stage='admin list/stats';
    const filtered=expect(await admin('/bookings?search=M09%20QA&status=booked&date='+date),200).bookings;
    assert.equal(filtered.length,1);assert.equal(filtered[0].id,created.id);assert(!('edit_token_hash' in filtered[0]));
    const stats=expect(await admin('/stats'),200);assert.equal(stats.total,1);assert.equal(stats.booked,1);assert.equal(stats.byType.find(t=>t.id===types[0].id).total,1);
    expect(await admin('/blocked-days','POST',{date}),409);
    pass('joined list/filter, SQL statistics, occupied day cannot be blocked');
    stage='cancel';
    const cancelled=expect(await admin('/bookings/'+created.id,'DELETE'),200);assert.equal(cancelled.notification,'captured');assert.equal(cancelled.booking.status,'cancelled');
    const repeated=expect(await admin('/bookings/'+created.id,'DELETE'),200);assert.equal(repeated.notification,'skipped');
    const final=expect(await request('/api/bookings/manage','GET',undefined,created.editToken),200);assert.equal(final.editable,false);
    const entries=await messages(created.id);assert.equal(entries.length,3);assert(!entries.find(m=>m.kind==='cancelled').text.includes('#/booking/edit/'));assert((await avail(date)).slots[1].available);
    expect(await request('/api/bookings/manage','PATCH',moved,created.editToken),409);
    pass('admin cancellation, history retained, slot freed, SMTP cancellation without token');
    stage='blocking';
    expect(await admin('/blocked-days','POST',{date}),200);assert((await avail(date)).slots.every(s=>!s.available));
    expect(await request('/api/bookings','POST',form),409);
    expect(await admin('/blocked-days/'+date,'DELETE'),200);assert((await avail(date)).slots.every(s=>s.available));
    pass('block/unblock schedule and reject booking on closed day');
    stage='SMTP fault';simulateFailure=true;
    const failure=expect(await request('/api/bookings','POST',{...form,email:'m09-failure@example.invalid'}),201);assert.equal(failure.notification,'failed');
    const [[persisted]]=await pool.execute('SELECT status FROM bookings WHERE id=?',[failure.id]);assert.equal(persisted.status,'booked');assert(!(await avail(date)).slots[0].available);assert.equal((await messages(failure.id)).length,0);
    expect(await admin('/bookings/'+failure.id,'DELETE'),200);
    pass('simulated SMTP failure does not roll back a committed booking');
    stage='final integrity';
    const [[totals]]=await pool.execute("SELECT COUNT(*) AS total, SUM(status='booked') AS active FROM bookings");assert.equal(Number(totals.total),2);assert.equal(Number(totals.active),0);
    assert((await avail(date)).slots.every(s=>s.available));
    pass('all QA fixtures cancelled; both slots free; isolated database retained for SQL examples');
    console.log(`M09: ${count}/10 checks passed. No external mail sent.`);
    console.log('QA database for M10: '+database);
    console.log('Original database was backed up; no writes to it were performed by this runner.');
  }finally{
    if(server)await new Promise(resolve=>server.close(resolve));
    if(transport)transport.close();
    if(capture)await new Promise(resolve=>capture.close(resolve));
    if(pool)await pool.end();
    fs.rmSync(dir,{recursive:true,force:true});
  }
}
main().catch(err=>{console.error(`M09 failed at ${stage}: ${err.code||err.name}. QA database (if provisioned): ${database}.`);if(err.code==='ERR_ASSERTION'&&/^Expected HTTP/.test(err.message))console.error(err.message);process.exitCode=1;});
