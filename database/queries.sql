-- M10: seven SQL demonstrations for section 2.2 of the coursework.
-- Run in ONE mysql client session. All changes are on the isolated M09 database.
-- No DDL, COMMIT or changes to the application database.
USE katya_photography_test_e39c39dce3;
SELECT DATABASE() AS demo_database;
START TRANSACTION;

-- Setup: select a future unblocked day with at least two free slots.
SET @original_count = (SELECT COUNT(*) FROM bookings);
SET @demo_date = (
    SELECT d.work_date
    FROM work_days d JOIN time_slots s ON s.work_day_id = d.id
    WHERE d.work_date > CURRENT_DATE() AND d.is_blocked = 0
      AND NOT EXISTS (SELECT 1 FROM bookings b WHERE b.active_slot_id = s.id)
    GROUP BY d.id, d.work_date
    HAVING COUNT(*) >= 2
    ORDER BY d.work_date LIMIT 1
);
SET @old_slot = (
    SELECT s.id FROM time_slots s JOIN work_days d ON d.id = s.work_day_id
    WHERE d.work_date = @demo_date
      AND NOT EXISTS (SELECT 1 FROM bookings b WHERE b.active_slot_id = s.id)
    ORDER BY s.start_time LIMIT 1
);
SET @new_slot = (
    SELECT s.id FROM time_slots s JOIN work_days d ON d.id = s.work_day_id
    WHERE d.work_date = @demo_date AND s.id <> @old_slot
      AND NOT EXISTS (SELECT 1 FROM bookings b WHERE b.active_slot_id = s.id)
    ORDER BY s.start_time LIMIT 1
);
SET @photo_type = (SELECT id FROM photo_types ORDER BY id LIMIT 1 OFFSET 1);

-- Disposable cancelled fixture for Q06, distinct from existing M09 records.
INSERT INTO katya_photography_test_e39c39dce3.bookings
    (photo_type_id, slot_id, client_name, phone, email, status, edit_token_hash)
VALUES (@photo_type, @old_slot, 'M10 disposable', '+380501234567',
    'm10-disposable@example.invalid', 'cancelled', UNHEX(SHA2(UUID(), 256)));
SET @fixture_id = LAST_INSERT_ID();

-- Q01: INSERT -- create a booking and show the inserted row.
SELECT 'Q01 - INSERT' AS example;
INSERT INTO katya_photography_test_e39c39dce3.bookings
    (photo_type_id, slot_id, client_name, phone, email, status, edit_token_hash)
VALUES (@photo_type, @old_slot, 'M10 client', '+380501234567',
    'm10-client@example.invalid', 'booked', UNHEX(SHA2(UUID(), 256)));
SET @inserted = ROW_COUNT();
SET @booking_id = LAST_INSERT_ID();
SELECT id, photo_type_id, slot_id, client_name, status
FROM bookings WHERE id = @booking_id;

-- Q02: SELECT + NOT EXISTS -- free slots, excluding active bookings.
SELECT 'Q02 - SELECT / NOT EXISTS' AS example;
SELECT d.work_date, s.id AS slot_id, s.start_time
FROM time_slots s JOIN work_days d ON d.id = s.work_day_id
WHERE d.work_date = @demo_date AND d.is_blocked = 0
  AND NOT EXISTS (SELECT 1 FROM bookings b WHERE b.active_slot_id = s.id)
ORDER BY s.start_time;
SET @q02_ok = NOT EXISTS(SELECT 1 FROM bookings WHERE active_slot_id = @new_slot)
             AND EXISTS(SELECT 1 FROM bookings WHERE active_slot_id = @old_slot);

-- Q03: JOIN -- retrieve booking details from four related tables.
SELECT 'Q03 - JOIN' AS example;
SELECT b.id, b.client_name, p.name AS photo_type, d.work_date,
       s.start_time, b.status
FROM bookings b
JOIN photo_types p ON p.id = b.photo_type_id
JOIN time_slots s ON s.id = b.slot_id
JOIN work_days d ON d.id = s.work_day_id
ORDER BY d.work_date, s.start_time, b.id;

-- Q04: WHERE + LIKE + ORDER BY -- filtered history, newest date first.
SELECT 'Q04 - WHERE / LIKE / ORDER BY' AS example;
SELECT b.id, b.client_name, d.work_date, s.start_time, b.status
FROM bookings b
JOIN time_slots s ON s.id = b.slot_id
JOIN work_days d ON d.id = s.work_day_id
WHERE b.client_name LIKE 'M%' AND b.status = 'cancelled'
ORDER BY d.work_date DESC, s.start_time DESC, b.id DESC;

-- Q05: UPDATE -- reschedule the Q01 booking to another free slot.
SELECT 'Q05 - UPDATE: before' AS example;
SELECT b.id, d.work_date, s.start_time, b.status
FROM bookings b JOIN time_slots s ON s.id = b.slot_id
JOIN work_days d ON d.id = s.work_day_id WHERE b.id = @booking_id;
UPDATE katya_photography_test_e39c39dce3.bookings
SET slot_id = @new_slot
WHERE id = @booking_id AND status = 'booked'
  AND email = 'm10-client@example.invalid';
SET @updated = ROW_COUNT();
SELECT 'Q05 - UPDATE: after' AS example;
SELECT b.id, d.work_date, s.start_time, b.status
FROM bookings b JOIN time_slots s ON s.id = b.slot_id
JOIN work_days d ON d.id = s.work_day_id WHERE b.id = @booking_id;
SELECT s.id AS slot_id, s.start_time,
       CASE WHEN EXISTS(SELECT 1 FROM bookings b WHERE b.active_slot_id = s.id)
            THEN 'occupied' ELSE 'free' END AS availability
FROM time_slots s WHERE s.id IN (@old_slot, @new_slot) ORDER BY s.start_time;
SET @move_ok = NOT EXISTS(SELECT 1 FROM bookings WHERE active_slot_id = @old_slot)
              AND EXISTS(SELECT 1 FROM bookings WHERE id = @booking_id AND active_slot_id = @new_slot);

-- Q06: DELETE -- physical deletion of only the disposable cancelled fixture.
-- Real admin operations use logical cancellation instead.
SELECT 'Q06 - DELETE: before' AS example;
SELECT id, client_name, status FROM bookings WHERE id = @fixture_id;
DELETE FROM katya_photography_test_e39c39dce3.bookings
WHERE id = @fixture_id AND status = 'cancelled'
  AND email = 'm10-disposable@example.invalid';
SET @deleted = ROW_COUNT();
SELECT 'Q06 - DELETE: after' AS example;
SELECT @fixture_id AS deleted_id, @deleted AS affected_rows,
       (SELECT COUNT(*) FROM bookings WHERE id = @fixture_id) AS remaining_rows;

-- Q07: LEFT JOIN + COUNT + GROUP BY -- report per photo type, including zero counts.
SELECT 'Q07 - COUNT / GROUP BY' AS example;
SELECT p.id AS type_id, p.name AS photo_type,
       COUNT(b.id) AS total,
       COUNT(CASE WHEN b.status = 'booked' THEN 1 END) AS booked,
       COUNT(CASE WHEN b.status = 'cancelled' THEN 1 END) AS cancelled
FROM photo_types p LEFT JOIN bookings b ON b.photo_type_id = p.id
GROUP BY p.id, p.name
ORDER BY total DESC, p.id;

-- Restore the M09 data state; only AUTO_INCREMENT counters can advance.
ROLLBACK;
SELECT 'M10 - cleanup' AS example;
SELECT @original_count AS bookings_before, COUNT(*) AS bookings_after,
       SUM(CASE WHEN id IN (@booking_id, @fixture_id) THEN 1 ELSE 0 END) AS m10_rows_remaining
FROM bookings;
SELECT CASE WHEN @inserted = 1 AND @q02_ok = 1 AND @updated = 1
                 AND @move_ok = 1 AND @deleted = 1
                 AND @original_count = (SELECT COUNT(*) FROM bookings)
                 AND NOT EXISTS(SELECT 1 FROM bookings WHERE id IN (@booking_id, @fixture_id))
            THEN 'PASS: DML checks and rollback complete'
            ELSE 'FAIL: inspect query results' END AS m10_result;
