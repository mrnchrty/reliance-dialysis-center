-- Existing accounts may use Google OAuth; new Google OAuth accounts are denied.
-- Email/password signup remains available.

CREATE OR REPLACE FUNCTION public.hook_reject_google_signups(event jsonb)
RETURNS jsonb
LANGUAGE plpgsql
IMMUTABLE
SET search_path = ''
AS $$
BEGIN
  IF event -> 'user' -> 'app_metadata' ->> 'provider' = 'google' THEN
    RETURN pg_catalog.jsonb_build_object(
      'error', pg_catalog.jsonb_build_object(
        'message', 'Google sign-in is only available to existing accounts. Create an account with your email and password first.',
        'http_code', 403
      )
    );
  END IF;

  RETURN '{}'::jsonb;
END;
$$;

REVOKE ALL ON FUNCTION public.hook_reject_google_signups(jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.hook_reject_google_signups(jsonb) TO supabase_auth_admin;
