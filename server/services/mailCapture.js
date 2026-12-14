'use strict';
const fs = require('node:fs/promises');
const path = require('node:path');
const {randomUUID} = require('node:crypto');
const INBOX = path.resolve(__dirname,'../.mail-inbox');
const escape = value => String(value ?? '').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
function renderText(text) {
  return String(text || '').split(/\r?\n/).map(line => {
    // Only render our exact edit-link format, never incoming HTML or arbitrary URLs.
    if (/^https?:\/\/[^\s]+#\/booking\/edit\/[a-f0-9]{64}$/.test(line)) {
      try { const url = new URL(line); if (url.protocol === 'https:' || ['localhost','127.0.0.1'].includes(url.hostname)) return `<a href="${escape(url.href)}" rel="noreferrer">Редагувати запис (персональне посилання)</a>`; } catch { /* use plain text below */ }
    }
    return escape(line);
  }).join('\n');
}
function renderInbox(messages) {
  return `<!doctype html><html lang="uk"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="referrer" content="no-referrer"><title>Katya Photography — SMTP</title><style>body{font:16px/1.5 system-ui,sans-serif;background:#eee;color:#181818;max-width:920px;margin:35px auto;padding:0 18px}h1{font-size:32px}article{background:white;border:1px solid #ddd;border-radius:12px;padding:24px;margin:16px 0}pre{white-space:pre-wrap;overflow-wrap:anywhere;font:inherit}small{color:#666}a{color:#a34d17}</style><h1>Тестова пошта Katya Photography</h1><p>Локальний SMTP · повідомлень: ${messages.length}. Листи не надсилалися до зовнішніх поштових скриньок. Оновіть сторінку після нових операцій.</p>${messages.map(m=>`<article><small>${escape(m.receivedAt)} · ${escape(m.kind)}</small><h2>${escape(m.subject)}</h2><p>Кому: ${escape(m.to)}</p><pre>${renderText(m.text)}</pre></article>`).join('')}</html>`;
}
async function readMessages(dir = INBOX) {
  const names = await fs.readdir(dir).catch(err=>{if(err.code==='ENOENT') return [];throw err;});
  const messages = await Promise.all(names.filter(n=>n.endsWith('.message.json')).map(async n=>JSON.parse(await fs.readFile(path.join(dir,n),'utf8'))));
  return messages.sort((a,b)=>b.receivedAt.localeCompare(a.receivedAt));
}
async function startCapture(port, dir=INBOX) {
  const { SMTPServer } = require('smtp-server');
  const { simpleParser } = require('mailparser');
  await fs.mkdir(dir,{recursive:true});
  const refresh = async()=>fs.writeFile(path.join(dir,'index.html'),renderInbox(await readMessages(dir)),'utf8');
  await refresh();
  let pending=Promise.resolve();
  const server = new SMTPServer({authOptional:true,disabledCommands:['AUTH','STARTTLS'],disableReverseLookup:true,size:65536,
    onData(stream,session,callback){
      const chunks=[];let length=0, finished=false;
      const done=(...args)=>{if(!finished){finished=true;callback(...args);}};
      stream.on('data',chunk=>{length+=chunk.length;if(length<=65536) chunks.push(chunk);});
      stream.once('error',done);
      stream.once('end',()=>{
        if(finished)return;
        if(stream.sizeExceeded || length>65536) return done(Object.assign(new Error('Message too large'),{responseCode:552}));
        const raw=Buffer.concat(chunks);
        const work=async()=>{
          const parsed=await simpleParser(raw,{skipHtmlToText:true,skipTextToHtml:true});
          const entry={receivedAt:new Date().toISOString(),subject:parsed.subject||'',to:session.envelope.rcptTo.map(r=>r.address).join(', '),text:parsed.text||'',kind:String(parsed.headers.get('x-katya-event')||''),bookingId:String(parsed.headers.get('x-katya-booking')||'')};
          const name=`${Date.now()}-${randomUUID()}`;
          await fs.writeFile(path.join(dir,`${name}.eml`),raw,{flag:'wx'});
          await fs.writeFile(path.join(dir,`${name}.message.json`),JSON.stringify(entry,null,2),{flag:'wx'});
          await refresh();
        };
        const current=pending.then(work);pending=current.catch(()=>{});
        current.then(()=>done(null,'Captured locally'),()=>done(new Error('Local capture failed')));
      });
    }
  });
  await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(port,'127.0.0.1',()=>{server.removeListener('error',reject);resolve();});});
  server.on('error',()=>console.error('Local SMTP listener error'));
  return server;
}
module.exports={INBOX,renderInbox,readMessages,startCapture};
