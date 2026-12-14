'use strict';
const { randomBytes } = require('node:crypto');
const ISSUER = 'katya-photography';
const AUDIENCE = 'katya-admin';
const SESSION_SECONDS = 8 * 60 * 60;
const unauthorized = () => Object.assign(new Error('Неправильний логін, пароль або сеанс завершено.'), { status: 401, publicCode: 'ADMIN_UNAUTHORIZED' });
const tooMany = () => Object.assign(new Error('Забагато спроб входу. Спробуйте через 15 хвилин.'), { status: 429, publicCode: 'LOGIN_LIMIT' });
const validSecret = s => typeof s === 'string' && /^[a-f0-9]{64}$/.test(s);
function loginInput(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body) || Object.keys(body).some(k => !['username', 'password'].includes(k))) throw unauthorized();
  const username = typeof body.username === 'string' ? body.username.trim().toLowerCase() : '';
  const password = body.password;
  if (!/^[a-z0-9_-]{1,50}$/.test(username) || typeof password !== 'string' || !password || Buffer.byteLength(password, 'utf8') > 72) throw unauthorized();
  return { username, password };
}
function publicAdmin(row) { return { id: row.id, username: row.username }; }
class AdminAuth {
  constructor(pool, secret, deps = {}) {
    if (!validSecret(secret)) throw new Error('Invalid ADMIN_JWT_SECRET. Run npm run create-admins.');
    this.pool = pool; this.secret = secret;
    this.bcrypt = deps.bcrypt || require('bcryptjs');
    this.jwt = deps.jwt || require('jsonwebtoken');
    // Comparable password-check cost for an unknown username. Never used as a real account.
    this.dummyHash = this.bcrypt.hashSync(randomBytes(24).toString('hex'), 12);
    this.clock = deps.clock || Date.now;
    this.attempts = new Map();
  }
  checkRate(key) {
    const now = this.clock();
    for (const [k, state] of this.attempts) if (state.until <= now) this.attempts.delete(k);
    const state = this.attempts.get(key) || { count: 0, until: now + 15 * 60 * 1000 };
    if (state.count >= 12) throw tooMany();
    state.count++; this.attempts.set(key, state);
  }
  async login(body, key = 'local') {
    this.checkRate(key);
    const { username, password } = loginInput(body);
    const [[row]] = await this.pool.execute('SELECT id, username, password_hash FROM admins WHERE username=? LIMIT 1', [username]);
    const matches = await this.bcrypt.compare(password, row?.password_hash || this.dummyHash);
    if (!row || !matches) throw unauthorized();
    const token = this.jwt.sign({ role: 'admin' }, this.secret, {
      algorithm: 'HS256', issuer: ISSUER, audience: AUDIENCE, subject: String(row.id), expiresIn: SESSION_SECONDS
    });
    return { token, expiresIn: SESSION_SECONDS, admin: publicAdmin(row) };
  }
  async authenticate(header) {
    const match = typeof header === 'string' && /^Bearer ([A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+)$/i.exec(header);
    if (!match || match[1].length > 2048) throw unauthorized();
    let claims;
    try { claims = this.jwt.verify(match[1], this.secret, { algorithms: ['HS256'], issuer: ISSUER, audience: AUDIENCE }); }
    catch { throw unauthorized(); }
    if (!claims || claims.role !== 'admin' || !Number.isInteger(claims.exp) || typeof claims.sub !== 'string' || !/^[1-9]\d{0,9}$/.test(claims.sub) || Number(claims.sub) > 4294967295) throw unauthorized();
    const [[row]] = await this.pool.execute('SELECT id, username FROM admins WHERE id=? LIMIT 1', [Number(claims.sub)]);
    if (!row) throw unauthorized();
    return publicAdmin(row);
  }
}
module.exports = { AdminAuth, loginInput, validSecret, SESSION_SECONDS };
