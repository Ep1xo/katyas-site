'use strict';
const express = require('express');
const { BookingService, readBearer } = require('../services/BookingService');
function createBookingRouter(pool, schedule) {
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
    res.status(201).json(await service.create(req.body));
  });
  router.get('/bookings/manage', async (req, res) => {
    res.json(await service.get(readBearer(req.get('Authorization'))));
  });
  router.patch('/bookings/manage', async (req, res) => {
    res.json(await service.update(readBearer(req.get('Authorization')), req.body));
  });
  return router;
}
module.exports = { createBookingRouter };
