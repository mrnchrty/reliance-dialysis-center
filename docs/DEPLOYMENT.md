# Deployment Guide

This project uses **one centralized Supabase project** for Auth, PostgreSQL, Storage, RLS and the `admin-accounts` Edge Function. The frontend is a static ES-module app deployed to **Vercel**. GitHub stores source code and connects to Vercel; every push to the configured deployment branch auto-redeploys the frontend.

> Database schema, functions, RLS and Storage policies are deployed separately to Supabase. A frontend GitHub push does **not** update Supabase schema.

## 1. Supabase database deployment

Apply SQL in order. The modular source files are in `sql/`; ordered migration files are in `sql/migrations/`.

Apply **every** `sql/migrations/*.sql` file in filename order, starting with
`202611180001_schema_constraints.sql` and including
`202612070001_google_existing_accounts_only.sql`. Later migrations contain
essential workflow and security changes. Apply new migrations only once through
a tracked migration process.

You can run them from Supabase Dashboard → SQL Editor, or with the Supabase CLI against the selected project. Verify after applying:

- Exactly 10 public application tables exist.
- RLS is enabled on all 10 tables.
- Storage buckets `patient-documents` and `authorized-medical-files` are private.
- `get_system_config()` returns Monday–Saturday operating days, Sunday closed, and the three configured time slots.

## 2. Edge Function deployment

The secure account-administration function is `supabase/functions/admin-accounts/index.ts`.

Deploy with the Supabase CLI:

```bash
supabase functions deploy admin-accounts --no-verify-jwt
```

Deploy the updated function together with migration 026: public signups now create
patient profiles only, and staff roles are granted by this function.

`--no-verify-jwt` is safe here because the function itself verifies the caller JWT and checks that the caller is an active `super_admin` in `STAFF` before using the service role.

Required Edge Function secrets (Supabase Dashboard → Edge Functions → `admin-accounts` → Secrets):

- `SUPABASE_URL`
- `SUPABASE_ANON_KEY` or `SUPABASE_PUBLISHABLE_KEY`
- `SUPABASE_SERVICE_ROLE_KEY`

Never put the service-role key in Vercel frontend environment variables or in browser code.

## 3. GitHub setup

1. Create a GitHub repository.
2. Push this project to the repository.
3. Choose a deployment branch, commonly `main`.
4. Do not commit `.env`, `.arena/`, or any real credentials.

## 4. Vercel setup

1. Import the GitHub repository into Vercel.
2. Framework preset: **Other** / static. No build command is required.
   The Vercel output directory is the repository root (`.`) because the
   shared CSS, JavaScript, and image files are outside `public/`. Do not set
   the Vercel Root Directory or Output Directory to `public/`: doing so serves
   the landing page without its shared assets. The root `index.html` redirects
   visitors to `/public`.
   The local preview server (`server.mjs`) is excluded from Vercel by
   `.vercelignore`; Vercel serves the static files and `api/` functions directly.
3. Add environment variables:

   - `SUPABASE_URL`
   - `SUPABASE_PUBLISHABLE_KEY`

4. Deploy. The `api/config.js` serverless endpoint returns only the publishable config to the browser.
5. Every push to the configured deployment branch auto-redeploys the frontend.

## 5. Supabase Auth URL configuration

After Vercel deployment, update Supabase Dashboard → Authentication → URL Configuration:

- Site URL: the origin of your Vercel production domain, with no path (for
  example, `https://your-project.vercel.app`, not
  `https://your-project.vercel.app/public`). Supabase uses this as the fallback
  when a requested redirect URL is not allowlisted.
- Redirect URLs: allow the auth callback used by the app, for example
  `https://your-project.vercel.app/public/auth.html**`. Replace the hostname
  with the exact production domain configured in Vercel. Add equivalent entries
  for preview domains if needed, and keep local development URLs such as
  `http://localhost:5500/**`.

The hostname and callback path must match the deployed app. Google sign-in and
email confirmation return to `/public/auth.html`; the email confirmation link
also carries a safe redirect to the patient dashboard. Allowing a different
Vercel hostname or only `/public/auth` may cause Supabase to fall back to the
Site URL.

For email/password registration, enable **Authentication → Providers → Email**
and **Confirm email**. Supabase sends the confirmation message to the address
entered during registration (including Gmail addresses). The confirmation link
returns to the app; after confirming, the patient can log in and is redirected
to `/patient`.

If you want confirmation messages sent *from* a Gmail account, configure
Supabase **Authentication → SMTP Settings** with Gmail SMTP (`smtp.gmail.com`,
port `587`, TLS) and a Google App Password. Do not use or share the normal
Gmail password. This is optional when Gmail is only the recipient inbox.

To keep Google sign-in for existing accounts without allowing it to create new
ones, apply migration `202612070001_google_existing_accounts_only.sql`, then
enable **Authentication → Hooks → Before User Created** and select
`public.hook_reject_google_signups`. The hook rejects only new Google OAuth
users; existing Google users and email/password account registration remain
available. Creating the SQL function alone does not enable the hook.

## 6. Local preview

```bash
cp .env.example .env
# Edit .env with your Supabase URL and publishable key.
npm start
```

Open `http://localhost:5500/public/index.html`.

> Before applying migrations to an existing project, compare its live functions and
> migration history with this repository and test in an isolated project.
