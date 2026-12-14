'use strict';
const express = require('express');
const { AdminAuth } = require('../services/AdminAuth');
const { requireAdmin } = require('../middleware/auth');
function createAdminAuthRouter(pool, secret) {
  const router = express.Router();
  const auth = new AdminAuth(pool, secret);
  router.post('/login', async (req, res) => {
    res.json(await auth.login(req.body, req.ip || 'local'));
  });
  // All future administrative routes must be mounted after this guard.
  router.use(requireAdmin(auth));
  router.get('/me', (req, res) => res.json({ admin: req.admin }));
  return router;
}
module.exports = { createAdminAuthRouter };
