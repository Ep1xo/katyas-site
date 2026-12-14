'use strict';
const subjects = {
  created: 'Запис на фотосесію підтверджено',
  updated: 'Дані запису на фотосесію змінено',
  cancelled: 'Запис на фотосесію скасовано'
};
function settings(env = process.env) {
  const mode = env.MAIL_MODE || 'capture';
  if (!['capture','smtp'].includes(mode)) throw new Error('Invalid MAIL_MODE');
  const base = new URL(env.PUBLIC_SITE_URL || 'http://localhost:3000/katyas-site/');
  if (base.username || base.password || base.hash || base.search || !(base.protocol === 'https:' || (base.protocol === 'http:' && ['localhost','127.0.0.1'].includes(base.hostname)))) throw new Error('Invalid PUBLIC_SITE_URL');
  const port = Number(mode === 'capture' ? env.MAIL_CAPTURE_PORT || 2525 : env.MAIL_PORT || 587);
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('Invalid mail port');
  const from = mode === 'capture' ? 'photography@example.invalid' : env.MAIL_FROM;
  if (!from || (mode === 'smtp' && (!env.MAIL_HOST || !env.MAIL_USER || !env.MAIL_PASSWORD))) throw new Error('Missing SMTP configuration');
  const transport = mode === 'capture' ? { host:'127.0.0.1', port, secure:false, ignoreTLS:true, allowInternalNetworkInterfaces:true } : {
    host:env.MAIL_HOST, port, secure:port===465, requireTLS:port!==465,
    auth:{user:env.MAIL_USER,pass:env.MAIL_PASSWORD}, tls:{rejectUnauthorized:true}
  };
  return { mode, port, from, base:base.href, transport:{...transport,connectionTimeout:5000,greetingTimeout:5000,socketTimeout:10000} };
}
function editURL(base, token) {
  if (!/^[a-f0-9]{64}$/.test(token || '')) throw new Error('Invalid edit token');
  const url = new URL(base); url.hash = `/booking/edit/${token}`; return url.href;
}
function compose(kind, booking, token, config) {
  if (!Object.hasOwn(subjects,kind)) throw new Error('Invalid notification kind');
  // Only one recipient. Never interpolate untrusted data into message headers.
  if (typeof booking.email !== 'string' || !/^[^\s@,;<>:"\\]+@[^\s@,;<>:"\\]+\.[^\s@,;<>:"\\]+$/.test(booking.email)) throw new Error('Invalid recipient');
  const body = [subjects[kind] + '.', '', `Номер запису: №${booking.id}`, `Тематика: ${booking.photoTypeName}`, `Дата: ${booking.date}`, `Час: ${booking.startTime} (за Києвом)`, `Статус: ${kind === 'cancelled' ? 'Скасовано' : 'Заброньовано'}`];
  if (kind !== 'cancelled') body.push('', 'Персональне посилання для редагування:', editURL(config.base,token), 'Не передавайте це посилання іншим особам.');
  else body.push('', 'Цей час звільнено. За потреби створіть новий запис.');
  body.push('', 'Katya Photography');
  return { from:config.from, to:{address:booking.email,name:''}, subject:`${subjects[kind]} — №${booking.id}`, text:body.join('\n'), headers:{'X-Katya-Event':kind,'X-Katya-Booking':String(booking.id)}, disableFileAccess:true, disableUrlAccess:true };
}
function createNotifier(transport, config) {
  return async (kind, booking, token) => {
    try {
      const info = await transport.sendMail(compose(kind,booking,token,config));
      if (!info.accepted?.length || info.rejected?.length) throw new Error('Recipient rejected');
      return config.mode === 'capture' ? 'captured' : 'sent';
    } catch {
      // Do not log message contents, recipient, URL, credentials or SMTP response.
      console.warn('Notification delivery failed:', kind);
      return 'failed';
    }
  };
}
// Call only after the service has committed its SQL transaction.
async function notifyResult(result, kind, notify, token) {
  if (kind !== 'created' && !result.changed) return {...result, notification:'skipped'};
  let notification = 'failed';
  try { notification = await notify(kind,result.booking,token); } catch { console.warn('Notification delivery failed:',kind); }
  return {...result,notification};
}
module.exports = {settings, editURL, compose, createNotifier, notifyResult};
