const kyivDate = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Europe/Kyiv', year: 'numeric', month: '2-digit', day: '2-digit'
});
export const initialContact = { clientName: '', phone: '', email: '', socialContact: '', comment: '' };
export function bookingWindow(now = new Date()) {
  const p = Object.fromEntries(kyivDate.formatToParts(now).map(({ type, value }) => [type, value]));
  const minDate = `${p.year}-${p.month}-${p.day}`;
  const max = new Date(`${minDate}T00:00:00Z`);
  max.setUTCDate(max.getUTCDate() + 29);
  return { minDate, maxDate: max.toISOString().slice(0, 10) };
}
export function availableSlot(availability, date, slotId) {
  if (!availability || availability.date !== date || availability.blocked) return undefined;
  return availability.slots.find(s => String(s.id) === String(slotId) && s.available);
}
export function bookingPayload(typeId, slotId, date, contact) {
  return { photoTypeId: Number(typeId), slotId: Number(slotId), date,
    ...Object.fromEntries(Object.entries(initialContact).map(([key]) => [key, String(contact[key] ?? '').trim()])) };
}
export function contactError(contact) {
  if (!contact.clientName.trim()) return 'Вкажіть ваше ім’я.';
  const phone = contact.phone.trim();
  const digits = phone.replace(/\D/g, '');
  if (!/^\+?[\d ()-]+$/.test(phone) || digits.length < 7 || digits.length > 15) return 'Вкажіть коректний номер телефону.';
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(contact.email.trim())) return 'Вкажіть коректну електронну пошту.';
  return '';
}
export function editLink(token, location = window.location) {
  if (!/^[a-f0-9]{64}$/.test(token)) throw new Error('Invalid edit token');
  return `${location.origin}${location.pathname}#/booking/edit/${token}`;
}
