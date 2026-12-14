'use strict';
const express = require('express');
const { AdminAuth } = require('../services/AdminAuth');
const { AdminService } = require('../services/AdminService');
const { requireAdmin } = require('../middleware/auth');
const { notifyResult } = require('../services/notifications');
function createAdminAuthRouter(pool, secret, schedule, notify) {
  const router = express.Router();
  const auth = new AdminAuth(pool, secret);
  router.post('/login', async (req, res) => {
    res.json(await auth.login(req.body, req.ip || 'local'));
  });
  // All future administrative routes must be mounted after this guard.
  router.use(requireAdmin(auth));
  router.get('/me', (req, res) => res.json({ admin: req.admin }));
  const admin = new AdminService(pool, schedule);
  router.get('/bookings', async (req, res) => res.json(await admin.list(req.query)));
  router.delete('/bookings/:id', async (req, res) => {
    const result = await admin.cancel(req.params.id);
    res.json(await notifyResult(result, 'cancelled', notify));
  });
  router.get('/stats', async (_req, res) => res.json(await admin.stats()));
  router.get('/blocked-days', async (_req, res) => res.json(await admin.blockedDays()));
  router.post('/blocked-days', async (req, res) => res.json(await admin.setBlocked(req.body?.date, true)));
  router.delete('/blocked-days/:date', async (req, res) => res.json(await admin.setBlocked(req.params.date, false)));
  return router;
}
module.exports = { createAdminAuthRouter };
