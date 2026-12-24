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

  const reqUrl = new URL(req.url ?? '/', 'https://localhost');
  const q = (reqUrl.searchParams.get('q') ?? '').trim();
  if (!q) {
    sendJson(res, 200, { tracks: [] });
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
    const apiResp = await fetch(
      `https://api.spotify.com/v1/search?type=track&limit=10&q=${encodeURIComponent(q)}`,
      { headers: { Authorization: `Bearer ${accessToken}`, Accept: 'application/json' } },
    );
    if (!apiResp.ok) {
      sendJson(res, apiResp.status === 429 ? 429 : 400, { error: 'Spotify từ chối tìm kiếm.' });
      return;
    }
    const data = (await apiResp.json()) as {
      tracks?: {
        items?: Array<{
          id: string;
          uri: string;
          name: string;
          duration_ms: number;
          artists: Array<{ name: string }>;
          album: { name: string; images?: Array<{ url: string }> };
          preview_url?: string | null;
        }>;
      };
    };
    const tracks = (data.tracks?.items ?? []).map((item) => ({
      id: item.id,
      uri: item.uri,
      name: item.name,
      artist: item.artists.map((a) => a.name).join(', '),
      album: item.album.name,
      durationMs: item.duration_ms,
      imageUrl: item.album.images?.[1]?.url ?? item.album.images?.[0]?.url ?? null,
      previewUrl: item.preview_url ?? null,
    }));
    sendJson(res, 200, { tracks });
  } catch {
    sendJson(res, 500, { error: 'Không thể tìm kiếm bài hát trên Spotify.' });
  }
}
