import React, { useEffect, useRef, useState } from 'react';
import { listBookings, getStats, getBlockedDays, cancelBooking, setDayBlocked } from './adminApi';
const EMPTY = { search: '', status: 'all', date: '', sort: 'asc' };
const statusLabel = status => status === 'cancelled' ? 'Скасовано' : 'Заброньовано';
export default function AdminPage({ token, admin, onLogout }) {
  const [draft, setDraft] = useState(EMPTY);
  const [filters, setFilters] = useState(EMPTY);
  const [data, setData] = useState(null);
  const [day, setDay] = useState('');
  const [revision, setRevision] = useState(0);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const running = useRef(false);
  const logout = useRef(onLogout);
  logout.current = onLogout;
  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    Promise.all([listBookings(token, filters, controller.signal), getStats(token, controller.signal), getBlockedDays(token, controller.signal)])
      .then(([list, stats, days]) => {
        if (!controller.signal.aborted) {
          setData({ rows: list.bookings, stats, days });
          setDay(previous => previous >= days.start && previous <= days.end ? previous : days.start);
        }
      }).catch(err => {
        if (!controller.signal.aborted) {
          if (err.status === 401) logout.current();
          else { setError(err.message); setData(null); }
        }
      }).finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [token, filters, revision]);
  function refresh() { setRevision(n => n + 1); }
  function apply(event) { event.preventDefault(); setError(''); setNotice(''); setFilters({ ...draft }); }
  function reset() { setDraft(EMPTY); setFilters({ ...EMPTY }); setError(''); setNotice(''); }
  async function mutate(action, message) {
    if (running.current || loading) return;
    running.current = true; setBusy(true); setError(''); setNotice('');
    try { const result = await action(); setNotice(message + (result?.notification === 'captured' ? ' Лист отримано в тестовій пошті.' : result?.notification === 'sent' ? ' Лист передано поштовому серверу.' : result?.notification === 'failed' ? ' Запис скасовано, але лист не вдалося надіслати.' : '')); }
    catch (err) { if (err.status === 401) logout.current(); else setError(err.message); }
    finally { running.current = false; setBusy(false); refresh(); }
  }
  function cancel(row) {
    if (window.confirm(`Скасувати запис №${row.id} (${row.date}, ${row.startTime})? Час буде звільнено.`))
      mutate(() => cancelBooking(token, row.id), `Запис №${row.id} скасовано.`);
  }
  const disabled = busy || loading;
  const blocked = data?.days.dates.includes(day);
  return <section className="admin-panel">
    <div className="admin-panel-heading"><div><span className="booking-eyebrow">KATYA PHOTOGRAPHY</span><h1>Панель адміністратора</h1><p className="booking-hint">Ви увійшли як <strong>{admin.username}</strong>.</p></div><button className="booking-submit" type="button" onClick={onLogout}>Вийти</button></div>
    {error && <p className="booking-error" role="alert">{error}</p>}
    {notice && <p className="booking-result" role="status">{notice}</p>}
    {loading && <p className="booking-hint" role="status">Оновлення даних…</p>}
    {data && <>
      <div className="admin-stats" aria-label="Статистика за весь період">
        {[['Усього записів', data.stats.total], ['Заброньовано', data.stats.booked], ['Скасовано', data.stats.cancelled]].map(([label, value]) => <div key={label} className="admin-stat"><span>{label}</span><strong>{value}</strong></div>)}
      </div>
      <div className="admin-card"><h2>Керування датами</h2><p className="booking-hint">Закрита дата недоступна для нових записів. Дати з майбутніми активними записами спочатку потрібно звільнити.</p>
        <div className="admin-date-controls"><label>Дата<input type="date" min={data.days.start} max={data.days.end} value={day} onChange={e => setDay(e.target.value)} /></label>
          <button className="admin-action" disabled={disabled || !day || blocked} onClick={() => mutate(() => setDayBlocked(token, day, true), `Дату ${day} закрито.`)}>Закрити дату</button>
          <button className="admin-action admin-secondary" disabled={disabled || !day || !blocked} onClick={() => mutate(() => setDayBlocked(token, day, false), `Дату ${day} відкрито.`)}>Відкрити дату</button></div>
        <p className="admin-closed"><strong>Закриті дати:</strong> {data.days.dates.length ? data.days.dates.join(' · ') : 'немає'}</p>
      </div>
    </>}
    <div className="admin-card"><div className="admin-section-heading"><h2>Записи на фотосесії</h2><button className="admin-action admin-secondary" disabled={disabled} onClick={() => { setError(''); setNotice(''); refresh(); }}>Оновити</button></div>
      <form className="admin-filters" onSubmit={apply}>
        <label>Пошук<input type="search" maxLength={100} placeholder="Ім’я, телефон, email, тематика" value={draft.search} onChange={e => setDraft({ ...draft, search: e.target.value })}/></label>
        <label>Статус<select value={draft.status} onChange={e => setDraft({ ...draft, status: e.target.value })}><option value="all">Усі</option><option value="booked">Заброньовано</option><option value="cancelled">Скасовано</option></select></label>
        <label>Дата<input type="date" value={draft.date} onChange={e => setDraft({ ...draft, date: e.target.value })}/></label>
        <label>Сортування<select value={draft.sort} onChange={e => setDraft({ ...draft, sort: e.target.value })}><option value="asc">Дата ↑</option><option value="desc">Дата ↓</option></select></label>
        <div className="admin-filter-actions"><button className="admin-action" type="submit" disabled={disabled}>Застосувати</button><button className="booking-inline" type="button" disabled={disabled} onClick={reset}>Скинути</button></div>
      </form>
      {data && <><p className="admin-count">Знайдено записів: {data.rows.length}</p>
        <div className="admin-table-wrap" tabIndex={0} aria-label="Таблиця записів"><table className="admin-table"><thead><tr><th>№</th><th>Дата і час</th><th>Клієнт</th><th>Тематика</th><th>Контакти</th><th>Коментар</th><th>Статус</th><th>Дія</th></tr></thead><tbody>
          {data.rows.map(row => <tr key={row.id}><td>{row.id}</td><td className="admin-nowrap">{row.date}<br/>{row.startTime}</td><td>{row.clientName}</td><td>{row.photoTypeName}</td><td className="admin-contacts">{row.phone}<br/>{row.email}{row.socialContact && <><br/>{row.socialContact}</>}</td><td className="admin-comment">{row.comment || '—'}</td><td><span className={`admin-status ${row.status}`}>{statusLabel(row.status)}</span></td><td>{row.status === 'booked' ? <button className="admin-cancel" disabled={disabled} onClick={() => cancel(row)}>Скасувати</button> : '—'}</td></tr>)}
          {!data.rows.length && <tr><td colSpan={8}>Записів не знайдено.</td></tr>}
        </tbody></table></div></>}
    </div>
    {data && <div className="admin-card"><h2>Статистика за тематиками</h2><p className="booking-hint">Усі записи, включно зі скасованими, за весь період.</p><div className="admin-types">{data.stats.byType.map(type => <div key={type.id}><span>{type.name}</span><strong>{type.total}</strong></div>)}</div></div>}
    <p className="booking-hint">Редагування даних клієнта доступне лише за його персональним посиланням.</p>
  </section>;
}
