import React, { useRef, useState } from 'react';
import { loginAdmin } from './adminApi';
export default function AdminLogin({ onLogin }) {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  const busy = useRef(false);
  async function submit(event) {
    event.preventDefault();
    if (busy.current) return;
    busy.current = true; setPending(true); setError('');
    try { const result = await loginAdmin(username.trim(), password); setPassword(''); onLogin(result); }
    catch (err) { setError(err.message); setPassword(''); }
    finally { busy.current = false; setPending(false); }
  }
  return <form className="booking-form admin-login" onSubmit={submit}>
    <h3>Вхід адміністратора</h3>
    <p className="booking-hint">Доступ лише для фотографа та адміністратора системи.</p>
    {error && <p className="booking-error" role="alert">{error}</p>}
    <fieldset disabled={pending}>
      <label>Логін<input autoComplete="username" required maxLength={50} value={username} onChange={e => setUsername(e.target.value)} /></label>
      <label>Пароль<input type="password" autoComplete="current-password" required maxLength={72} value={password} onChange={e => setPassword(e.target.value)} /></label>
      <button className="booking-submit" type="submit" disabled={pending}>{pending ? 'Вхід…' : 'Увійти'}</button>
    </fieldset>
  </form>;
}
