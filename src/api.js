// Shared REST client for the booking form and later admin/edit pages.
const local = typeof window === 'undefined' || ['localhost', '127.0.0.1'].includes(window.location.hostname);
const API = (process.env.REACT_APP_API_URL || (local ? 'http://127.0.0.1:3001' : '')).trim().replace(/\/+$/, '');

export class ApiError extends Error {
  constructor(message, status = 0, code = 'NETWORK_ERROR') {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
  }
}

export async function request(path, options = {}) {
  if (!API) throw new ApiError('Сервіс онлайн-запису не налаштовано.', 0, 'API_NOT_CONFIGURED');
  const { body, token, headers, ...rest } = options;
  const requestHeaders = { Accept: 'application/json', ...headers };
  if (body !== undefined) requestHeaders['Content-Type'] = 'application/json';
  if (token) requestHeaders.Authorization = `Bearer ${token}`;
  let response;
  try {
    response = await fetch(`${API}${path}`, { ...rest, headers: requestHeaders,
      ...(body === undefined ? {} : { body: JSON.stringify(body) }), cache: 'no-store' });
  } catch (err) {
    if (err.name === 'AbortError') throw err;
    throw new ApiError('Сервер недоступний. Перевірте з’єднання та спробуйте пізніше.');
  }
  const data = await response.json().catch(() => null);
  if (!response.ok) throw new ApiError(data?.message || 'Не вдалося виконати запит.', response.status, data?.code || 'HTTP_ERROR');
  if (data === null) throw new ApiError('Сервер повернув некоректну відповідь.', 0, 'INVALID_RESPONSE');
  return data;
}

export async function getPhotoTypes(signal) {
  const data = await request('/api/photo-types', { signal });
  if (!Array.isArray(data) || !data.length || data.some(t => !Number.isInteger(t.id) || typeof t.name !== 'string')) {
    throw new ApiError('Не вдалося отримати тематики.', 0, 'INVALID_RESPONSE');
  }
  return data;
}

export async function getAvailability(date, signal) {
  const data = await request(`/api/availability?date=${encodeURIComponent(date)}`, { signal });
  if (typeof data.blocked !== 'boolean' || !Array.isArray(data.slots) || data.slots.length !== 8 || data.slots.some(s =>
    !Number.isInteger(s.id) || !/^\d{2}:\d{2}$/.test(s.startTime) || typeof s.available !== 'boolean')) {
    throw new ApiError('Не вдалося отримати розклад.', 0, 'INVALID_RESPONSE');
  }
  return { ...data, date };
}

export async function createBooking(body) {
  const data = await request('/api/bookings', { method: 'POST', body });
  if (!Number.isInteger(data.id) || data.status !== 'booked' || !/^[a-f0-9]{64}$/.test(data.editToken || '') ||
      data.booking?.id !== data.id || data.booking?.status !== 'booked' || data.booking?.date !== body.date ||
      data.booking?.slotId !== Number(body.slotId)) {
    throw new ApiError('Не вдалося перевірити підтвердження запису.', 0, 'INVALID_RESPONSE');
  }
  return data;
}
