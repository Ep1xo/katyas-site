import React from 'react';
// M07 will replace this content with the booking table and calendar controls.
export default function AdminPage({ admin, onLogout }) {
  return <section className="admin-panel">
    <div className="admin-panel-heading"><div><span className="booking-eyebrow">KATYA PHOTOGRAPHY</span><h1>Панель адміністратора</h1></div><button className="booking-submit" type="button" onClick={onLogout}>Вийти</button></div>
    <div className="booking-result" role="status">Вхід успішний. Ви увійшли як <strong>{admin.username}</strong>.</div>
    <p className="booking-hint">Робочий розділ керування записами буде підключено на наступному етапі.</p>
  </section>;
}
