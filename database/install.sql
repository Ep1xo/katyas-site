-- M01 install: schema, seed, transactional smoke test, verification.
-- M01 / Katya Photography. MySQL, InnoDB, utf8mb4.
-- Non-destructive initialization; no DROP DATABASE/TABLE.
CREATE DATABASE IF NOT EXISTS katya_photography
  CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
USE katya_photography;

CREATE TABLE IF NOT EXISTS photo_types (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT,
  name VARCHAR(100) NOT NULL,
  description VARCHAR(500) NULL,
  PRIMARY KEY (id),
  UNIQUE KEY uq_photo_types_name (name)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS work_days (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT,
  work_date DATE NOT NULL,
  is_blocked TINYINT UNSIGNED NOT NULL DEFAULT 0,
  PRIMARY KEY (id),
  UNIQUE KEY uq_work_days_date (work_date),
  CONSTRAINT chk_work_days_blocked CHECK (is_blocked IN (0, 1))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS time_slots (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT,
  work_day_id INT UNSIGNED NOT NULL,
  start_time TIME NOT NULL,
  PRIMARY KEY (id),
  UNIQUE KEY uq_time_slots_day_time (work_day_id, start_time),
  CONSTRAINT fk_time_slots_day FOREIGN KEY (work_day_id)
    REFERENCES work_days (id) ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT chk_time_slots_hour CHECK (start_time IN (
    '10:00:00','11:00:00','12:00:00','13:00:00',
    '14:00:00','15:00:00','16:00:00','17:00:00'
  ))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS bookings (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT,
  photo_type_id INT UNSIGNED NOT NULL,
  slot_id INT UNSIGNED NOT NULL,
  client_name VARCHAR(100) NOT NULL,
  phone VARCHAR(25) NOT NULL,
  email VARCHAR(254) NOT NULL,
  social_contact VARCHAR(100) NULL,
  comment VARCHAR(500) NULL,
  status VARCHAR(10) CHARACTER SET ascii COLLATE ascii_bin NOT NULL DEFAULT 'booked',
  edit_token_hash BINARY(32) NOT NULL,
  created_at TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  updated_at TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  active_slot_id INT UNSIGNED GENERATED ALWAYS AS
    (CASE WHEN status = 'booked' THEN slot_id ELSE NULL END) STORED,
  PRIMARY KEY (id),
  UNIQUE KEY uq_bookings_active_slot (active_slot_id),
  UNIQUE KEY uq_bookings_edit_token (edit_token_hash),
  KEY idx_bookings_slot_status (slot_id, status),
  KEY idx_bookings_type_status (photo_type_id, status),
  KEY idx_bookings_status_created (status, created_at),
  CONSTRAINT fk_bookings_type FOREIGN KEY (photo_type_id)
    REFERENCES photo_types (id) ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT fk_bookings_slot FOREIGN KEY (slot_id)
    REFERENCES time_slots (id) ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT chk_bookings_status CHECK (status IN ('booked', 'cancelled')),
  CONSTRAINT chk_bookings_contacts CHECK (
    CHAR_LENGTH(TRIM(client_name)) > 0 AND CHAR_LENGTH(TRIM(phone)) > 0
    AND CHAR_LENGTH(TRIM(email)) > 0
  )
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS admins (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT,
  username VARCHAR(50) NOT NULL,
  password_hash VARCHAR(255) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  created_at TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  UNIQUE KEY uq_admins_username (username)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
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
-- Transactional integrity tests: no permanent bookings or blocked days.
-- Run during initialization, before the application starts.
USE katya_photography;
DROP PROCEDURE IF EXISTS m01_smoke_test;
DELIMITER $$
CREATE PROCEDURE m01_smoke_test()
main: BEGIN
  DECLARE v_type INT UNSIGNED;
  DECLARE v_slot INT UNSIGNED;
  DECLARE v_slot2 INT UNSIGNED;
  DECLARE v_booking INT UNSIGNED;
  DECLARE v_booking2 INT UNSIGNED;
  DECLARE v_hash BINARY(32);
  DECLARE v_hash2 BINARY(32);
  DECLARE v_rejected BOOLEAN DEFAULT FALSE;
  DECLARE EXIT HANDLER FOR SQLEXCEPTION
  BEGIN
    ROLLBACK;
    RESIGNAL;
  END;

  START TRANSACTION;
  SELECT MIN(id) INTO v_type FROM photo_types;
  SELECT MIN(s.id) INTO v_slot
    FROM time_slots s JOIN work_days d ON d.id = s.work_day_id
    WHERE d.is_blocked = 0 AND d.work_date > CURRENT_DATE()
      AND d.work_date <= DATE_ADD(CURRENT_DATE(), INTERVAL 29 DAY)
      AND NOT EXISTS (SELECT 1 FROM bookings b WHERE b.active_slot_id = s.id);
  SELECT MIN(s.id) INTO v_slot2
    FROM time_slots s JOIN work_days d ON d.id = s.work_day_id
    WHERE d.is_blocked = 0 AND d.work_date > CURRENT_DATE()
      AND d.work_date <= DATE_ADD(CURRENT_DATE(), INTERVAL 29 DAY)
      AND s.id <> v_slot
      AND NOT EXISTS (SELECT 1 FROM bookings b WHERE b.active_slot_id = s.id);
  IF v_type IS NULL OR v_slot IS NULL OR v_slot2 IS NULL THEN
    ROLLBACK;
    SELECT 'SKIPPED: need a photo type and two free future slots' AS integrity_test;
    LEAVE main;
  END IF;

  SET v_hash = RANDOM_BYTES(32);
  SET v_hash2 = RANDOM_BYTES(32);
  INSERT INTO bookings (photo_type_id, slot_id, client_name, phone, email, edit_token_hash)
  VALUES (v_type, v_slot, 'M01 TEST', '+380000000000', 'm01@example.invalid', v_hash);
  SET v_booking = LAST_INSERT_ID();
  SELECT 'PASS 1: booking inserted' AS integrity_test;

  SET v_rejected = FALSE;
  BEGIN
    DECLARE CONTINUE HANDLER FOR 1062 SET v_rejected = TRUE;
    INSERT INTO bookings (photo_type_id, slot_id, client_name, phone, email, edit_token_hash)
    VALUES (v_type, v_slot, 'M01 DUPLICATE', '+380000000000', 'duplicate@example.invalid', RANDOM_BYTES(32));
  END;
  IF NOT v_rejected THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'FAIL: duplicate active booking accepted';
  END IF;
  SELECT 'PASS 2: duplicate active slot rejected' AS integrity_test;

  SET v_rejected = FALSE;
  BEGIN
    DECLARE CONTINUE HANDLER FOR 1062 SET v_rejected = TRUE;
    INSERT INTO bookings (photo_type_id, slot_id, client_name, phone, email, edit_token_hash)
    VALUES (v_type, v_slot2, 'M01 DUPLICATE TOKEN', '+380000000000', 'token@example.invalid', v_hash);
  END;
  IF NOT v_rejected THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'FAIL: duplicate edit token accepted';
  END IF;
  SELECT 'PASS 3: duplicate token hash rejected' AS integrity_test;

  UPDATE bookings SET status = 'cancelled' WHERE id = v_booking;
  INSERT INTO bookings (photo_type_id, slot_id, client_name, phone, email, edit_token_hash)
  VALUES (v_type, v_slot, 'M01 REBOOK', '+380000000000', 'rebook@example.invalid', v_hash2);
  SET v_booking2 = LAST_INSERT_ID();
  IF (SELECT COUNT(*) FROM bookings WHERE slot_id = v_slot AND id IN (v_booking, v_booking2)) <> 2 THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'FAIL: cancelled booking history not preserved';
  END IF;
  SELECT 'PASS 4: cancelled slot rebooked; history retained' AS integrity_test;

  UPDATE bookings SET slot_id = v_slot2 WHERE id = v_booking2;
  IF EXISTS (SELECT 1 FROM bookings WHERE active_slot_id = v_slot) THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'FAIL: previous slot not released';
  END IF;
  SELECT 'PASS 5: rescheduling releases previous slot' AS integrity_test;

  SET v_rejected = FALSE;
  BEGIN
    DECLARE CONTINUE HANDLER FOR 1452 SET v_rejected = TRUE;
    INSERT INTO bookings (photo_type_id, slot_id, client_name, phone, email, edit_token_hash)
    VALUES (v_type, 0, 'M01 INVALID FK', '+380000000000', 'fk@example.invalid', RANDOM_BYTES(32));
  END;
  IF NOT v_rejected THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'FAIL: invalid slot foreign key accepted';
  END IF;
  SELECT 'PASS 6: invalid foreign key rejected' AS integrity_test;

  ROLLBACK;
  SELECT 'PASS: rollback complete; no test bookings retained' AS integrity_test;
END$$
DELIMITER ;
CALL m01_smoke_test();
DROP PROCEDURE m01_smoke_test;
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
