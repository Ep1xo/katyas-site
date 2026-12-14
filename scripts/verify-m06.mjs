import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loginAdmin, getAdmin, readAdminSession, saveAdminSession } from '../src/admin/adminApi.js';
const token = 'head.body.sig';
const admin = { id: 1, username: 'photographer' };
const response = (value, status = 200) => new Response(JSON.stringify(value), { status });
test('admin login posts credentials and validates response', async t => {
  t.mock.method(globalThis, 'fetch', async (url, init) => { assert(url.endsWith('/api/admin/login')); assert.equal(init.method, 'POST'); assert.deepEqual(JSON.parse(init.body), { username: 'photographer', password: 'pw' }); return response({ token, admin }); });
  assert.deepEqual(await loginAdmin('photographer', 'pw'), { token, admin });
});
test('admin session uses bearer header and surfaces unauthorized status', async t => {
  const mock = t.mock.method(globalThis, 'fetch', async (url, init) => { assert(url.endsWith('/api/admin/me')); assert.equal(init.headers.Authorization, `Bearer ${token}`); return response({ admin }); });
  assert.deepEqual(await getAdmin(token), admin);
  mock.mock.mockImplementation(async () => response({ message: 'Denied' }, 401));
  await assert.rejects(getAdmin(token), { status: 401 });
});
test('session storage holds only JWT and clears on logout', () => {
  const map = new Map(); const storage = { getItem: k => map.get(k), setItem: (k,v) => map.set(k,v), removeItem: k => map.delete(k) };
  assert.equal(readAdminSession(storage), null); saveAdminSession(token, storage); assert.equal(readAdminSession(storage), token); saveAdminSession(null, storage); assert.equal(readAdminSession(storage), null); saveAdminSession('a'.repeat(64), storage); assert.equal(readAdminSession(storage), null);
});
