// Vercel serverless endpoint: exposes only the publishable Supabase config to the browser.
// The service-role key must never be returned here or used by frontend code.
export default function handler(request, response) {
  response.setHeader('Cache-Control', 'no-store');
  response.setHeader('X-Content-Type-Options', 'nosniff');

  if (request.method !== 'GET') {
    response.statusCode = 405;
    return response.json({ error: 'Method not allowed' });
  }

  const cleanEnv = (v) => String(v || '').trim().replace(/^['"]|['"]$/g, '').trim();
  let supabaseUrl = cleanEnv(process.env.SUPABASE_URL);
  const publishableKey = cleanEnv(process.env.SUPABASE_PUBLISHABLE_KEY || process.env.SUPABASE_ANON_KEY);

  if (!supabaseUrl || !publishableKey) {
    response.statusCode = 500;
    return response.json({ error: 'Supabase URL and publishable key must be set in Vercel environment variables.' });
  }

  if (/^sb_secret_/i.test(supabaseUrl) || /^sb_secret_/i.test(publishableKey)) {
    response.statusCode = 500;
    return response.json({ error: 'A Supabase secret key must never be used in SUPABASE_URL or SUPABASE_PUBLISHABLE_KEY.' });
  }

  if (!/^https?:\/\//i.test(supabaseUrl) && /^[a-z0-9-]+\.supabase\.co(\/.*)?$/i.test(supabaseUrl)) {
    supabaseUrl = `https://${supabaseUrl}`;
  }

  try {
    const parsed = new URL(supabaseUrl);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') throw new Error('Invalid protocol');
  } catch {
    response.statusCode = 500;
    return response.json({ error: 'SUPABASE_URL must be a valid HTTP or HTTPS URL (e.g. https://<project-ref>.supabase.co).' });
  }

  return response.json({ supabaseUrl, publishableKey });
}
