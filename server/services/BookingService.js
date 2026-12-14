'use strict';
const { randomBytes, createHash } = require('node:crypto');
const { kyivNow, inWindow, isFuture } = require('./calendar');

function fail(status, publicCode, message) {
  return Object.assign(new Error(message), { status, publicCode });
}
const invalid = () => fail(400, 'INVALID_BOOKING', 'Перевірте дані запису.');
const notFound = () => fail(404, 'BOOKING_NOT_FOUND', 'Запис не знайдено.');
const unavailable = () => fail(409, 'SLOT_UNAVAILABLE', 'Обраний час недоступний. Оберіть інший.');
const notEditable = () => fail(409, 'BOOKING_NOT_EDITABLE', 'Цей запис більше не можна редагувати.');
const conflict = () => fail(409, 'BOOKING_CHANGED', 'Дані змінилися. Оновіть сторінку та повторіть спробу.');
function id(value) {
  if (typeof value === 'string' && /^[1-9]\d{0,9}$/.test(value)) value = Number(value);
  if (!Number.isInteger(value) || value < 1 || value > 4294967295) throw invalid();
  return value;
}
function text(value, max, required = true) {
  if (!required && (value === undefined || value === null || value === '')) return null;
  if (typeof value !== 'string') throw invalid();
  const result = value.trim();
  if ([...result].length > max || (required && !result) || /\x00/.test(result)) throw invalid();
  return result || null;
}
function validateBooking(body, editing = false) {
  const keys = ['photoTypeId', 'slotId', 'date', 'clientName', 'phone', 'email', 'socialContact', 'comment'];
  if (!body || typeof body !== 'object' || Array.isArray(body) || Object.keys(body).some(k => !keys.includes(k))) throw invalid();
  const phone = text(body.phone, 25);
  const digits = phone.replace(/\D/g, '');
  if (!/^\+?[\d ()-]+$/.test(phone) || digits.length < 7 || digits.length > 15) throw invalid();
  const email = editing && body.email === undefined ? undefined : text(body.email, 254);
  if (email !== undefined && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw invalid();
  return { photoTypeId: id(body.photoTypeId), slotId: id(body.slotId), date: body.date,
    clientName: text(body.clientName, 100), phone, email,
    socialContact: text(body.socialContact, 100, false), comment: text(body.comment, 500, false) };
}
function hashToken(token) {
  if (typeof token !== 'string' || !/^[a-f0-9]{64}$/.test(token)) throw notFound();
  return createHash('sha256').update(token, 'ascii').digest();
}
function readBearer(header) {
  if (typeof header !== 'string') throw fail(401, 'TOKEN_REQUIRED', 'Потрібне персональне посилання.');
  const match = /^Bearer ([a-f0-9]{64})$/i.exec(header);
  if (!match || match[1] !== match[1].toLowerCase()) throw notFound();
  return match[1];
}
function assertDate(date, now) {
  if (!inWindow(date, now)) throw fail(400, 'INVALID_DATE', 'Оберіть дату в межах найближчих 30 днів.');
}
function mapError(err) {
  if (err.code === 'ER_DUP_ENTRY' && String(err.sqlMessage || '').includes('uq_bookings_active_slot')) return unavailable();
  if (['ER_LOCK_DEADLOCK', 'ER_LOCK_WAIT_TIMEOUT'].includes(err.code)) return conflict();
  return err;
}
const SELECT_BOOKING = `SELECT b.id, b.photo_type_id, b.slot_id, b.client_name, b.phone, b.email,
  b.social_contact, b.comment, b.status, p.name AS photo_type_name,
  DATE_FORMAT(d.work_date, '%Y-%m-%d') AS work_date,
  TIME_FORMAT(s.start_time, '%H:%i:%s') AS start_time
  FROM bookings b JOIN photo_types p ON p.id=b.photo_type_id
  JOIN time_slots s ON s.id=b.slot_id JOIN work_days d ON d.id=s.work_day_id
  WHERE b.edit_token_hash=?`;
function present(row, now) {
  return { id: row.id, photoTypeId: row.photo_type_id, photoTypeName: row.photo_type_name,
    slotId: row.slot_id, date: row.work_date, startTime: row.start_time.slice(0, 5),
    clientName: row.client_name, phone: row.phone, email: row.email,
    socialContact: row.social_contact, comment: row.comment, status: row.status,
    editable: row.status === 'booked' && isFuture(row.work_date, row.start_time, now) };
}
function buildRow(data, type, slot, bookingId, email) {
  return { id: bookingId, photo_type_id: data.photoTypeId, photo_type_name: type.name,
    slot_id: data.slotId, work_date: data.date, start_time: slot.start_time,
    client_name: data.clientName, phone: data.phone, email,
    social_contact: data.socialContact, comment: data.comment, status: 'booked' };
}

class BookingService {
  constructor(pool, schedule, clock = kyivNow) {
    this.pool = pool; this.schedule = schedule; this.clock = clock;
  }
  async transaction(work) {
    const conn = await this.pool.getConnection();
    try {
      await conn.beginTransaction();
      const result = await work(conn);
      await conn.commit();
      return result;
    } catch (err) {
      await conn.rollback().catch(() => {});
      throw mapError(err);
    } finally { conn.release(); }
  }
  async find(hash) {
    const [[row]] = await this.pool.execute(SELECT_BOOKING, [hash]);
    if (!row) throw notFound();
    return row;
  }
  // Lock calendar rows in date order before touching a booking. Admin block/cancel
  // operations must obey the same lock order. Schedule rows are never deleted.
  async lockDays(conn, dates) {
    const days = new Map();
    for (const date of [...new Set(dates)].sort()) {
      const [[day]] = await conn.execute('SELECT id, is_blocked FROM work_days WHERE work_date=? FOR UPDATE', [date]);
      if (!day) throw unavailable();
      days.set(date, day);
    }
    return days;
  }
  async target(conn, data, day) {
    if (day.is_blocked) throw unavailable();
    const [[slot]] = await conn.execute("SELECT id, TIME_FORMAT(start_time, '%H:%i:%s') AS start_time FROM time_slots WHERE id=? AND work_day_id=?", [data.slotId, day.id]);
    if (!slot) throw unavailable();
    const [[type]] = await conn.execute('SELECT id, name FROM photo_types WHERE id=?', [data.photoTypeId]);
    if (!type) throw fail(400, 'INVALID_PHOTO_TYPE', 'Оберіть наявну тематику.');
    const now = this.clock();
    assertDate(data.date, now);
    if (!isFuture(data.date, slot.start_time, now)) throw unavailable();
    return { slot, type, now };
  }
  async create(body) {
    const data = validateBooking(body);
    assertDate(data.date, this.clock());
    await this.schedule.ensureSchedule();
    const editToken = randomBytes(32).toString('hex');
    return this.transaction(async conn => {
      const days = await this.lockDays(conn, [data.date]);
      const { slot, type, now } = await this.target(conn, data, days.get(data.date));
      const [result] = await conn.execute(`INSERT INTO bookings
        (photo_type_id, slot_id, client_name, phone, email, social_contact, comment, status, edit_token_hash)
        VALUES (?, ?, ?, ?, ?, ?, ?, 'booked', ?)`, [data.photoTypeId, data.slotId, data.clientName,
        data.phone, data.email, data.socialContact, data.comment, hashToken(editToken)]);
      const booking = present(buildRow(data, type, slot, result.insertId, data.email), now);
      return { id: booking.id, status: booking.status, editToken, booking };
    });
  }
  async get(token) {
    return present(await this.find(hashToken(token)), this.clock());
  }
  async update(token, body) {
    const hash = hashToken(token);
    const data = validateBooking(body, true);
    assertDate(data.date, this.clock());
    const before = await this.find(hash);
    if (!present(before, this.clock()).editable) throw notEditable();
    if (data.email !== undefined && data.email !== before.email) throw fail(400, 'EMAIL_IMMUTABLE', 'Електронну пошту не можна змінювати.');
    await this.schedule.ensureSchedule();
    return this.transaction(async conn => {
      const days = await this.lockDays(conn, [before.work_date, data.date]);
      const [[current]] = await conn.execute(`SELECT id, slot_id, photo_type_id, client_name, phone, email,
        social_contact, comment, status FROM bookings WHERE edit_token_hash=? FOR UPDATE`, [hash]);
      if (!current) throw notFound();
      if (current.status !== 'booked') throw notEditable();
      if (current.slot_id !== before.slot_id) throw conflict();
      if (!isFuture(before.work_date, before.start_time, this.clock())) throw notEditable();
      if (data.email !== undefined && data.email !== current.email) throw fail(400, 'EMAIL_IMMUTABLE', 'Електронну пошту не можна змінювати.');
      const { slot, type, now } = await this.target(conn, data, days.get(data.date));
      const changed = ['photo_type_id', 'slot_id', 'client_name', 'phone', 'social_contact', 'comment']
        .some((key, i) => current[key] !== [data.photoTypeId, data.slotId, data.clientName, data.phone, data.socialContact, data.comment][i]);
      if (changed) await conn.execute(`UPDATE bookings SET photo_type_id=?, slot_id=?, client_name=?, phone=?,
        social_contact=?, comment=? WHERE id=?`, [data.photoTypeId, data.slotId, data.clientName, data.phone,
        data.socialContact, data.comment, current.id]);
      return { changed, booking: present(buildRow(data, type, slot, current.id, current.email), now) };
    });
  }
}
module.exports = { BookingService, validateBooking, hashToken, readBearer };
