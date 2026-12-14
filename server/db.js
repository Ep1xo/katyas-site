'use strict';
const mysql = require('mysql2/promise');
function createPool(config) {
  const pool = mysql.createPool({
    ...config, charset: 'utf8mb4', timezone: 'Z', dateStrings: true,
    waitForConnections: true, connectionLimit: 5, queueLimit: 30, connectTimeout: 5000,
    multipleStatements: false,
    // Local coursework only: permit RSA key retrieval on IPv4 loopback.
    // Remote databases must use verified TLS or a trusted pinned server key.
    allowPublicKeyRetrieval: config.host === '127.0.0.1'
  });
  return pool;
}
module.exports = { createPool };
