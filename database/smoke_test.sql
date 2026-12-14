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
