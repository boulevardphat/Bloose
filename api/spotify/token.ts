import crypto from 'node:crypto';
import type { IncomingMessage, ServerResponse } from 'node:http';

const SPOTIFY_TOKEN_URL = 'https://accounts.spotify.com/api/token';

interface StoredSession {
  accessToken: string;
  refreshToken?: string;
  tokenExpiresAt: number;
  user?: { id: string; displayName: string; product?: string };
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

function encryptSession(payload: StoredSession, secret: string): string {
  const key = crypto.createHash('sha256').update(`jacklab-spotify:${secret}`, 'utf8').digest();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const encrypted = Buffer.concat([cipher.update(Buffer.from(JSON.stringify(payload), 'utf8')), cipher.final()]);
  return `${iv.toString('base64url')}.${cipher.getAuthTag().toString('base64url')}.${encrypted.toString('base64url')}`;
}

function sendJson(res: ServerResponse, status: number, body: unknown): void {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.end(JSON.stringify(body));
}

export default async function handler(req: IncomingMessage, res: ServerResponse): Promise<void> {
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

  if (session.tokenExpiresAt > Date.now() + 60_000) {
    sendJson(res, 200, { accessToken: session.accessToken });
    return;
  }

  if (!session.refreshToken) {
    sendJson(res, 401, { error: 'Phiên Spotify đã hết hạn.' });
    return;
  }

  try {
    const basicAuth = Buffer.from(`${clientId}:${clientSecret}`).toString('base64');
    const resp = await fetch(SPOTIFY_TOKEN_URL, {
      method: 'POST',
      headers: {
        Authorization: `Basic ${basicAuth}`,
        'Content-Type': 'application/x-www-form-urlencoded',
        Accept: 'application/json',
      },
      body: new URLSearchParams({
        grant_type: 'refresh_token',
        refresh_token: session.refreshToken,
      }),
    });

    if (!resp.ok) {
      sendJson(res, 401, { error: 'Không làm mới được phiên Spotify.' });
      return;
    }

    const data = (await resp.json()) as {
      access_token?: string;
      refresh_token?: string;
      expires_in?: number;
    };
    if (!data.access_token) {
      sendJson(res, 401, { error: 'Không làm mới được phiên Spotify.' });
      return;
    }

    const updated = encryptSession(
      {
        accessToken: data.access_token,
        refreshToken: data.refresh_token ?? session.refreshToken,
        tokenExpiresAt: Date.now() + (data.expires_in ?? 3600) * 1000,
        user: session.user,
      },
      clientSecret,
    );
    res.setHeader(
      'Set-Cookie',
      `oauth_session=${updated}; HttpOnly; Secure; SameSite=None; Path=/; Max-Age=604800`,
    );
    sendJson(res, 200, { accessToken: data.access_token });
  } catch {
    sendJson(res, 500, { error: 'Lỗi khi làm mới token Spotify.' });
  }
}
