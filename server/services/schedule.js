'use strict';
const { HOURS, addDays, kyivNow, inWindow, isFuture } = require('./calendar');

function createScheduleService(pool, clock = kyivNow) {
  let initializedDate = null;
  let running = null;
  async function initialize(date) {
    const dates = Array.from({ length: 30 }, (_, i) => addDays(date, i));
    const conn = await pool.getConnection();
    let stage = 'begin';
    try {
      await conn.beginTransaction();
      stage = 'work_days';
      // Text protocol, explicit default, only validated calendar dates are parameters.
      await conn.query(`INSERT INTO work_days (work_date, is_blocked) VALUES ${dates.map(() => '(?, 0)').join(', ')}
        ON DUPLICATE KEY UPDATE id = work_days.id`, dates);
      stage = 'time_slots';
      // Match the successful M01 seed: fixed SQL TIME literals, no binary TIME parameters.
      await conn.query(`INSERT INTO time_slots (work_day_id, start_time)
        SELECT d.id, h.start_time FROM work_days d
        CROSS JOIN (${HOURS.map((hour, i) => `${i ? 'UNION ALL ' : ''}SELECT CAST('${hour}' AS TIME) AS start_time`).join(' ')}) h
        WHERE d.work_date BETWEEN ? AND ?
        ON DUPLICATE KEY UPDATE id = time_slots.id`, [dates[0], dates[29]]);
      stage = 'commit';
      await conn.commit();
    } catch (err) {
      await conn.rollback().catch(() => {});
      err.scheduleStage = stage;
      // Report only known schema identifiers, never SQL or configuration values.
      if (err.code === 'ER_CHECK_CONSTRAINT_VIOLATED') {
        err.scheduleConstraint = ['chk_work_days_blocked', 'chk_time_slots_hour']
          .find(name => String(err.sqlMessage || '').includes(name)) || 'unknown';
      }
      throw err;
    } finally { conn.release(); }
  }
  // Single initialization per date per process; existing blocked dates stay intact.
  async function ensureSchedule() {
    for (;;) {
      const date = clock().date;
      if (initializedDate === date) return;
      if (!running) {
        running = initialize(date).then(() => { initializedDate = date; }).finally(() => { running = null; });
      }
      await running;
    }
  }
  async function getAvailability(date) {
    if (!inWindow(date, clock())) {
      const err = new Error('Оберіть дату в межах найближчих 30 днів.');
      err.status = 400; err.publicCode = 'INVALID_DATE'; throw err;
    }
    await ensureSchedule();
    const [rows] = await pool.execute(`SELECT d.is_blocked, s.id, s.start_time,
      (b.id IS NOT NULL) AS occupied
      FROM work_days d JOIN time_slots s ON s.work_day_id = d.id
      LEFT JOIN bookings b ON b.active_slot_id = s.id
      WHERE d.work_date = ? ORDER BY s.start_time`, [date]);
    const now = clock();
    if (!inWindow(date, now)) {
      const err = new Error('Дата поза доступним періодом.');
      err.status = 400; err.publicCode = 'INVALID_DATE'; throw err;
    }
    if (rows.length !== 8) throw new Error('Incomplete schedule');
    const blocked = Boolean(rows[0].is_blocked);
    return { blocked, slots: rows.map(row => ({
      id: row.id, startTime: row.start_time.slice(0, 5),
      available: !blocked && !row.occupied && isFuture(date, row.start_time, now)
    })) };
  }
  return { ensureSchedule, getAvailability };
}
module.exports = { createScheduleService };
