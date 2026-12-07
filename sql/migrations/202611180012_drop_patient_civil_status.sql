-- Reliance Dialysis Center Inc.: remove stored civil status data.

ALTER TABLE public.patients DROP COLUMN IF EXISTS civil_status;
