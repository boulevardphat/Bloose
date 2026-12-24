import crypto from 'node:crypto';
import type { IncomingMessage, ServerResponse } from 'node:http';

const SPOTIFY_AUTHORIZE_URL = 'https://accounts.spotify.com/authorize';
const SPOTIFY_SCOPES = [
  'streaming',
  'user-read-email',
  'user-read-private',
  'user-read-playback-state',
  'user-modify-playback-state',
  'user-library-read',
  'playlist-read-private',
].join(' ');

function firstHeaderValue(value: string | string[] | undefined): string | undefined {
  const raw = Array.isArray(value) ? value[0] : value;
  const first = raw?.split(',')[0]?.trim();
  return first || undefined;
}

function getBaseUrl(req: IncomingMessage): string {
  const envAppUrl = process.env['APP_URL']?.trim();
  if (envAppUrl) return envAppUrl.replace(/\/+$/, '');
  const host = firstHeaderValue(req.headers['x-forwarded-host']) || firstHeaderValue(req.headers.host);
  if (host) {
    const proto = firstHeaderValue(req.headers['x-forwarded-proto']) || 'https';
    return `${proto}://${host}`.replace(/\/+$/, '');
  }
  const prodUrl = process.env['VERCEL_PROJECT_PRODUCTION_URL'] || process.env['VERCEL_URL'];
  if (prodUrl) return `https://${prodUrl}`.replace(/\/+$/, '');
  return 'http://localhost:3000';
}

function sendJson(res: ServerResponse, status: number, body: unknown): void {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.end(JSON.stringify(body));
}

export default function handler(req: IncomingMessage, res: ServerResponse): void {
  const clientId = process.env['SPOTIFY_CLIENT_ID']?.trim();
  const clientSecret = process.env['SPOTIFY_CLIENT_SECRET']?.trim();

  if (!clientId || !clientSecret) {
    sendJson(res, 503, {
      error:
        'Chưa cấu hình SPOTIFY_CLIENT_ID và SPOTIFY_CLIENT_SECRET trong Environment Variables trên Vercel (cần bật cho Production/Preview và Redeploy).',
    });
    return;
  }

  const nonce = crypto.randomBytes(24).toString('hex');
  const nonceHash = crypto.createHash('sha256').update(nonce, 'utf8').digest('hex');
  const exp = Date.now() + 10 * 60 * 1000;
  const payload = `${nonceHash}.${exp}`;
  const sig = crypto
    .createHmac('sha256', clientSecret)
    .update(payload, 'utf8')
    .digest('base64url');
  const state = `${payload}.${sig}`;

  res.setHeader(
    'Set-Cookie',
    `oauth_state_nonce=${nonce}; HttpOnly; Secure; SameSite=None; Path=/; Max-Age=600`,
  );

  const redirectUri = `${getBaseUrl(req)}/auth/callback`;
  const params = new URLSearchParams({
    client_id: clientId,
    response_type: 'code',
    redirect_uri: redirectUri,
    scope: SPOTIFY_SCOPES,
    state,
    show_dialog: 'true',
  });

  sendJson(res, 200, {
    url: `${SPOTIFY_AUTHORIZE_URL}?${params.toString()}`,
    redirectUri,
  });
}
