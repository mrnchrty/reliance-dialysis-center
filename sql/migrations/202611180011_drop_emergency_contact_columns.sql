-- Reliance Dialysis Center Inc.: remove stored emergency contact data (name, relationship, number).

ALTER TABLE public.patients
  DROP COLUMN IF EXISTS emergency_contact_name,
  DROP COLUMN IF EXISTS emergency_contact_relationship,
  DROP COLUMN IF EXISTS emergency_contact_number;
