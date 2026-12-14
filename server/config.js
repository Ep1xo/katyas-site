'use strict';
const path = require('node:path');
const fs = require('node:fs');

function loadConfig() {
  const filename = path.join(__dirname, '.env');
  if (!fs.existsSync(filename)) throw new Error('Missing server/.env. Run npm run setup in server first.');
  process.loadEnvFile(filename);
  const env = process.env;
  const port = (name, fallback) => {
    const value = Number(env[name] || fallback);
    if (!Number.isInteger(value) || value < 1 || value > 65535) throw new Error(`Invalid ${name}`);
    return value;
  };
  if (!env.DB_USER || !env.DB_PASSWORD || !env.DB_NAME || env.DB_PASSWORD === 'replace_using_npm_run_setup') {
    throw new Error('Missing database credentials. Run npm run setup first.');
  }
  return {
    adminSecret: env.ADMIN_JWT_SECRET,
    host: env.HOST || '127.0.0.1', port: port('PORT', 3001),
    frontendOrigins: (env.FRONTEND_ORIGINS || 'http://localhost:3000,http://127.0.0.1:3000').split(',').map(s => s.trim()).filter(Boolean),
    db: { host: env.DB_HOST || '127.0.0.1', port: port('DB_PORT', 3306), user: env.DB_USER, password: env.DB_PASSWORD, database: env.DB_NAME }
  };
}
module.exports = { loadConfig };
