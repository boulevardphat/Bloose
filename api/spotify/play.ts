import crypto from 'node:crypto';
import type { IncomingMessage, ServerResponse } from 'node:http';

const SPOTIFY_TOKEN_URL = 'https://accounts.spotify.com/api/token';

interface StoredSession {
  accessToken: string;
  refreshToken?: string;
  tokenExpiresAt: number;
  user?: { id: string; displayName: string; product?: string };
}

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

function parseCookies(header: string | undefined): Record<string, string> {
  const out: Record<string, string> = {};
  if (!header) return out;
  for (const part of header.split(';')) {
    const idx = part.indexOf('=');
    if (idx <= 0) continue;
    const key = part.slice(0, idx).trim();
    const rawVal = part.slice(idx + 1).trim();
    try {
      out[key] = decodeURIComponent(rawVal);
    } catch {
      out[key] = rawVal;
    }
  }
  return out;
}

function decryptSession(token: string | undefined, secret: string): StoredSession | null {
  if (!token) return null;
  const parts = token.split('.');
  if (parts.length !== 3) return null;
  try {
    const key = crypto.createHash('sha256').update(`jacklab-spotify:${secret}`, 'utf8').digest();
    const decipher = crypto.createDecipheriv('aes-256-gcm', key, Buffer.from(parts[0], 'base64url'));
    decipher.setAuthTag(Buffer.from(parts[1], 'base64url'));
    const plain = Buffer.concat([decipher.update(Buffer.from(parts[2], 'base64url')), decipher.final()]).toString('utf8');
    return JSON.parse(plain) as StoredSession;
  } catch {
    return null;
  }
}

async function readJsonBody(req: IncomingMessage): Promise<Record<string, unknown>> {
  const chunks: Buffer[] = [];
  for await (const chunk of req) {
    chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
  }
  try {
    return JSON.parse(Buffer.concat(chunks).toString('utf8')) as Record<string, unknown>;
  } catch {
    return {};
  }
}

function sendJson(res: ServerResponse, status: number, body: unknown): void {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.end(JSON.stringify(body));
}

export default async function handler(req: IncomingMessage, res: ServerResponse): Promise<void> {
  if (req.method !== 'POST' || !isAllowedOrigin(req)) {
    sendJson(res, 403, { error: 'Forbidden origin' });
    return;
  }

  const clientId = process.env['SPOTIFY_CLIENT_ID']?.trim();
  const clientSecret = process.env['SPOTIFY_CLIENT_SECRET']?.trim();
  if (!clientId || !clientSecret) {
    sendJson(res, 503, { error: 'Thiếu cấu hình Spotify trên Vercel.' });
    return;
  }

  const session = decryptSession(parseCookies(req.headers.cookie)['oauth_session'], clientSecret);
  if (!session) {
    sendJson(res, 401, { error: 'Chưa đăng nhập Spotify.' });
    return;
  }

  const body = await readJsonBody(req);
  const deviceId = body['deviceId'];
  const uri = body['uri'];
  if (
    typeof deviceId !== 'string' ||
    !deviceId.trim() ||
    typeof uri !== 'string' ||
    !/^spotify:track:[a-zA-Z0-9]+$/.test(uri)
  ) {
    sendJson(res, 400, { error: 'Tham số phát Spotify không hợp lệ.' });
    return;
  }

  let accessToken = session.accessToken;
  if (session.tokenExpiresAt <= Date.now() + 60_000 && session.refreshToken) {
    const basicAuth = Buffer.from(`${clientId}:${clientSecret}`).toString('base64');
    const refreshResp = await fetch(SPOTIFY_TOKEN_URL, {
      method: 'POST',
      headers: {
        Authorization: `Basic ${basicAuth}`,
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: new URLSearchParams({
        grant_type: 'refresh_token',
        refresh_token: session.refreshToken,
      }),
    });
    if (refreshResp.ok) {
      const refreshed = (await refreshResp.json()) as { access_token?: string };
      if (refreshed.access_token) accessToken = refreshed.access_token;
    }
  }

  try {
    const playResp = await fetch(
      `https://api.spotify.com/v1/me/player/play?device_id=${encodeURIComponent(deviceId)}`,
      {
        method: 'PUT',
        headers: {
          Authorization: `Bearer ${accessToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ uris: [uri] }),
      },
    );
    if (playResp.status === 204 || playResp.ok) {
      sendJson(res, 200, { ok: true });
      return;
    }
    if (playResp.status === 403) {
      sendJson(res, 403, {
        error: 'Phát trực tiếp qua Web Playback SDK yêu cầu tài khoản Spotify Premium.',
      });
      return;
    }
    sendJson(res, 400, { error: `Spotify trả mã HTTP ${playResp.status} khi phát nhạc.` });
  } catch {
    sendJson(res, 500, { error: 'Không gửi được lệnh phát nhạc tới Spotify.' });
  }
}
