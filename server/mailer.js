'use strict';
const {settings,createNotifier} = require('./services/notifications');
const {startCapture,INBOX} = require('./services/mailCapture');
async function startMailer(env=process.env) {
  const config=settings(env);
  const nodemailer=require('nodemailer');
  const transport=nodemailer.createTransport(config.transport);
  let capture;
  try {
    if(config.mode==='capture') capture=await startCapture(config.port);
    console.log(config.mode==='capture' ? `Mail capture ready: 127.0.0.1:${config.port} (local only)` : 'Mail mode: external SMTP (TLS required)');
    if(capture) console.log('Test inbox: server/.mail-inbox/index.html');
    return {notify:createNotifier(transport,config), close:()=>{transport.close();if(capture)capture.close();}, inbox:INBOX};
  } catch(err) { transport.close();if(capture)capture.close();throw err; }
}
module.exports={startMailer};
