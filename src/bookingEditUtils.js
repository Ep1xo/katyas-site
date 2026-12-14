import { request, ApiError } from './api.js';
import { initialContact, bookingPayload } from './bookingUtils.js';

export function parseEditHash(hash) {
  if (!hash.startsWith('#/booking/edit')) return { isEdit: false, token: null };
  const match = /^#\/booking\/edit\/([a-f0-9]{64})$/.exec(hash);
  return { isEdit: true, token: match ? match[1] : null };
}
function invalidResponse() {
  return new ApiError('Сервер повернув некоректні дані запису.', 0, 'INVALID_RESPONSE');
}
function validateManagedBooking(data) {
  if (!data || !Number.isInteger(data.id) || !Number.isInteger(data.slotId) ||
      !Number.isInteger(data.photoTypeId) || !['booked', 'cancelled'].includes(data.status) ||
      typeof data.editable !== 'boolean' || (data.status === 'cancelled' && data.editable) ||
      !/^\d{4}-\d{2}-\d{2}$/.test(data.date || '') || !/^\d{2}:\d{2}$/.test(data.startTime || '') ||
      ['photoTypeName', 'clientName', 'phone', 'email'].some(k => typeof data[k] !== 'string') ||
      ['socialContact', 'comment'].some(k => data[k] !== null && typeof data[k] !== 'string')) throw invalidResponse();
  return data;
}
function assertToken(token) {
  if (!/^[a-f0-9]{64}$/.test(token || '')) throw new ApiError('Некоректне персональне посилання.', 404, 'BOOKING_NOT_FOUND');
}
export async function getManagedBooking(token, signal) {
  assertToken(token);
  return validateManagedBooking(await request('/api/bookings/manage', { token, signal }));
}
export function draftFromBooking(booking) {
  return { typeId: String(booking.photoTypeId), slotId: String(booking.slotId), date: booking.date,
    contact: Object.fromEntries(Object.keys(initialContact).map(k => [k, booking[k] ?? ''])) };
}
// The public API correctly marks the current booking as occupied. Only the
// authenticated owner may keep its existing slot; all others follow availability.
export function editSlotAllowed(availability, date, slot, saved) {
  return Boolean(availability && availability.date === date && !availability.blocked && slot &&
    availability.slots.some(s => s.id === slot.id) &&
    (slot.available || (saved.editable && saved.status === 'booked' && saved.date === date && saved.slotId === slot.id)));
}
export function editPayload(draft) {
  const body = bookingPayload(draft.typeId, draft.slotId, draft.date, draft.contact);
  delete body.email;
  return body;
}
export async function saveManagedBooking(token, body, previous) {
  assertToken(token);
  const data = await request('/api/bookings/manage', { method: 'PATCH', token, body });
  const booking = validateManagedBooking(data?.booking);
  if (typeof data.changed !== 'boolean' || booking.id !== previous.id || booking.status !== 'booked' ||
      booking.email !== previous.email || booking.slotId !== body.slotId || booking.date !== body.date ||
      booking.photoTypeId !== body.photoTypeId || booking.clientName !== body.clientName || booking.phone !== body.phone ||
      (booking.socialContact ?? '') !== (body.socialContact ?? '') || (booking.comment ?? '') !== (body.comment ?? '')) throw invalidResponse();
  return data;
}
