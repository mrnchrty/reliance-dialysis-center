// Local preview/development server for Reliance Dialysis Center Inc.
// Serves the static ES-module frontend and the same-origin /api/config endpoint.
// Production on Vercel uses api/config.js instead; this file is for local preview only.
import http from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { processChatPayload, formatApiError } from './api/chat.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const root = __dirname;

// Minimal .env loader for local development. Real environment variables win.
const envPath = path.join(root, '.env');
if (existsSync(envPath)) {
  for (const line of readFileSync(envPath, 'utf8').split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const match = trimmed.match(/^([A-Za-z_][A-Za-z0-9_]*)=(.*)$/);
    if (!match) continue;
    const [, key, rawValue] = match;
    const existing = process.env[key];
    if (existing && !existing.includes('YOUR_PROJECT_REF') && !existing.includes('REPLACE_ME')) continue;
    let value = rawValue.trim();
    if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) value = value.slice(1, -1);
    process.env[key] = value;
  }
}

const envPort = process.env.PORT && process.env.PORT !== process.env.NGINX_PORT ? process.env.PORT : '';
const port = Number(envPort || process.env.DEFAULT_APP_PORT || 3000);
const host = process.env.HOST || '0.0.0.0';

const mimeTypes = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.woff': 'font/woff',
  '.txt': 'text/plain; charset=utf-8',
  '.md': 'text/markdown; charset=utf-8',
  '.pdf': 'application/pdf'
};

const oauthRelayStore = new Map();

function pruneOauthRelayStore() {
  const cutoff = Date.now() - 2 * 60 * 1000;
  for (const [key, entry] of oauthRelayStore.entries()) {
    if (entry.createdAt < cutoff) oauthRelayStore.delete(key);
  }
}

function isValidRelayId(value) {
  return /^[a-zA-Z0-9_-]{16,80}$/.test(String(value || ''));
}

function sendJson(res, status, payload) {
  const body = JSON.stringify(payload);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff'
  });
  res.end(body);
}

async function readJsonBody(req, maxBytes = 32768) {
  const chunks = [];
  let total = 0;
  for await (const chunk of req) {
    total += chunk.length;
    if (total > maxBytes) {
      const err = new Error('Request payload too large.');
      err.status = 413;
      throw err;
    }
    chunks.push(chunk);
  }
  const raw = Buffer.concat(chunks).toString('utf8').trim();
  if (!raw) return {};
  try {
    return JSON.parse(raw);
  } catch {
    const err = new Error('Invalid JSON request body.');
    err.status = 400;
    throw err;
  }
}

function sendFile(res, filePath, req) {
  const ext = path.extname(filePath).toLowerCase();
  const type = mimeTypes[ext] || 'application/octet-stream';
  const isHtml = ext === '.html';
  const isCode = ['.js', '.mjs', '.css'].includes(ext);
  res.writeHead(200, {
    'Content-Type': type,
    // Scripts and styles are revalidated on every load so edits show up without a stale cache.
    'Cache-Control': isHtml ? 'no-store' : isCode ? 'no-store' : 'public, max-age=3600',
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'strict-origin-when-cross-origin'
  });
  if (req.method === 'HEAD') return res.end();
  readFile(filePath).then((data) => res.end(data)).catch(() => {
    res.writeHead(500, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Unable to read file.');
  });
}

async function resolveFile(urlPath) {
  const decoded = decodeURIComponent(urlPath);
  const normalized = path.posix.normalize(decoded);
  const candidate = path.join(root, normalized);
  if (!candidate.startsWith(root)) return null;

  try {
    const info = await stat(candidate);
    if (info.isFile()) return candidate;
    if (info.isDirectory()) {
      const index = path.join(candidate, 'index.html');
      try { await stat(index); return index; } catch { return null; }
    }
  } catch {
    // Try clean URL fallbacks below.
  }

  const withHtml = `${candidate}.html`;
  try { await stat(withHtml); return withHtml; } catch { /* ignore */ }
  const nestedIndex = path.join(candidate, 'index.html');
  try { await stat(nestedIndex); return nestedIndex; } catch { return null; }
}

const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);
    let pathname = url.pathname;

    if (pathname === '/api/config') {
      const cleanEnv = (v, prefix) => {
        let s = String(v || '').trim().replace(/^[`'"]+|[`'"]+$/g, '').trim();
        if (prefix) {
          const re = new RegExp(`^${prefix}\\s*[:=]\\s*`, 'i');
          s = s.replace(re, '').trim().replace(/^[`'"]+|[`'"]+$/g, '').trim();
        }
        return s;
      };
      let supabaseUrl = cleanEnv(process.env.SUPABASE_URL, 'SUPABASE_URL');
      const publishableKey = cleanEnv(process.env.SUPABASE_PUBLISHABLE_KEY || process.env.SUPABASE_ANON_KEY, 'SUPABASE_PUBLISHABLE_KEY');
      const isPlaceholder = !supabaseUrl || !publishableKey || /YOUR_PROJECT_REF|YOUR_SUPABASE|REPLACE_ME|PLACEHOLDER/i.test(supabaseUrl) || /YOUR_|REPLACE_ME|PLACEHOLDER/i.test(publishableKey);
      if (isPlaceholder) {
        return sendJson(res, 200, { supabaseUrl: '', publishableKey: '', demoMode: true });
      }
      if (/^sb_secret_/i.test(supabaseUrl) || /^sb_secret_/i.test(publishableKey)) {
        return sendJson(res, 500, {
          error: 'A Supabase secret key (sb_secret_...) was entered in Secrets. Never use a secret key in web config—set SUPABASE_URL to your Project URL (https://<project-ref>.supabase.co) and SUPABASE_PUBLISHABLE_KEY to your public publishable/anon key.'
        });
      }
      if (/^(sb_publishable_|eyJ)/i.test(supabaseUrl)) {
        return sendJson(res, 500, {
          error: 'SUPABASE_URL contains an API key instead of your Project URL. In Settings > Secrets, put https://<project-ref>.supabase.co in SUPABASE_URL and your sb_publishable_... key in SUPABASE_PUBLISHABLE_KEY.'
        });
      }
      if (!/^https?:\/\//i.test(supabaseUrl) && /^[a-z0-9-]+\.supabase\.co(\/.*)?$/i.test(supabaseUrl)) {
        supabaseUrl = `https://${supabaseUrl}`;
      }
      let validUrl = false;
      try {
        const parsed = new URL(supabaseUrl);
        validUrl = (parsed.protocol === 'http:' || parsed.protocol === 'https:') && Boolean(parsed.hostname);
      } catch {
        validUrl = false;
      }
      if (!validUrl) {
        const hints = [];
        if (/\s/.test(supabaseUrl)) hints.push('contains spaces or line breaks');
        if (!/^https?:\/\//i.test(supabaseUrl)) hints.push('missing https:// prefix');
        if (!supabaseUrl.includes('.')) hints.push('missing domain (expected <project-ref>.supabase.co)');
        const detail = hints.length ? ` (${hints.join(', ')})` : '';
        return sendJson(res, 500, {
          error: `SUPABASE_URL is invalid${detail}. In Settings > Secrets, set SUPABASE_URL to https://<project-ref>.supabase.co and SUPABASE_PUBLISHABLE_KEY to your public publishable/anon key (or remove both to run in Demo Mode).`
        });
      }
      return sendJson(res, 200, { supabaseUrl, publishableKey, demoMode: false });
    }

    if (pathname === '/api/health') return sendJson(res, 200, { ok: true, service: 'reliance-dialysis-center' });

    if (pathname === '/api/chat') {
      if (req.method !== 'POST') return sendJson(res, 405, { error: 'Method not allowed.' });
      try {
        const body = await readJsonBody(req);
        const result = await processChatPayload(body);
        return sendJson(res, 200, result);
      } catch (chatErr) {
        const formatted = formatApiError(chatErr);
        return sendJson(res, formatted.status, { error: formatted.message });
      }
    }

    if (pathname === '/api/oauth-result') {
      pruneOauthRelayStore();
      if (req.method === 'POST') {
        const body = await readJsonBody(req).catch(() => ({}));
        const relay = String(body?.relay || '');
        if (!isValidRelayId(relay)) return sendJson(res, 400, { ok: false });
        const existing = oauthRelayStore.get(relay);
        if (existing) {
          existing.hash = String(body?.hash || existing.hash || '');
          oauthRelayStore.set(relay, existing);
        }
        return sendJson(res, 200, { ok: true });
      }
      const relay = url.searchParams.get('relay') || '';
      if (!isValidRelayId(relay)) {
        return sendJson(res, 400, { found: false, error: 'Invalid relay token.' });
      }
      const entry = oauthRelayStore.get(relay);
      if (!entry) {
        return sendJson(res, 200, { found: false });
      }
      return sendJson(res, 200, { found: true, search: entry.search, hash: entry.hash || '' });
    }

    if (pathname === '/api/oauth-callback' || pathname === '/api/oauth-callback/') {
      pruneOauthRelayStore();
      const relay = url.searchParams.get('relay') || '';
      if (isValidRelayId(relay)) {
        oauthRelayStore.set(relay, {
          search: url.search || '',
          hash: '',
          createdAt: Date.now()
        });
      }
      res.writeHead(200, {
        'Content-Type': 'text/html; charset=utf-8',
        'Cache-Control': 'no-store',
        'X-Content-Type-Options': 'nosniff'
      });
      return res.end(`<!doctype html>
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
      if (relay && payload.hash) {
        try {
          fetch('/api/oauth-result', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ relay: relay, hash: payload.hash }),
            keepalive: true
          }).catch(function () {});
        } catch (e) {}
      }
      if (window.opener && !window.opener.closed) {
        try {
          window.opener.postMessage(payload, window.location.origin);
        } catch (e) {
          window.opener.postMessage(payload, '*');
        }
        setTimeout(function () { window.close(); }, 250);
      } else if (relay) {
        setTimeout(function () { window.close(); }, 350);
        setTimeout(function () { window.location.replace('/public/auth.html' + payload.search + payload.hash); }, 1100);
      } else {
        window.location.replace('/public/auth.html' + payload.search + payload.hash);
      }
    })();
  </script>
</body>
</html>`);
    }

    const hasOAuthParams = url.searchParams.has('code') || url.searchParams.has('error') || url.searchParams.has('error_description');

    if (pathname === '/') {
      const target = hasOAuthParams ? `/public/auth.html${url.search}` : '/public/index.html';
      res.writeHead(302, { Location: target });
      return res.end();
    }

    const cleanPagePaths = new Map([
      ['/public', '/public/index.html'],
      ['/patient', '/patient/index.html'],
      ['/staff', '/staff/index.html'],
      ['/super-admin', '/super-admin/index.html']
    ]);
    if (pathname === '/public' && hasOAuthParams) pathname = '/public/auth.html';
    else if (cleanPagePaths.has(pathname)) pathname = cleanPagePaths.get(pathname);

    const filePath = await resolveFile(pathname);
    if (!filePath) {
      res.writeHead(404, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
      return res.end('<!doctype html><title>Not found</title><h1>Not found</h1><p><a href="/public/index.html">Back to Reliance Dialysis Center</a></p>');
    }
    return sendFile(res, filePath, req);
  } catch (error) {
    return sendJson(res, 500, { error: 'Internal server error.' });
  }
});

server.listen(port, host, () => {
  console.log(`Reliance Dialysis Center local preview: http://${host}:${port}/public/index.html`);
});
