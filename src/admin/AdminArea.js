import React, { useEffect, useState } from 'react';
import AdminLogin from './AdminLogin';
import AdminPage from './AdminPage';
import { getAdmin, readAdminSession, saveAdminSession } from './adminApi';
import '../booking.css';
import './admin.css';
export default function AdminArea() {
  const [token, setToken] = useState(readAdminSession);
  const [admin, setAdmin] = useState(null);
  const [error, setError] = useState('');
  const [revision, setRevision] = useState(0);
  function logout() {
    saveAdminSession(null); setToken(null); setAdmin(null); setError(''); window.location.hash = '#/login';
  }
  function loggedIn(result) {
    saveAdminSession(result.token); setAdmin(null); setToken(result.token); setError(''); window.location.hash = '#/admin';
  }
  useEffect(() => {
    if (!token) { window.location.hash = '#/login'; return; }
    const controller = new AbortController();
    setError(''); setAdmin(null);
    getAdmin(token, controller.signal).then(data => {
      if (!controller.signal.aborted) { setAdmin(data); window.location.hash = '#/admin'; }
    }).catch(err => {
      if (controller.signal.aborted) return;
      if (err.status === 401) { saveAdminSession(null); setToken(null); window.location.hash = '#/login'; }
      else setError(err.message);
    });
    return () => controller.abort();
  }, [token, revision]);
  return <main className="booking-block admin-area">
    <div className="admin-area-inner">
      <a href="#/" className="booking-inline admin-back">← На головну</a>
      {!token ? <AdminLogin onLogin={loggedIn} /> : admin ? <AdminPage token={token} admin={admin} onLogout={logout} /> : <section className="admin-panel">
        {error ? <><p className="booking-error" role="alert">{error}</p><button className="booking-submit" onClick={() => setRevision(n => n + 1)}>Повторити</button> <button className="booking-inline" onClick={logout}>Вийти</button></> : <p role="status">Перевірка сеансу…</p>}
      </section>}
    </div>
  </main>;
}
