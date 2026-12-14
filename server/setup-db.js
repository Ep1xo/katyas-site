'use strict';
// Local provisioning only. The application itself never runs as root.
const fs = require('node:fs');
const path = require('node:path');
const { randomBytes } = require('node:crypto');
const { spawnSync } = require('node:child_process');

const envPath = path.join(__dirname, '.env');
const mysql = process.env.MYSQL_EXE || 'C:\\Program Files\\MySQL\\MySQL Server 26.10\\bin\\mysql.exe';
const username = 'katya_app';
const database = 'katya_photography';

function main() {
  if (!fs.existsSync(mysql) && !process.env.MYSQL_EXE) {
    throw new Error('MySQL client not found. Set MYSQL_EXE to its full path.');
  }
  let password;
  if (fs.existsSync(envPath)) {
    const { parseEnv } = require('node:util');
    const previous = parseEnv(fs.readFileSync(envPath, 'utf8'));
    if (previous.DB_USER !== username || previous.DB_NAME !== database ||
        previous.DB_HOST !== '127.0.0.1' || previous.DB_PORT !== '3306' ||
        !/^[0-9a-f]{64}$/.test(previous.DB_PASSWORD || '')) {
      throw new Error('Existing .env is not a matching generated configuration. Kept unchanged.');
    }
    password = previous.DB_PASSWORD;
  } else {
    password = randomBytes(32).toString('hex');
    const template = fs.readFileSync(path.join(__dirname, '.env.example'), 'utf8');
    fs.writeFileSync(envPath, template.replace('replace_using_npm_run_setup', password), { mode: 0o600, flag: 'wx' });
  }
  const filename = `.db-setup-${randomBytes(8).toString('hex')}.sql`;
  const filepath = path.join(__dirname, filename);
  const account = "'katya_app'@'127.0.0.1'";
  // Fixed identifiers, and password restricted to hex characters above.
  const sql = `CREATE USER IF NOT EXISTS ${account} IDENTIFIED BY '${password}';
ALTER USER ${account} IDENTIFIED BY '${password}';
GRANT SELECT ON katya_photography.* TO ${account};
GRANT INSERT, UPDATE ON katya_photography.work_days TO ${account};
GRANT INSERT, UPDATE ON katya_photography.time_slots TO ${account};
GRANT INSERT, UPDATE ON katya_photography.bookings TO ${account};
GRANT INSERT, UPDATE ON katya_photography.admins TO ${account};
SELECT 'M02: application account ready' AS result;
`;
  console.log('Enter the existing MySQL ROOT password when prompted. It is not saved.');
  try {
    fs.writeFileSync(filepath, sql, { mode: 0o600, flag: 'wx' });
    const result = spawnSync(mysql, ['--commands=ON', '--protocol=TCP', '--default-character-set=utf8mb4', '-h', '127.0.0.1', '-P', '3306', '-u', 'root', '-p', '-e', `source ${filename}`], {
      cwd: __dirname, stdio: 'inherit', windowsHide: false
    });
    if (result.error || result.status !== 0) throw new Error('MySQL setup failed. Existing .env retained for retry.');
    console.log('Setup complete. Private credentials saved in server/.env (do not share).');
  } finally {
    fs.rmSync(filepath, { force: true });
  }
}
try { main(); } catch (err) { console.error(err.message); process.exitCode = 1; }
