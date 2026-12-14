'use strict';
const express = require('express');
const { BookingService, readBearer } = require('../services/BookingService');
const { notifyResult } = require('../services/notifications');
function createBookingRouter(pool, schedule, notify) {
  const router = express.Router();
  const service = new BookingService(pool, schedule);
  router.get('/photo-types', async (_req, res) => {
    const [rows] = await pool.execute('SELECT id, name FROM photo_types ORDER BY id');
    res.json(rows);
  });
  router.get('/availability', async (req, res) => {
    res.json(await schedule.getAvailability(req.query.date));
  });
  router.post('/bookings', async (req, res) => {
    const result = await service.create(req.body);
    res.status(201).json(await notifyResult(result, 'created', notify, result.editToken));
  });
  router.get('/bookings/manage', async (req, res) => {
    res.json(await service.get(readBearer(req.get('Authorization'))));
  });
  router.patch('/bookings/manage', async (req, res) => {
    const token = readBearer(req.get('Authorization'));
    const result = await service.update(token, req.body);
    res.json(await notifyResult(result, 'updated', notify, token));
  });
  return router;
}
module.exports = { createBookingRouter };
