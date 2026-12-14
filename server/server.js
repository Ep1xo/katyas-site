'use strict';
const express = require('express');
const { loadConfig } = require('./config');
const { createPool } = require('./db');
const { createScheduleService } = require('./services/schedule');
const { createBookingRouter } = require('./routes/booking');
const { createAdminAuthRouter } = require('./routes/auth');
const { startMailer } = require('./mailer');

function createApp(pool, schedule, frontendOrigins, adminSecret, notify = async () => 'failed') {
  const app = express();
  app.disable('x-powered-by');
  app.use('/api', (req, res, next) => {
    res.set('Cache-Control', 'no-store');
    const origin = req.get('Origin');
    if (origin) {
      res.vary('Origin');
      if (!frontendOrigins.includes(origin)) return res.status(403).json({ code: 'ORIGIN_NOT_ALLOWED', message: 'Доступ заборонено.' });
      res.set('Access-Control-Allow-Origin', origin);
      res.set('Access-Control-Allow-Methods', 'GET, POST, PATCH, DELETE, OPTIONS');
      res.set('Access-Control-Allow-Headers', 'Content-Type, Authorization');
    }
    if (req.method === 'OPTIONS') return res.sendStatus(204);
    next();
  });
  app.use('/api', express.json({ limit: '16kb' }));
  app.get('/api/health', async (_req, res) => {
    const [[row]] = await pool.execute('SELECT DATABASE() AS name, VERSION() AS version');
    res.json({ status: 'ok', database: 'connected', name: row.name, mysqlVersion: row.version });
  });
  app.use('/api', createBookingRouter(pool, schedule, notify));
  app.use('/api/admin', createAdminAuthRouter(pool, adminSecret, schedule, notify));
  app.use((_req, res) => res.status(404).json({ code: 'NOT_FOUND', message: 'Ресурс не знайдено.' }));
  app.use((err, _req, res, _next) => {
    if ([400, 401, 404, 409, 429].includes(err.status) && err.publicCode) return res.status(err.status).json({ code: err.publicCode, message: err.message });
    if (err.type === 'entity.parse.failed') return res.status(400).json({ code: 'INVALID_JSON', message: 'Некоректні дані.' });
    if (err.type === 'entity.too.large') return res.status(413).json({ code: 'PAYLOAD_TOO_LARGE', message: 'Завеликий запит.' });
    // Never print SQL, request bodies, tokens or credentials.
    console.error('API error:', err.code || err.name || 'unknown');
    const unavailable = ['ECONNREFUSED', 'ETIMEDOUT', 'PROTOCOL_CONNECTION_LOST', 'ECONNRESET', 'ER_CON_COUNT_ERROR'].includes(err.code);
    return res.status(unavailable ? 503 : 500).json({ code: unavailable ? 'DB_UNAVAILABLE' : 'SERVER_ERROR', message: 'Сервіс тимчасово недоступний.' });
  });
  return app;
}

async function start() {
  const config = loadConfig();
  const pool = createPool(config.db);
  let mailer;
  try {
    const [[row]] = await pool.execute('SELECT DATABASE() AS name, VERSION() AS version, CURRENT_USER() AS account');
    const schedule = createScheduleService(pool);
    await schedule.ensureSchedule();
    mailer = await startMailer();
    const app = createApp(pool, schedule, config.frontendOrigins, config.adminSecret, mailer.notify);
    const server = await new Promise((resolve, reject) => {
      const listener = app.listen(config.port, config.host, () => resolve(listener));
      listener.once('error', reject);
    });
    console.log(`MySQL connected: ${row.name} (${row.version})`);
    console.log(`Database account: ${row.account}`);
    console.log('Schedule ready: 30 dates, 8 hourly slots per date.');
    console.log(`API ready: http://${config.host}:${config.port}/api/health`);
    let stopping = false;
    const stop = () => {
      if (stopping) return;
      stopping = true;
      server.close(() => { mailer.close(); pool.end().catch(() => {}); });
    };
    process.on('SIGINT', stop);
    process.on('SIGTERM', stop);
  } catch (err) {
    if (mailer) mailer.close();
    await pool.end().catch(() => {});
    throw err;
  }
}
if (require.main === module) start().catch(err => {
  // Config messages are controlled; database errors may include SQL or secrets.
  console.error('Startup failed:', err.code || (err.message.startsWith('Missing') || err.message.startsWith('Invalid') ? err.message : err.name));
  if (err.scheduleStage) console.error('Schedule stage:', err.scheduleStage);
  if (err.scheduleConstraint) console.error('CHECK constraint:', err.scheduleConstraint);
  process.exitCode = 1;
});
module.exports = { createApp, start };
