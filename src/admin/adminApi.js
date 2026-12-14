import { request, ApiError } from '../api.js';
const STORAGE_KEY = 'katya.admin.session';
function validToken(token) { return typeof token === 'string' && token.length <= 2048 && /^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(token); }
function validAdmin(admin) { return admin && Number.isInteger(admin.id) && typeof admin.username === 'string'; }
function invalidResponse() { return new ApiError('Некоректна відповідь сервера.', 0, 'INVALID_RESPONSE'); }
export async function loginAdmin(username, password) {
  const data = await request('/api/admin/login', { method: 'POST', body: { username, password } });
  if (!validToken(data.token) || !validAdmin(data.admin)) throw invalidResponse();
  return data;
}
export async function getAdmin(token, signal) {
  const data = await request('/api/admin/me', { token, signal });
  if (!validAdmin(data.admin)) throw invalidResponse();
  return data.admin;
}
export function readAdminSession(storage = window.sessionStorage) {
  try { const token = storage.getItem(STORAGE_KEY); return validToken(token) ? token : null; } catch { return null; }
}
export function saveAdminSession(token, storage = window.sessionStorage) {
  try { if (validToken(token)) storage.setItem(STORAGE_KEY, token); else storage.removeItem(STORAGE_KEY); } catch { /* private browsing may disable storage */ }
}

export function listBookings(token, filters, signal) {
  return request(`/api/admin/bookings?${new URLSearchParams(filters)}`, { token, signal });
}
export function getStats(token, signal) { return request('/api/admin/stats', { token, signal }); }
export function getBlockedDays(token, signal) { return request('/api/admin/blocked-days', { token, signal }); }
export function cancelBooking(token, id) { return request(`/api/admin/bookings/${encodeURIComponent(id)}`, { token, method: 'DELETE' }); }
export function setDayBlocked(token, date, blocked) {
  return blocked ? request('/api/admin/blocked-days', { token, method: 'POST', body: { date } }) :
    request(`/api/admin/blocked-days/${encodeURIComponent(date)}`, { token, method: 'DELETE' });
}
