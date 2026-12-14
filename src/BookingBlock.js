import React, { useEffect, useRef, useState } from 'react';
import { getPhotoTypes, getAvailability, createBooking } from './api';
import { initialContact, bookingWindow, availableSlot, bookingPayload, contactError, editLink } from './bookingUtils';
import './booking.css';

export default function BookingBlock() {
  const [windowDates, setWindowDates] = useState(() => bookingWindow());
  const { minDate, maxDate } = windowDates;
  const [types, setTypes] = useState([]);
  const [typeId, setTypeId] = useState('');
  const [date, setDate] = useState('');
  const [availability, setAvailability] = useState(null);
  const [slotId, setSlotId] = useState('');
  const [contact, setContact] = useState(initialContact);
  const [typesError, setTypesError] = useState('');
  const [typesLoading, setTypesLoading] = useState(true);
  const [typesRevision, setTypesRevision] = useState(0);
  const [slotsError, setSlotsError] = useState('');
  const [loading, setLoading] = useState(false);
  const [sending, setSending] = useState(false);
  const [revision, setRevision] = useState(0);
  const [result, setResult] = useState(null);
  const [receipt, setReceipt] = useState(null);
  const [copied, setCopied] = useState(false);
  const [showLink, setShowLink] = useState(false);
  const submitting = useRef(false);

  useEffect(() => {
    const timer = setInterval(() => setWindowDates(bookingWindow()), 30000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    setTypesLoading(true);
    setTypesError('');
    getPhotoTypes(controller.signal)
      .then(data => { if (!controller.signal.aborted) setTypes(data); })
      .catch(error => { if (!controller.signal.aborted) { setTypes([]); setTypeId(''); setTypesError(error.message); } })
      .finally(() => { if (!controller.signal.aborted) setTypesLoading(false); });
    return () => controller.abort();
  }, [typesRevision]);

  useEffect(() => {
    setSlotId('');
    setAvailability(null);
    setSlotsError('');
    if (!date || date < minDate || date > maxDate) { setLoading(false); return; }
    const controller = new AbortController();
    setLoading(true);
    getAvailability(date, controller.signal)
      .then(data => { if (!controller.signal.aborted) setAvailability(data); })
      .catch(error => { if (!controller.signal.aborted) setSlotsError(error.message); })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [date, minDate, maxDate, revision]);

  const activeSlot = availableSlot(availability, date, slotId);
  const updateContact = (event) => { const { name, value } = event.target; setContact(previous => ({ ...previous, [name]: value })); setResult(null); };

  function reset() {
    setReceipt(null); setCopied(false); setShowLink(false); setResult(null);
    setTypeId(''); setDate(''); setSlotId(''); setAvailability(null); setContact(initialContact);
  }
  async function copyLink() {
    try { await navigator.clipboard.writeText(editLink(receipt.editToken)); setCopied(true); }
    catch { setShowLink(true); }
  }
  async function submit(event) {
    event.preventDefault();
    if (submitting.current || receipt || loading || typesError || !typeId || !activeSlot || date < minDate || date > maxDate) return;
    const invalid = contactError(contact);
    if (invalid) { setResult(invalid); return; }
    submitting.current = true;
    setSending(true);
    setResult(null);
    try {
      const data = await createBooking(bookingPayload(typeId, slotId, date, contact));
      setReceipt(data);
      setContact(initialContact);
    } catch (error) {
      setResult(!error.status || error.status >= 500
        ? 'Не вдалося підтвердити результат. Запис міг бути створений. Перевірте доступність часу або зв’яжіться з фотографом перед повторною спробою.'
        : error.message);
      setSlotId(''); setAvailability(null);
      setRevision(value => value + 1);
    } finally { submitting.current = false; setSending(false); }
  }

  return (
    <section className="booking-block" id="booking" aria-labelledby="booking-title">
      <div className="booking-inner">
        <div className="booking-intro">
          <span className="booking-eyebrow">ОНЛАЙН-ЗАПИС</span>
          <h2 id="booking-title">ЗАПИС НА <br />ФОТОСЕСІЮ</h2>
          <p>Оберіть формат зйомки, зручну дату та вільний час. Залиште свої контакти — після збереження запису зручний час буде зарезервовано за вами.</p>
          <div className="booking-steps">
            <div><span>01</span> Оберіть тематику</div>
            <div><span>02</span> Оберіть дату та час</div>
            <div><span>03</span> Залиште контакти</div>
          </div>
          <p className="booking-note">Вартість та умови зйомки узгоджуються індивідуально. Тривалість — одна година. Час за Києвом.</p>
        </div>
        <form className="booking-form" onSubmit={submit}>
          <h3>Забронювати зйомку</h3>
          {receipt ? <div className="booking-receipt" role="status">
            <h4>Запис підтверджено!</h4>
            <p>Номер запису: <strong>№{receipt.id}</strong></p>
            <p>{receipt.booking.photoTypeName} · {receipt.booking.date} · {receipt.booking.startTime}</p>
            {receipt.notification === 'captured' && <p>Лист отримано в локальній тестовій пошті.</p>}
            {receipt.notification === 'sent' && <p>Лист передано поштовому серверу.</p>}
            {receipt.notification === 'failed' && <p className="booking-error">Запис збережено, але лист не вдалося надіслати. Обов’язково збережіть посилання нижче.</p>}
            <p>Ваш час заброньовано. Збережіть персональне посилання та не передавайте його іншим особам.</p>
            <button className="booking-submit" type="button" onClick={copyLink}>{copied ? 'Посилання скопійовано' : 'Скопіювати посилання'}</button>
            {showLink && <label>Персональне посилання<input readOnly value={editLink(receipt.editToken)} onFocus={e => e.target.select()} /></label>}
            <a className="booking-inline" href={editLink(receipt.editToken)}>Редагувати запис</a>
            <button className="booking-inline" type="button" onClick={reset}>Створити новий запис</button>
          </div> : <fieldset disabled={sending}>
            <label>Тематика фотосесії
              <select required value={typeId} onChange={(e) => { setTypeId(e.target.value); setResult(null); }}>
                <option value="">Оберіть тематику</option>
                {types.map((type) => <option key={type.id} value={String(type.id)}>{type.name}</option>)}
              </select>
            </label>
            {typesLoading && <p className="booking-hint">Завантаження тематик...</p>}
            {typesError && <p className="booking-error" role="alert">{typesError} <button type="button" className="booking-retry" onClick={() => setTypesRevision(n => n + 1)}>Повторити</button></p>}
            <label>Дата фотосесії
              <input type="date" required min={minDate} max={maxDate} value={date} onChange={(e) => { setDate(e.target.value); setSlotId(''); setAvailability(null); setResult(null); }} />
            </label>
            <div className="booking-time-label">Доступний час <small>(1 година)</small></div>
            <div aria-live="polite">
              {!date && <p className="booking-hint">Спочатку оберіть дату.</p>}
              {date && (date < minDate || date > maxDate) && <p className="booking-error">Оберіть дату в межах найближчих 30 днів.</p>}
              {loading && <p className="booking-hint">Завантаження...</p>}
              {slotsError && <p className="booking-error">{slotsError} <button type="button" className="booking-retry" onClick={() => setRevision((n) => n + 1)}>Повторити</button></p>}
              {availability && (availability.blocked ? <p className="booking-hint">У цей день запис недоступний.</p> :
                <div className="booking-slots" role="group" aria-label="Доступний час">
                  {availability.slots.map((slot) => <button key={slot.id} type="button" disabled={!slot.available} aria-pressed={slotId === String(slot.id)} className={slotId === String(slot.id) ? 'is-selected' : ''} onClick={() => { setSlotId(String(slot.id)); setResult(null); }}>{slot.startTime.slice(0, 5)}</button>)}
                  {!availability.slots.some((slot) => slot.available) && <p className="booking-hint">Вільного часу немає.</p>}
                </div>)}
            </div>
            <div className="booking-fields">
              <label>Ім’я<input name="clientName" autoComplete="given-name" required maxLength={100} placeholder="Ваше ім’я" value={contact.clientName} onChange={updateContact} /></label>
              <label>Телефон<input name="phone" type="tel" autoComplete="tel" required maxLength={25} placeholder="+380..." value={contact.phone} onChange={updateContact} /></label>
              <label>Електронна пошта<input name="email" type="email" autoComplete="email" required maxLength={254} placeholder="name@email.com" value={contact.email} onChange={updateContact} /></label>
              <label>Telegram / Instagram<input name="socialContact" maxLength={100} placeholder="@username (необов’язково)" value={contact.socialContact} onChange={updateContact} /></label>
            </div>
            <label>Коментар<textarea name="comment" rows="3" maxLength={500} placeholder="Ваші побажання (необов’язково)" value={contact.comment} onChange={updateContact} /></label>
            <button className="booking-submit" disabled={!typeId || !activeSlot || sending || loading || Boolean(typesError)} type="submit">{sending ? 'Збереження...' : 'Забронювати'}</button>
          </fieldset>}
          {result && <p className="booking-error" role="alert">{result}</p>}
        </form>
      </div>
    </section>
  );
}
