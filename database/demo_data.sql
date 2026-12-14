-- OPTIONAL. Local demonstration only: insert fictional data once per future slot.
-- Do not run on a production database. These bookings have no usable edit link.
-- Default install does not execute this file.
USE katya_photography;
INSERT INTO bookings (photo_type_id, slot_id, client_name, phone, email, social_contact, comment, status, edit_token_hash)
SELECT p.id, s.id, x.client_name, '+380000000000', x.email, NULL,
       'Демонстраційний запис', x.status, RANDOM_BYTES(32)
FROM (
  SELECT 1 AS day_offset, '10:00:00' AS start_time, 'Love story' AS type_name,
         'Тестова Олена' AS client_name, 'demo.olena@example.invalid' AS email, 'booked' AS status
  UNION ALL SELECT 2, '12:00:00', 'Street style', 'Тестовий Андрій', 'demo.andrii@example.invalid', 'booked'
  UNION ALL SELECT 3, '14:00:00', 'Студійна зйомка', 'Тестова Марія', 'demo.maria@example.invalid', 'cancelled'
) x
JOIN photo_types p ON p.name = x.type_name
JOIN work_days d ON d.work_date = DATE_ADD(CURRENT_DATE(), INTERVAL x.day_offset DAY) AND d.is_blocked = 0
JOIN time_slots s ON s.work_day_id = d.id AND s.start_time = x.start_time
WHERE NOT EXISTS (SELECT 1 FROM bookings b WHERE b.active_slot_id = s.id OR (b.slot_id = s.id AND b.email = x.email));
