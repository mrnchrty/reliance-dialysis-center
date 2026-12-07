-- Deliver clinic-side in-system notifications to both active Staff and active Administrators.
-- Email notifications are sent only to patients when staff confirm or update their schedules.

CREATE OR REPLACE FUNCTION public.notify_all_staff(
  p_title text, p_message text, p_type text DEFAULT 'Appointment'::text,
  p_appointment_id uuid DEFAULT NULL::uuid, p_destination jsonb DEFAULT '{}'::jsonb
) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
BEGIN
  INSERT INTO public.notifications (recipient_user_id, title, message, notification_type, related_appointment_id, destination, action_label)
  SELECT s.user_id, p_title, p_message, p_type, p_appointment_id,
         CASE WHEN p_destination = '{}'::jsonb AND p_appointment_id IS NOT NULL
              THEN jsonb_build_object('panel','staff','section','appointment-management','appointment_id',p_appointment_id)
              ELSE COALESCE(p_destination,'{}'::jsonb) END,
         'Open appointment'
  FROM public.staff s WHERE s.account_status = 'Active' AND s.role IN ('staff', 'super_admin');
END $function$;
