'use strict';
const { kyivNow, isDate, inWindow, addDays, isFuture } = require('./calendar');
const fail = (status, publicCode, message) => Object.assign(new Error(message), { status, publicCode });
const invalid = () => fail(400, 'INVALID_FILTER', 'Перевірте параметри запиту.');
const conflict = () => fail(409, 'BOOKING_CHANGED', 'Дані змінилися. Повторіть спробу.');
const missing = () => fail(404, 'BOOKING_NOT_FOUND', 'Запис не знайдено.');
const FROM = `FROM bookings b JOIN photo_types p ON p.id=b.photo_type_id
  JOIN time_slots s ON s.id=b.slot_id JOIN work_days d ON d.id=s.work_day_id`;
const SELECT = `SELECT b.id, b.client_name AS clientName, b.phone, b.email,
  b.social_contact AS socialContact, b.comment, b.status, p.name AS photoTypeName,
  DATE_FORMAT(d.work_date, '%Y-%m-%d') AS date,
  TIME_FORMAT(s.start_time, '%H:%i') AS startTime ${FROM}`;
function bookingId(value) {
  if (typeof value === 'string' && /^[1-9]\d{0,9}$/.test(value)) value = Number(value);
  if (!Number.isInteger(value) || value < 1 || value > 4294967295) throw invalid();
  return value;
}
function listQuery(query = {}) {
  const { search = '', status = 'all', date = '', sort = 'asc' } = query;
  if (Object.keys(query).some(k => !['search', 'status', 'date', 'sort'].includes(k)) ||
      typeof search !== 'string' || search.length > 100 || !['all','booked','cancelled'].includes(status) ||
      (date !== '' && !isDate(date)) || !['asc','desc'].includes(sort)) throw invalid();
  const where = [], params = [];
  if (status !== 'all') { where.push('b.status=?'); params.push(status); }
  if (date) { where.push('d.work_date=?'); params.push(date); }
  if (search.trim()) {
    where.push('(LOCATE(?, b.client_name)>0 OR LOCATE(?, b.phone)>0 OR LOCATE(?, b.email)>0 OR LOCATE(?, p.name)>0)');
    params.push(...Array(4).fill(search.trim()));
  }
  const direction = sort === 'asc' ? 'ASC' : 'DESC';
  return { sql: `${SELECT}${where.length ? ' WHERE ' + where.join(' AND ') : ''} ORDER BY d.work_date ${direction}, s.start_time ${direction}, b.id ${direction}`, params };
}
class AdminService {
  constructor(pool, schedule, clock = kyivNow) { this.pool = pool; this.schedule = schedule; this.clock = clock; }
  async transaction(work) {
    const conn = await this.pool.getConnection();
    try { await conn.beginTransaction(); const result = await work(conn); await conn.commit(); return result; }
    catch (err) { await conn.rollback().catch(() => {}); throw ['ER_LOCK_DEADLOCK','ER_LOCK_WAIT_TIMEOUT'].includes(err.code) ? conflict() : err; }
    finally { conn.release(); }
  }
  async list(query) { const { sql, params } = listQuery(query); const [rows] = await this.pool.execute(sql, params); return { bookings: rows }; }
  async stats() {
    const [[row]] = await this.pool.execute(`SELECT COUNT(*) AS total,
      COALESCE(SUM(status='booked'),0) AS booked, COALESCE(SUM(status='cancelled'),0) AS cancelled FROM bookings`);
    const [types] = await this.pool.execute(`SELECT p.id, p.name, COUNT(b.id) AS total
      FROM photo_types p LEFT JOIN bookings b ON b.photo_type_id=p.id GROUP BY p.id,p.name ORDER BY p.id`);
    return { total: Number(row.total), booked: Number(row.booked), cancelled: Number(row.cancelled),
      byType: types.map(t => ({ id: t.id, name: t.name, total: Number(t.total) })) };
  }
  async blockedDays() {
    await this.schedule.ensureSchedule();
    const start = this.clock().date, end = addDays(start, 29);
    const [rows] = await this.pool.execute(`SELECT DATE_FORMAT(work_date,'%Y-%m-%d') AS date FROM work_days
      WHERE is_blocked=1 AND work_date BETWEEN ? AND ? ORDER BY work_date`, [start,end]);
    return { start, end, dates: rows.map(r => r.date) };
  }
  async setBlocked(date, blocked) {
    if (!inWindow(date, this.clock())) throw fail(400, 'INVALID_DATE', 'Оберіть дату в межах найближчих 30 днів.');
    await this.schedule.ensureSchedule();
    return this.transaction(async conn => {
      const [[day]] = await conn.execute('SELECT id, is_blocked FROM work_days WHERE work_date=? FOR UPDATE', [date]);
      const now = this.clock();
      if (!day || !inWindow(date, now)) throw fail(400, 'INVALID_DATE', 'Дата поза доступним періодом.');
      if (Boolean(day.is_blocked) === blocked) return { date, blocked, changed: false };
      if (blocked) {
        // Same calendar-first locking protocol as BookingService. Current locking read.
        const [rows] = await conn.execute(`SELECT b.id, TIME_FORMAT(s.start_time,'%H:%i:%s') AS start_time
          FROM time_slots s JOIN bookings b ON b.active_slot_id=s.id WHERE s.work_day_id=? FOR UPDATE`, [day.id]);
        if (rows.some(r => isFuture(date, r.start_time, now))) throw fail(409, 'DAY_HAS_BOOKINGS', 'На цю дату є активні майбутні записи. Спочатку скасуйте їх.');
      }
      await conn.execute(`UPDATE work_days SET is_blocked=${blocked ? 1 : 0} WHERE id=?`, [day.id]);
      return { date, blocked, changed: true };
    });
  }
  async cancel(rawId) {
    const id = bookingId(rawId);
    const [[before]] = await this.pool.execute(`SELECT b.slot_id, DATE_FORMAT(d.work_date,'%Y-%m-%d') AS date ${FROM} WHERE b.id=?`, [id]);
    if (!before) throw missing();
    return this.transaction(async conn => {
      const [[day]] = await conn.execute('SELECT id FROM work_days WHERE work_date=? FOR UPDATE', [before.date]);
      if (!day) throw conflict();
      const [[current]] = await conn.execute('SELECT id, slot_id, status FROM bookings WHERE id=? FOR UPDATE', [id]);
      if (!current) throw missing();
      if (current.slot_id !== before.slot_id) throw conflict();
      const changed = current.status !== 'cancelled';
      if (changed) await conn.execute("UPDATE bookings SET status='cancelled' WHERE id=?", [id]);
      const [[booking]] = await conn.execute(`${SELECT} WHERE b.id=?`, [id]);
      return { changed, booking };
    });
  }
}
module.exports = { AdminService, listQuery, bookingId };
