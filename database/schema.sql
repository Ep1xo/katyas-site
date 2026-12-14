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
