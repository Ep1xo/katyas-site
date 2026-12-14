import React, { useEffect, useRef, useState } from 'react';
import { getPhotoTypes, getAvailability } from './api';
import { bookingWindow, contactError } from './bookingUtils';
import { getManagedBooking, saveManagedBooking, draftFromBooking, editSlotAllowed, editPayload } from './bookingEditUtils';
import './booking.css';
import './bookingEdit.css';

function BookingSummary({ booking }) {
  return <div className="booking-edit-summary">
    <span>Запис №{booking.id}</span>
    <strong>{booking.photoTypeName}</strong>
    <p>{booking.date} · {booking.startTime} (за Києвом)</p>
    <span className="booking-edit-status">{booking.status === 'cancelled' ? 'Скасовано' : booking.editable ? 'Заброньовано' : 'Час запису минув'}</span>
  </div>;
}

function EditForm({ token, initial, reload }) {
  const [saved, setSaved] = useState(initial);
  const [draft, setDraft] = useState(() => draftFromBooking(initial));
  const { date, typeId, slotId, contact } = draft;
  const [windowDates, setWindowDates] = useState(() => bookingWindow());
  const { minDate, maxDate } = windowDates;
  const [types, setTypes] = useState([]);
  const [typesError, setTypesError] = useState('');
  const [typesRevision, setTypesRevision] = useState(0);
  const [availability, setAvailability] = useState(null);
  const [slotsError, setSlotsError] = useState('');
  const [revision, setRevision] = useState(0);
  const [loading, setLoading] = useState(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [reloadRequired, setReloadRequired] = useState(false);
  const busy = useRef(false);

  useEffect(() => {
    const timer = setInterval(() => setWindowDates(bookingWindow()), 30000);
    return () => clearInterval(timer);
  }, []);
  useEffect(() => {
    const controller = new AbortController();
    setTypesError('');
    getPhotoTypes(controller.signal).then(data => { if (!controller.signal.aborted) setTypes(data); })
      .catch(err => { if (!controller.signal.aborted) setTypesError(err.message); });
    return () => controller.abort();
  }, [typesRevision]);
  useEffect(() => {
    setAvailability(null); setSlotsError('');
    if (!saved.editable || !date || date < minDate || date > maxDate) { setLoading(false); return; }
    const controller = new AbortController();
    setLoading(true);
    getAvailability(date, controller.signal).then(data => {
      if (controller.signal.aborted) return;
      setAvailability(data);
      setDraft(old => {
        if (old.date !== date) return old;
        const selected = data.slots.find(s => String(s.id) === old.slotId);
        return editSlotAllowed(data, date, selected, saved) ? old : { ...old, slotId: '' };
      });
    }).catch(err => { if (!controller.signal.aborted) setSlotsError(err.message); })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [date, minDate, maxDate, revision, saved]);

  function field(key, value) {
    setDraft(old => ({ ...old, [key]: value })); setError(''); setNotice('');
  }
  function changeDate(value) {
    setAvailability(null); setSlotsError('');
    setDraft(old => ({ ...old, date: value, slotId: value === saved.date ? String(saved.slotId) : '' }));
    setError(''); setNotice('');
  }
  function updateContact(event) {
    const { name, value } = event.target;
    setDraft(old => ({ ...old, contact: { ...old.contact, [name]: value } })); setError(''); setNotice('');
  }
  const selected = availability?.slots.find(s => String(s.id) === slotId);
  const canSave = saved.editable && !reloadRequired && !sending && !loading && !typesError &&
    types.some(t => String(t.id) === typeId) && date >= minDate && date <= maxDate &&
    editSlotAllowed(availability, date, selected, saved);
  async function submit(event) {
    event.preventDefault();
    if (busy.current || !canSave) return;
    const invalid = contactError(contact);
    if (invalid) { setError(invalid); return; }
    busy.current = true; setSending(true); setError(''); setNotice('');
    try {
      const result = await saveManagedBooking(token, editPayload(draft), saved);
      setSaved(result.booking); setDraft(draftFromBooking(result.booking));
      setNotice(result.changed ? 'Зміни успішно збережено.' + (result.notification === 'captured' ? ' Лист отримано в тестовій пошті.' : result.notification === 'sent' ? ' Лист передано поштовому серверу.' : result.notification === 'failed' ? ' Лист не вдалося надіслати.' : '') : 'Дані не змінено.');
      setAvailability(null);
    } catch (err) {
      if (!err.status || err.status >= 500 || ['BOOKING_CHANGED', 'BOOKING_NOT_EDITABLE', 'BOOKING_NOT_FOUND', 'INVALID_DATE'].includes(err.code)) {
        setReloadRequired(true);
        setError(!err.status || err.status >= 500 ? 'Не вдалося підтвердити результат. Оновіть дані запису перед повторною спробою.' : err.message);
      } else {
        setError(err.message);
        if (err.status === 409) { setAvailability(null); setRevision(n => n + 1); }
      }
    } finally { busy.current = false; setSending(false); }
  }

  return <div className="booking-inner booking-edit-grid">
    <div className="booking-intro">
      <BookingSummary booking={saved} />
      <p className="booking-note">Змінюйте запис до початку фотосесії. Після збереження нового часу попередній час звільниться. Для скасування зв’яжіться з фотографом.</p>
    </div>
    <form className="booking-form" onSubmit={submit}>
      <h3>Редагувати запис</h3>
      <fieldset disabled={sending || reloadRequired || !saved.editable}>
        <label>Тематика фотосесії
          <select required value={typeId} onChange={e => field('typeId', e.target.value)}>
            {types.length === 0 && <option value={typeId}>{saved.photoTypeName}</option>}
            {types.map(t => <option key={t.id} value={String(t.id)}>{t.name}</option>)}
          </select>
        </label>
        {!types.length && !typesError && <p className="booking-hint">Завантаження тематик...</p>}
        {typesError && <p className="booking-error" role="alert">{typesError} <button className="booking-retry" type="button" onClick={() => setTypesRevision(n => n + 1)}>Повторити</button></p>}
        <label>Дата фотосесії
          <input type="date" required min={minDate} max={maxDate} value={date} onChange={e => changeDate(e.target.value)} />
        </label>
        <div className="booking-time-label">Доступний час <small>(1 година)</small></div>
        <div aria-live="polite">
          {loading && <p className="booking-hint">Завантаження розкладу...</p>}
          {(!date || date < minDate || date > maxDate) && <p className="booking-hint">Оберіть дату в межах найближчих 30 днів.</p>}
          {slotsError && <p className="booking-error">{slotsError} <button className="booking-retry" type="button" onClick={() => setRevision(n => n + 1)}>Повторити</button></p>}
          {availability && (availability.blocked ? <p className="booking-hint">У цей день запис недоступний.</p> :
            <div className="booking-slots" role="group" aria-label="Доступний час">
              {availability.slots.map(slot => <button key={slot.id} type="button" disabled={!editSlotAllowed(availability, date, slot, saved)} aria-pressed={String(slot.id) === slotId} className={String(slot.id) === slotId ? 'is-selected' : ''} onClick={() => field('slotId', String(slot.id))}>{slot.startTime}</button>)}
              {!availability.slots.some(slot => editSlotAllowed(availability, date, slot, saved)) && <p className="booking-hint">Вільного часу немає.</p>}
            </div>)}
        </div>
        <div className="booking-fields">
          <label>Ім’я<input name="clientName" required maxLength={100} value={contact.clientName} onChange={updateContact} /></label>
          <label>Телефон<input name="phone" type="tel" required maxLength={25} value={contact.phone} onChange={updateContact} /></label>
          <label>Електронна пошта<input type="email" readOnly value={contact.email} /><small className="booking-hint">Пошту не можна змінити.</small></label>
          <label>Telegram / Instagram<input name="socialContact" maxLength={100} value={contact.socialContact} onChange={updateContact} /></label>
        </div>
        <label>Коментар<textarea name="comment" rows="3" maxLength={500} value={contact.comment} onChange={updateContact} /></label>
        <button className="booking-submit" type="submit" disabled={!canSave}>{sending ? 'Збереження...' : 'Зберегти зміни'}</button>
      </fieldset>
      {notice && <p className="booking-result" role="status">{notice}</p>}
      {error && <p className="booking-error booking-edit-message" role="alert">{error}</p>}
      {reloadRequired && <button type="button" className="booking-retry" onClick={reload}>Оновити дані запису</button>}
      {!saved.editable && <p className="booking-hint">Запис більше не можна редагувати.</p>}
    </form>
  </div>;
}

export default function BookingEdit({ token }) {
  const [booking, setBooking] = useState(null);
  const [error, setError] = useState('');
  const [revision, setRevision] = useState(0);
  useEffect(() => {
    if (!token) return;
    const controller = new AbortController();
    setBooking(null); setError('');
    getManagedBooking(token, controller.signal).then(data => { if (!controller.signal.aborted) setBooking(data); })
      .catch(err => { if (!controller.signal.aborted) setError(err.message); });
    return () => controller.abort();
  }, [token, revision]);
  const reload = () => { setBooking(null); setError(''); setRevision(n => n + 1); };
  return <main className="booking-block booking-edit-page" aria-labelledby="booking-edit-title">
    <div className="booking-edit-top">
      <a href="#/" className="booking-inline">← На головну</a>
      <span className="booking-eyebrow">KATYA PHOTOGRAPHY · ОНЛАЙН-ЗАПИС</span>
      <h1 id="booking-edit-title">ВАШ ЗАПИС</h1>
      <p className="booking-hint">Персональне посилання надає доступ до вашого запису. Не передавайте його іншим особам.</p>
    </div>
    {!token ? <div className="booking-form booking-edit-panel"><p className="booking-error" role="alert">Некоректне персональне посилання.</p></div> :
      error ? <div className="booking-form booking-edit-panel"><p className="booking-error" role="alert">{error}</p><button type="button" className="booking-retry" onClick={reload}>Повторити</button></div> :
      !booking ? <div className="booking-form booking-edit-panel"><p role="status">Завантаження запису...</p></div> :
      booking.editable ? <EditForm token={token} initial={booking} reload={reload} /> :
      <div className="booking-form booking-edit-panel"><BookingSummary booking={booking} /><p className="booking-hint">Редагування цього запису недоступне. За потреби зв’яжіться з фотографом.</p></div>}
  </main>;
}
