import type { IncomingMessage, ServerResponse } from 'node:http';

function isAllowedOrigin(req: IncomingMessage): boolean {
  const origin = req.headers.origin;
  if (!origin) return false;
  const fwdHost = req.headers['x-forwarded-host'];
  const rawHost = (Array.isArray(fwdHost) ? fwdHost[0] : fwdHost) || req.headers.host;
  const host = rawHost?.split(',')[0]?.trim();
  const envAppUrl = process.env['APP_URL']?.trim();
  try {
    if (envAppUrl && origin === new URL(envAppUrl).origin) return true;
    if (host && new URL(origin).host === host) return true;
  } catch {
    return false;
  }
  return false;
}

export default function handler(req: IncomingMessage, res: ServerResponse): void {
  if (req.method !== 'POST' || !isAllowedOrigin(req)) {
    res.statusCode = 403;
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.end(JSON.stringify({ error: 'Forbidden origin' }));
    return;
  }

  res.statusCode = 200;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('Set-Cookie', 'oauth_session=; HttpOnly; Secure; SameSite=None; Path=/; Max-Age=0');
  res.end(JSON.stringify({ ok: true }));
}
