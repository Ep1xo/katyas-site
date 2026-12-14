-- Read-only evidence for coursework section 2.1.
USE katya_photography;
SELECT DATABASE() AS database_name, VERSION() AS mysql_version;
SHOW TABLES;
SELECT COUNT(*) AS photo_types FROM photo_types;
SELECT COUNT(*) AS days_in_window,
       COALESCE(SUM(is_blocked), 0) AS blocked_days
FROM work_days WHERE work_date BETWEEN CURRENT_DATE() AND DATE_ADD(CURRENT_DATE(), INTERVAL 29 DAY);
SELECT COUNT(*) AS slots_in_window
FROM time_slots s JOIN work_days d ON d.id = s.work_day_id
WHERE d.work_date BETWEEN CURRENT_DATE() AND DATE_ADD(CURRENT_DATE(), INTERVAL 29 DAY);
SELECT COUNT(*) AS bookings FROM bookings;
SELECT COUNT(*) AS admin_accounts FROM admins;
SELECT id, name FROM photo_types ORDER BY id;
SELECT d.work_date, s.start_time, d.is_blocked
FROM time_slots s JOIN work_days d ON d.id = s.work_day_id
WHERE d.work_date = DATE_ADD(CURRENT_DATE(), INTERVAL 1 DAY)
ORDER BY s.start_time;
