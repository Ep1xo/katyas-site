'use strict';
const ZONE = 'Europe/Kyiv';
const HOURS = Array.from({ length: 8 }, (_, i) => `${i + 10}:00:00`);
const formatter = new Intl.DateTimeFormat('en-GB', {
  timeZone: ZONE, year: 'numeric', month: '2-digit', day: '2-digit',
  hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23'
});
function kyivNow(now = new Date()) {
  const p = Object.fromEntries(formatter.formatToParts(now).map(({ type, value }) => [type, value]));
  return { date: `${p.year}-${p.month}-${p.day}`, time: `${p.hour}:${p.minute}:${p.second}` };
}
function isDate(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const d = new Date(`${value}T00:00:00Z`);
  return Number.isFinite(d.getTime()) && d.toISOString().slice(0, 10) === value;
}
function addDays(date, days) {
  if (!isDate(date)) throw new TypeError('Invalid date');
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}
function inWindow(date, now = kyivNow()) {
  return isDate(date) && date >= now.date && date <= addDays(now.date, 29);
}
function isFuture(date, time, now = kyivNow()) {
  return date > now.date || (date === now.date && time > now.time);
}
module.exports = { ZONE, HOURS, kyivNow, isDate, addDays, inWindow, isFuture };
