'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { rotateDeveloper } = require('../recover-m07');
const password = 'A'.repeat(24);
function mock({ db = 'katya_photography', match = true } = {}) {
  const events = [];
  const conn = {
    async beginTransaction() { events.push('begin'); },
    async execute(sql, args) {
      if (sql.includes('DATABASE()')) return [[{ name: db }]];
      if (sql.includes('FOR UPDATE')) { assert.deepEqual(args, ['developer']); return [[{ id: 2 }]]; }
      if (sql.startsWith('UPDATE')) { assert.deepEqual(args, ['hash', 2, 'developer']); events.push('update'); return [{ affectedRows: 1 }]; }
      assert.deepEqual(args, [2]); return [[{ password_hash: 'hash' }]];
    },
    async commit() { events.push('commit'); }, async rollback() { events.push('rollback'); }, release() { events.push('release'); }
  };
  return { pool: { async getConnection() { return conn; } }, bcrypt: { async hash(p, cost) { assert.equal(p, password); assert.equal(cost, 12); return 'hash'; }, async compare() { return match; } }, events };
}
test('rotates only developer and commits verified hash', async () => {
  const m = mock(); assert.equal(await rotateDeveloper(m.pool, m.bcrypt, () => password), password); assert.deepEqual(m.events, ['begin','update','commit','release']);
});
test('rolls back if stored hash does not match', async () => {
  const m = mock({ match: false }); await assert.rejects(rotateDeveloper(m.pool,m.bcrypt,()=>password)); assert.deepEqual(m.events,['begin','update','rollback','release']);
});
test('refuses unexpected database before update', async () => {
  const m = mock({ db: 'other' }); await assert.rejects(rotateDeveloper(m.pool,m.bcrypt,()=>password)); assert.deepEqual(m.events,['begin','rollback','release']);
});
