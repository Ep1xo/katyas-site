'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { AdminAuth, loginInput, SESSION_SECONDS } = require('../services/AdminAuth');
const { requireAdmin } = require('../middleware/auth');
const secret = 'a'.repeat(64);
const token = 'header.payload.signature';
const row = { id: 1, username: 'photographer', password_hash: 'mock-hash' };
function setup({ user = row, claims = { sub: '1', role: 'admin', exp: 1234 }, missing = false, badJwt = false } = {}) {
  const calls = [];
  const pool = { async execute(sql, params) { calls.push({ sql, params }); return [[missing || (typeof params[0] === 'string' && params[0] !== 'photographer') ? undefined : user]]; } };
  const bcrypt = { hashSync: () => 'dummy', compare: async (password, hash) => password === 'correct' && hash === 'mock-hash' };
  const jwt = { sign(payload, key, opts) { calls.push({ payload, key, opts }); return token; }, verify(value, key, opts) { calls.push({ value, key, opts }); if (badJwt) throw new Error('bad signature'); return claims; } };
  let now = 1000;
  return { auth: new AdminAuth(pool, secret, { bcrypt, jwt, clock: () => now }), calls, advance: () => { now += 16 * 60 * 1000; } };
}
test('validates credentials before accessing database; bcrypt byte limit is enforced', () => {
  assert.deepEqual(loginInput({ username: ' PHOTOGRAPHER ', password: 'pass' }), { username: 'photographer', password: 'pass' });
  for (const bad of [null, {}, { username: 'x', password: 'і'.repeat(37) }, { username: "' OR 1=1", password: 'x' }, { username: 'x', password: 'x', role: 'admin' }]) assert.throws(() => loginInput(bad), { status: 401 });
});
test('login selects by parameter and signs role-scoped JWT without password hash', async () => {
  const { auth, calls } = setup();
  assert.deepEqual(await auth.login({ username: 'photographer', password: 'correct' }), { token, expiresIn: SESSION_SECONDS, admin: { id: 1, username: 'photographer' } });
  assert.deepEqual(calls[0].params, ['photographer']); assert.match(calls[0].sql, /username=\?/);
  assert.equal(calls[1].opts.algorithm, 'HS256'); assert.equal(calls[1].opts.expiresIn, SESSION_SECONDS); assert.equal(calls[1].opts.subject, '1');
});
test('wrong and unknown login rejected identically', async () => {
  const { auth } = setup();
  await assert.rejects(auth.login({ username: 'photographer', password: 'wrong' }), { status: 401, publicCode: 'ADMIN_UNAUTHORIZED' });
  await assert.rejects(auth.login({ username: 'unknown', password: 'wrong' }), { status: 401, publicCode: 'ADMIN_UNAUTHORIZED' });
});
test('missing credentials, booking token and invalid JWT cannot authenticate', async () => {
  const { auth, calls } = setup({ badJwt: true });
  for (const header of [undefined, `Bearer ${'b'.repeat(64)}`, `Bearer ${token}`]) await assert.rejects(auth.authenticate(header), { status: 401 });
  assert.equal(calls.filter(x => x.sql).length, 0);
});
test('verifies claims and looks up existing account; missing account is rejected', async () => {
  const { auth, calls } = setup();
  assert.deepEqual(await auth.authenticate(`Bearer ${token}`), { id: 1, username: 'photographer' });
  assert.deepEqual(calls[0].opts.algorithms, ['HS256']); assert.equal(calls[0].opts.audience, 'katya-admin');
  assert.deepEqual(calls[1].params, [1]);
  for (const options of [{ missing: true }, { claims: { role: 'customer', sub: '1', exp: 1234 } }, { claims: { role: 'admin', sub: '1' } }]) await assert.rejects(setup(options).auth.authenticate(`Bearer ${token}`), { status: 401 });
});
test('login rate limit is enforced and expires', async () => {
  const { auth, advance } = setup();
  for (let i = 0; i < 12; i++) await assert.rejects(auth.login({ username: 'photographer', password: 'wrong' }), { status: 401 });
  await assert.rejects(auth.login({ username: 'photographer', password: 'correct' }), { status: 429 });
  advance(); assert.equal((await auth.login({ username: 'photographer', password: 'correct' })).token, token);
});
test('middleware passes only authenticated requests', async () => {
  const { auth } = setup(); const req = { get: () => `Bearer ${token}` }; let called = false;
  await requireAdmin(auth)(req, {}, () => { called = true; }); assert(called); assert.equal(req.admin.username, 'photographer');
  await assert.rejects(requireAdmin(auth)({ get: () => undefined }, {}, () => assert.fail()), { status: 401 });
});
