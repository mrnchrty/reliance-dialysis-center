// Vercel serverless endpoint for Google/Supabase popup OAuth callbacks.
// Mirrors server.mjs's /api/oauth-callback for production deployments.
export default function handler(request, response) {
  response.setHeader('Content-Type', 'text/html; charset=utf-8');
  response.setHeader('Cache-Control', 'no-store');
  response.setHeader('X-Content-Type-Options', 'nosniff');

  response.statusCode = 200;
  return response.end(`<!doctype html>
<html lang="en">
<head><meta charset="utf-8"><title>Completing sign-in…</title></head>
<body style="font-family:system-ui,sans-serif;display:grid;place-items:center;min-height:100vh;margin:0;color:#16243b;text-align:center;padding:24px">
  <div>
    <p style="font-weight:600;margin:0 0 8px">Completing Google sign-in for Reliance Dialysis Center Web…</p>
    <p style="color:#64748b;font-size:14px;margin:0">You can close this window if it does not close automatically.</p>
  </div>
  <script>
    (function () {
      var params = new URLSearchParams(window.location.search || '');
      var relay = params.get('relay') || '';
      var payload = {
        type: 'RELIANCE_OAUTH_CALLBACK',
        relay: relay,
        search: window.location.search || '',
        hash: window.location.hash || ''
      };
      try {
        if (typeof BroadcastChannel !== 'undefined') {
          var ch = new BroadcastChannel('reliance-oauth-callback');
          ch.postMessage(payload);
          ch.close();
        }
      } catch (e) {}
      if (window.opener && !window.opener.closed) {
        try {
          window.opener.postMessage(payload, window.location.origin);
        } catch (e) {
          window.opener.postMessage(payload, '*');
        }
        setTimeout(function () { window.close(); }, 250);
      } else if (relay) {
        setTimeout(function () { window.close(); }, 350);
      } else {
        window.location.replace('/public/auth.html' + payload.search + payload.hash);
      }
    })();
  </script>
</body>
</html>`);
}
