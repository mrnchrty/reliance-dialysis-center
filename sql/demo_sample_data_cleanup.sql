-- REMOVE DEMO SAMPLE DATA
-- ============================================================
-- Removes development sample data:
--   * Demo patients (emails end with @demo.invalid), their auth users, medical profiles,
--     appointments, dialysis sessions, notifications, and demo audit rows.
--   * Demo machines (machine_code DEMO-M01..DEMO-M03) and their generated slots.
-- Other patient, staff, and machine records are not modified.
-- Run in the Supabase SQL editor only when development sample data is no longer wanted.

DO $cleanup$
BEGIN
  DELETE FROM public.notifications
  WHERE recipient_user_id IN (SELECT user_id FROM public.patients WHERE email LIKE '%@demo.invalid');

  DELETE FROM public.audit_logs
  WHERE actor_email LIKE '%@demo.invalid'
     OR affected_record_id IN (SELECT user_id::text FROM public.patients WHERE email LIKE '%@demo.invalid')
     OR affected_record_id IN (SELECT patient_id::text FROM public.patients WHERE email LIKE '%@demo.invalid');

  DELETE FROM public.dialysis_sessions
  WHERE machine_id IN (SELECT machine_id FROM public.dialysis_machines WHERE machine_code LIKE 'DEMO-%');

  DELETE FROM public.dialysis_sessions
  WHERE patient_id IN (SELECT patient_id FROM public.patients WHERE email LIKE '%@demo.invalid');

  -- Cascades to patients, medical profiles, and appointments of the demo patients.
  DELETE FROM auth.users WHERE email LIKE '%@demo.invalid';

  -- Cascades to the demo machine slots.
  DELETE FROM public.dialysis_machines WHERE machine_code LIKE 'DEMO-%';
END $cleanup$;

-- Check that no demo users or machines remain:
-- SELECT (SELECT count(*) FROM auth.users WHERE email LIKE '%@demo.invalid') AS demo_users,
--        (SELECT count(*) FROM public.dialysis_machines WHERE machine_code LIKE 'DEMO-%') AS demo_machines,
--        (SELECT count(*) FROM public.patients WHERE email LIKE '%@demo.invalid') AS demo_patients_remaining;
