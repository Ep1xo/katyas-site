-- Initial reference data and 30 calendar days (today through today + 29).
-- Run with local Europe/Kyiv session date; backend will maintain this window.
-- Existing dates (including is_blocked) and reference records are preserved.
USE katya_photography;
SET NAMES utf8mb4;
SET @seed_today = CURRENT_DATE();

INSERT INTO photo_types (name) VALUES
  ('Індивідуальна / портретна зйомка'),
  ('Love story'),
  ('Street style'),
  ('Фотосесія вагітності'),
  ('Сімейна фотосесія'),
  ('Студійна зйомка'),
  ('Креативна фотосесія')
ON DUPLICATE KEY UPDATE id = photo_types.id;

INSERT INTO work_days (work_date)
WITH RECURSIVE offsets AS (
  SELECT 0 AS n
  UNION ALL
  SELECT n + 1 FROM offsets WHERE n < 29
)
SELECT DATE_ADD(@seed_today, INTERVAL n DAY) FROM offsets
ON DUPLICATE KEY UPDATE id = work_days.id;

INSERT INTO time_slots (work_day_id, start_time)
SELECT d.id, h.start_time
FROM work_days AS d
CROSS JOIN (
  SELECT CAST('10:00:00' AS TIME) AS start_time
  UNION ALL SELECT CAST('11:00:00' AS TIME)
  UNION ALL SELECT CAST('12:00:00' AS TIME)
  UNION ALL SELECT CAST('13:00:00' AS TIME)
  UNION ALL SELECT CAST('14:00:00' AS TIME)
  UNION ALL SELECT CAST('15:00:00' AS TIME)
  UNION ALL SELECT CAST('16:00:00' AS TIME)
  UNION ALL SELECT CAST('17:00:00' AS TIME)
) AS h
WHERE d.work_date BETWEEN @seed_today AND DATE_ADD(@seed_today, INTERVAL 29 DAY)
ON DUPLICATE KEY UPDATE id = time_slots.id;
