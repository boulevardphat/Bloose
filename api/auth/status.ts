import crypto from 'node:crypto';
import type { IncomingMessage, ServerResponse } from 'node:http';

interface StoredSession {
  accessToken: string;
  refreshToken?: string;
  tokenExpiresAt: number;
  user?: { id: string; displayName: string; product?: string };
}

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
    const iv = Buffer.from(parts[0], 'base64url');
    const tag = Buffer.from(parts[1], 'base64url');
    const enc = Buffer.from(parts[2], 'base64url');
    const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
    decipher.setAuthTag(tag);
    const plain = Buffer.concat([decipher.update(enc), decipher.final()]).toString('utf8');
    return JSON.parse(plain) as StoredSession;
  } catch {
    return null;
  }
}

export default function handler(req: IncomingMessage, res: ServerResponse): void {
  const clientId = process.env['SPOTIFY_CLIENT_ID']?.trim();
  const clientSecret = process.env['SPOTIFY_CLIENT_SECRET']?.trim();
  const configured = Boolean(clientId && clientSecret);
  const cookies = parseCookies(req.headers.cookie);
  const session = configured && clientSecret ? decryptSession(cookies['oauth_session'], clientSecret) : null;

  res.statusCode = 200;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.end(
    JSON.stringify({
      configured,
      missingClientId: !clientId,
      missingClientSecret: !clientSecret,
      redirectUri: `${getBaseUrl(req)}/auth/callback`,
      connected: Boolean(session),
      user: session?.user ?? null,
    }),
  );
}
