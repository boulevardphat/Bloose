import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import cookieParser from 'cookie-parser';
import express from 'express';
import { createServer as createViteServer } from 'vite';
import {
  SESSION_COOKIE_NAME,
  STATE_COOKIE_NAME,
  consumeOAuthState,
  createOAuthState,
  deleteSpotifySession,
  getRedirectUri,
  getSpotifySession,
  isAllowedRequestOrigin,
  renderOAuthCallbackHtml,
  saveSpotifySession,
  type SpotifySessionEntry,
} from './server/oauthHelpers.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const ALLOWED_YT_HOSTS = new Set([
  'youtube.com',
  'www.youtube.com',
  'm.youtube.com',
  'music.youtube.com',
  'youtu.be',
]);

const VIDEO_ID_REGEX = /^[a-zA-Z0-9_-]{11}$/;
const MAX_AUDIO_BYTES = 25 * 1024 * 1024; // 25 MB safety cap
const FETCH_TIMEOUT_MS = 8500;

const SPOTIFY_AUTHORIZE_URL = 'https://accounts.spotify.com/authorize';
const SPOTIFY_TOKEN_URL = 'https://accounts.spotify.com/api/token';
const SPOTIFY_SCOPES = [
  'streaming',
  'user-read-email',
  'user-read-private',
  'user-read-playback-state',
  'user-modify-playback-state',
  'user-library-read',
  'playlist-read-private',
].join(' ');

const BASE_COOKIE_OPTIONS = {
  httpOnly: true,
  secure: true, // Required for SameSite=None
  sameSite: 'none' as const, // Required inside AI Studio cross-origin iframe
  path: '/',
};

const STATE_COOKIE_BASE = {
  httpOnly: true,
  secure: true,
  sameSite: 'none' as const,
  path: '/auth/callback',
};

function extractYouTubeVideoId(rawInput: string): string | null {
  const trimmed = rawInput.trim();
  if (!trimmed) return null;
  if (VIDEO_ID_REGEX.test(trimmed)) return trimmed;

  let parsed: URL;
  try {
    parsed = new URL(trimmed.startsWith('http') ? trimmed : `https://${trimmed}`);
  } catch {
    return null;
  }

  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return null;
  const host = parsed.hostname.toLowerCase();
  if (!ALLOWED_YT_HOSTS.has(host)) return null;

  if (host === 'youtu.be') {
    const id = parsed.pathname.split('/').filter(Boolean)[0] ?? '';
    return VIDEO_ID_REGEX.test(id) ? id : null;
  }

  const vParam = parsed.searchParams.get('v');
  if (vParam && VIDEO_ID_REGEX.test(vParam)) return vParam;

  const segments = parsed.pathname.split('/').filter(Boolean);
  if (
    segments.length >= 2 &&
    (segments[0] === 'shorts' || segments[0] === 'embed' || segments[0] === 'live')
  ) {
    return VIDEO_ID_REGEX.test(segments[1]) ? segments[1] : null;
  }
  return null;
}

function isAllowedMediaHost(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    return parsed.protocol === 'https:' && parsed.hostname.toLowerCase().endsWith('.googlevideo.com');
  } catch {
    return false;
  }
}

async function fetchWithTimeout(url: string, init: RequestInit, timeoutMs: number): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

interface AudioCandidate {
  url: string;
  mimeType: string;
  ext: 'm4a' | 'webm';
  bitrate: number;
  contentLength: number;
}

interface InnertubeFormat {
  url?: string;
  mimeType?: string;
  bitrate?: number;
  contentLength?: string;
  itag?: number;
}

async function tryResolveAudioStream(
  videoId: string,
  preferredFormat: 'auto' | 'webm' | 'mp4' = 'auto',
): Promise<{
  candidate?: AudioCandidate;
  availableFormats?: Array<{ ext: 'm4a' | 'webm'; mimeType: string; contentLength: number }>;
  title?: string;
  author?: string;
  lengthSeconds?: number;
  reason?: string;
}> {
  const playerUrl = 'https://www.youtube.com/youtubei/v1/player?prettyPrint=false';

  const clients = [
    {
      clientName: 'ANDROID_VR',
      clientVersion: '1.60.19',
      androidSdkVersion: 32,
      userAgent:
        'com.google.android.apps.youtube.vr.oculus/1.60.19 (Linux; U; Android 12L; eureka-user Build/SQ3A.220605.009.A1) gzip',
    },
    {
      clientName: 'IOS',
      clientVersion: '20.10.4',
      deviceMake: 'Apple',
      deviceModel: 'iPhone16,2',
      userAgent: 'com.google.ios.youtube/20.10.4 (iPhone16,2; U; CPU iOS 18_3_2 like Mac OS X;)',
    },
  ];

  let lastReason = 'YouTube từ chối cấp luồng audio trực tiếp từ môi trường server.';

  for (const client of clients) {
    try {
      const response = await fetchWithTimeout(
        playerUrl,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'User-Agent': client.userAgent,
            Accept: 'application/json',
          },
          body: JSON.stringify({
            videoId,
            context: {
              client: {
                clientName: client.clientName,
                clientVersion: client.clientVersion,
                hl: 'en',
                gl: 'US',
                ...(client.androidSdkVersion ? { androidSdkVersion: client.androidSdkVersion } : {}),
                ...(client.deviceMake ? { deviceMake: client.deviceMake } : {}),
                ...(client.deviceModel ? { deviceModel: client.deviceModel } : {}),
              },
            },
            contentCheckOk: true,
            racyCheckOk: true,
          }),
        },
        FETCH_TIMEOUT_MS,
      );

      if (!response.ok) {
        lastReason = `YouTube trả mã HTTP ${response.status}.`;
        continue;
      }

      const data = (await response.json()) as {
        playabilityStatus?: { status?: string; reason?: string };
        videoDetails?: { title?: string; author?: string; lengthSeconds?: string };
        streamingData?: { adaptiveFormats?: InnertubeFormat[] };
      };

      const status = data.playabilityStatus?.status;
      if (status && status !== 'OK') {
        lastReason =
          data.playabilityStatus?.reason ??
          `Trạng thái video: ${status}. YouTube yêu cầu phát qua trình phát nhúng.`;
        continue;
      }

      const audioFormats: AudioCandidate[] = (data.streamingData?.adaptiveFormats ?? [])
        .filter((f): f is InnertubeFormat & { url: string; mimeType: string } => {
          return (
            typeof f.url === 'string' &&
            typeof f.mimeType === 'string' &&
            f.mimeType.startsWith('audio/') &&
            isAllowedMediaHost(f.url)
          );
        })
        .map((f) => {
          const baseMime = f.mimeType.split(';')[0] ?? 'audio/mp4';
          return {
            url: f.url,
            mimeType: baseMime,
            ext: baseMime.includes('webm') ? ('webm' as const) : ('m4a' as const),
            bitrate: typeof f.bitrate === 'number' ? f.bitrate : 0,
            contentLength: f.contentLength ? Number.parseInt(f.contentLength, 10) : 0,
          };
        })
        .filter((c) => c.contentLength === 0 || c.contentLength <= MAX_AUDIO_BYTES);

      if (audioFormats.length > 0) {
        audioFormats.sort((a, b) => {
          if (preferredFormat === 'webm') {
            if (a.ext !== b.ext) return a.ext === 'webm' ? -1 : 1;
          } else if (preferredFormat === 'mp4') {
            if (a.ext !== b.ext) return a.ext === 'm4a' ? -1 : 1;
          } else {
            // Default to WebM/Opus first when available for reliable Web Audio decodeAudioData
            if (a.ext !== b.ext) return a.ext === 'webm' ? -1 : 1;
          }
          return b.bitrate - a.bitrate;
        });

        const seen = new Set<string>();
        const availableFormats = audioFormats
          .filter((f) => {
            if (seen.has(f.ext)) return false;
            seen.add(f.ext);
            return true;
          })
          .map((f) => ({ ext: f.ext, mimeType: f.mimeType, contentLength: f.contentLength }));

        return {
          candidate: audioFormats[0],
          availableFormats,
          title: data.videoDetails?.title,
          author: data.videoDetails?.author,
          lengthSeconds: data.videoDetails?.lengthSeconds
            ? Number.parseInt(data.videoDetails.lengthSeconds, 10)
            : undefined,
        };
      }

      lastReason = 'Không tìm thấy luồng âm thanh trực tiếp không mã hóa.';
    } catch {
      lastReason = 'Hết thời gian kết nối hoặc môi trường server bị giới hạn truy cập YouTube.';
    }
  }

  return { reason: lastReason };
}

function getSpotifyCredentials(): { clientId: string; clientSecret: string } | null {
  const clientId = process.env['SPOTIFY_CLIENT_ID']?.trim() || '';
  const clientSecret = process.env['SPOTIFY_CLIENT_SECRET']?.trim() || '';
  if (!clientId || !clientSecret) return null;
  return { clientId, clientSecret };
}

async function ensureFreshSpotifyToken(
  sessionId: string,
  session: SpotifySessionEntry,
): Promise<string | null> {
  if (session.tokenExpiresAt > Date.now() + 60_000) {
    return session.accessToken;
  }

  const creds = getSpotifyCredentials();
  if (!creds || !session.refreshToken) {
    return null;
  }

  try {
    const basicAuth = Buffer.from(`${creds.clientId}:${creds.clientSecret}`).toString('base64');
    const resp = await fetchWithTimeout(
      SPOTIFY_TOKEN_URL,
      {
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
      },
      FETCH_TIMEOUT_MS,
    );

    if (!resp.ok) return null;
    const data = (await resp.json()) as {
      access_token?: string;
      refresh_token?: string;
      expires_in?: number;
    };
    if (!data.access_token) return null;

    saveSpotifySession(sessionId, {
      accessToken: data.access_token,
      refreshToken: data.refresh_token ?? session.refreshToken,
      tokenExpiresAt: Date.now() + (data.expires_in ?? 3600) * 1000,
      user: session.user,
    });
    return data.access_token;
  } catch {
    return null;
  }
}

async function startServer(): Promise<void> {
  const app = express();
  const port = Number(process.env['PORT'] || 3000);
  const isProd = process.env['NODE_ENV'] === 'production';

  // CRITICAL: Nginx terminates TLS upstream and forwards X-Forwarded-Proto: https.
  app.set('trust proxy', 1);
  app.disable('x-powered-by');
  app.use(express.json({ limit: '64kb' }));
  app.use(cookieParser());

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true });
  });

  // --- Spotify OAuth 2.0 Routes ---
  app.get('/api/auth/url', (_req, res) => {
    const creds = getSpotifyCredentials();
    if (!creds) {
      res.status(503).json({
        error:
          'Chưa cấu hình SPOTIFY_CLIENT_ID và SPOTIFY_CLIENT_SECRET trong Settings > Secrets.',
      });
      return;
    }

    const { state, nonce } = createOAuthState();
    res.cookie(STATE_COOKIE_NAME, nonce, {
      ...STATE_COOKIE_BASE,
      maxAge: 10 * 60 * 1000,
    });

    const params = new URLSearchParams({
      client_id: creds.clientId,
      response_type: 'code',
      redirect_uri: getRedirectUri('/auth/callback'),
      scope: SPOTIFY_SCOPES,
      state,
      show_dialog: 'true',
    });

    res.json({ url: `${SPOTIFY_AUTHORIZE_URL}?${params.toString()}` });
  });

  app.get(['/auth/callback', '/auth/callback/'], async (req, res) => {
    const error = typeof req.query['error'] === 'string' ? req.query['error'] : undefined;
    const code = typeof req.query['code'] === 'string' ? req.query['code'] : undefined;
    const state = typeof req.query['state'] === 'string' ? req.query['state'] : undefined;
    const stateNonce = req.cookies?.[STATE_COOKIE_NAME] as string | undefined;

    res.clearCookie(STATE_COOKIE_NAME, STATE_COOKIE_BASE);

    if (error || !code || !consumeOAuthState(state, stateNonce)) {
      res
        .status(400)
        .type('html')
        .send(renderOAuthCallbackHtml(false, error || 'Phiên xác thực OAuth không hợp lệ.'));
      return;
    }

    const creds = getSpotifyCredentials();
    if (!creds) {
      res
        .status(500)
        .type('html')
        .send(renderOAuthCallbackHtml(false, 'Thiếu cấu hình SPOTIFY_CLIENT_ID / SECRET.'));
      return;
    }

    try {
      const basicAuth = Buffer.from(`${creds.clientId}:${creds.clientSecret}`).toString('base64');
      const tokenResp = await fetchWithTimeout(
        SPOTIFY_TOKEN_URL,
        {
          method: 'POST',
          headers: {
            Authorization: `Basic ${basicAuth}`,
            Accept: 'application/json',
            'Content-Type': 'application/x-www-form-urlencoded',
          },
          body: new URLSearchParams({
            grant_type: 'authorization_code',
            code,
            redirect_uri: getRedirectUri('/auth/callback'),
          }),
        },
        FETCH_TIMEOUT_MS,
      );

      const tokenData = (await tokenResp.json()) as {
        access_token?: string;
        refresh_token?: string;
        expires_in?: number;
        error?: string;
        error_description?: string;
      };

      if (!tokenResp.ok || !tokenData.access_token) {
        throw new Error(tokenData.error_description || tokenData.error || 'Token exchange failed');
      }

      let userProfile: SpotifySessionEntry['user'] | undefined;
      try {
        const meResp = await fetchWithTimeout(
          'https://api.spotify.com/v1/me',
          {
            headers: {
              Authorization: `Bearer ${tokenData.access_token}`,
              Accept: 'application/json',
            },
          },
          5000,
        );
        if (meResp.ok) {
          const me = (await meResp.json()) as {
            id: string;
            display_name?: string;
            email?: string;
            product?: string;
            images?: Array<{ url?: string }>;
          };
          userProfile = {
            id: me.id,
            displayName: me.display_name || me.id,
            email: me.email,
            product: me.product,
            imageUrl: me.images?.[0]?.url,
          };
        }
      } catch {
        // Profile fetch is best-effort
      }

      const sessionId = crypto.randomBytes(32).toString('hex');
      saveSpotifySession(sessionId, {
        accessToken: tokenData.access_token,
        refreshToken: tokenData.refresh_token,
        tokenExpiresAt: Date.now() + (tokenData.expires_in ?? 3600) * 1000,
        user: userProfile,
      });

      res.cookie(SESSION_COOKIE_NAME, sessionId, {
        ...BASE_COOKIE_OPTIONS,
        maxAge: 7 * 24 * 60 * 60 * 1000,
      });
      res.type('html').send(renderOAuthCallbackHtml(true));
    } catch {
      // Never return 502/503/504 from /auth/callback
      res
        .status(500)
        .type('html')
        .send(renderOAuthCallbackHtml(false, 'Không thể đổi mã xác thực với Spotify.'));
    }
  });

  app.get('/api/auth/status', (req, res) => {
    const configured = Boolean(getSpotifyCredentials());
    const sid = req.cookies?.[SESSION_COOKIE_NAME] as string | undefined;
    const session = getSpotifySession(sid);
    res.setHeader('Cache-Control', 'no-store');
    res.json({
      configured,
      connected: Boolean(session),
      user: session?.user ?? null,
    });
  });

  app.post('/api/auth/logout', (req, res) => {
    if (!isAllowedRequestOrigin(req.headers.origin)) {
      res.status(403).json({ error: 'Forbidden origin' });
      return;
    }
    const sid = req.cookies?.[SESSION_COOKIE_NAME] as string | undefined;
    deleteSpotifySession(sid);
    res.clearCookie(SESSION_COOKIE_NAME, BASE_COOKIE_OPTIONS);
    res.json({ ok: true });
  });

  // Short-lived playback token strictly for Spotify Web Playback SDK (authenticated session only)
  app.get('/api/spotify/token', async (req, res) => {
    const sid = req.cookies?.[SESSION_COOKIE_NAME] as string | undefined;
    if (!sid) {
      res.status(401).json({ error: 'Chưa đăng nhập Spotify.' });
      return;
    }
    const session = getSpotifySession(sid);
    if (!session) {
      res.status(401).json({ error: 'Phiên Spotify đã hết hạn.' });
      return;
    }
    const token = await ensureFreshSpotifyToken(sid, session);
    if (!token) {
      res.status(401).json({ error: 'Không làm mới được phiên Spotify. Vui lòng đăng nhập lại.' });
      return;
    }
    res.setHeader('Cache-Control', 'no-store');
    res.json({ accessToken: token });
  });

  app.get('/api/spotify/search', async (req, res) => {
    const sid = req.cookies?.[SESSION_COOKIE_NAME] as string | undefined;
    const session = getSpotifySession(sid);
    if (!sid || !session) {
      res.status(401).json({ error: 'Chưa đăng nhập Spotify.' });
      return;
    }
    const q = typeof req.query['q'] === 'string' ? req.query['q'].trim() : '';
    if (!q) {
      res.json({ tracks: [] });
      return;
    }
    const token = await ensureFreshSpotifyToken(sid, session);
    if (!token) {
      res.status(401).json({ error: 'Phiên Spotify đã hết hạn.' });
      return;
    }
    try {
      const apiResp = await fetchWithTimeout(
        `https://api.spotify.com/v1/search?type=track&limit=10&q=${encodeURIComponent(q)}`,
        {
          headers: {
            Authorization: `Bearer ${token}`,
            Accept: 'application/json',
          },
        },
        FETCH_TIMEOUT_MS,
      );
      if (!apiResp.ok) {
        res.status(apiResp.status === 429 ? 429 : 400).json({ error: 'Spotify từ chối tìm kiếm.' });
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
      res.json({ tracks });
    } catch {
      res.status(500).json({ error: 'Không thể tìm kiếm bài hát trên Spotify.' });
    }
  });

  app.post('/api/spotify/play', async (req, res) => {
    if (!isAllowedRequestOrigin(req.headers.origin)) {
      res.status(403).json({ error: 'Forbidden origin' });
      return;
    }
    const sid = req.cookies?.[SESSION_COOKIE_NAME] as string | undefined;
    const session = getSpotifySession(sid);
    if (!sid || !session) {
      res.status(401).json({ error: 'Chưa đăng nhập Spotify.' });
      return;
    }
    const { deviceId, uri } = (req.body ?? {}) as { deviceId?: string; uri?: string };
    if (
      typeof deviceId !== 'string' ||
      !deviceId.trim() ||
      typeof uri !== 'string' ||
      !/^spotify:track:[a-zA-Z0-9]+$/.test(uri)
    ) {
      res.status(400).json({ error: 'Tham số phát Spotify không hợp lệ.' });
      return;
    }
    const token = await ensureFreshSpotifyToken(sid, session);
    if (!token) {
      res.status(401).json({ error: 'Phiên Spotify đã hết hạn.' });
      return;
    }
    try {
      const playResp = await fetchWithTimeout(
        `https://api.spotify.com/v1/me/player/play?device_id=${encodeURIComponent(deviceId)}`,
        {
          method: 'PUT',
          headers: {
            Authorization: `Bearer ${token}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({ uris: [uri] }),
        },
        FETCH_TIMEOUT_MS,
      );
      if (playResp.status === 204 || playResp.ok) {
        res.json({ ok: true });
        return;
      }
      if (playResp.status === 403) {
        res.status(403).json({
          error: 'Phát trực tiếp qua Web Playback SDK yêu cầu tài khoản Spotify Premium.',
        });
        return;
      }
      res.status(400).json({ error: `Spotify trả mã HTTP ${playResp.status} khi phát nhạc.` });
    } catch {
      res.status(500).json({ error: 'Không gửi được lệnh phát nhạc tới Spotify.' });
    }
  });

  // --- YouTube Info & Audio Proxy Routes ---
  app.get('/api/youtube-info', async (req, res) => {
    const rawUrl = typeof req.query['url'] === 'string' ? req.query['url'] : '';
    const videoId = extractYouTubeVideoId(rawUrl);

    if (!videoId) {
      res.status(400).json({
        ok: false,
        error:
          'Link YouTube không hợp lệ. Vui lòng dán URL dạng youtube.com/watch?v=... hoặc youtu.be/...',
      });
      return;
    }

    const watchUrl = `https://www.youtube.com/watch?v=${videoId}`;
    const embedUrl = `https://www.youtube-nocookie.com/embed/${videoId}?rel=0&modestbranding=1`;

    let title = `YouTube (${videoId})`;
    let author = 'YouTube';
    let thumbnailUrl = `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`;

    try {
      const oembedResp = await fetchWithTimeout(
        `https://www.youtube.com/oembed?url=${encodeURIComponent(watchUrl)}&format=json`,
        { headers: { Accept: 'application/json' } },
        5000,
      );
      if (oembedResp.ok) {
        const meta = (await oembedResp.json()) as {
          title?: string;
          author_name?: string;
          thumbnail_url?: string;
        };
        if (meta.title) title = meta.title;
        if (meta.author_name) author = meta.author_name;
        if (meta.thumbnail_url && meta.thumbnail_url.startsWith('https://')) {
          thumbnailUrl = meta.thumbnail_url;
        }
      }
    } catch {
      // Metadata lookup is best-effort
    }

    const resolution = await tryResolveAudioStream(videoId, 'auto');

    res.json({
      ok: true,
      videoId,
      title,
      author,
      thumbnailUrl,
      watchUrl,
      embedUrl,
      audioAvailable: Boolean(resolution.candidate),
      audioProxyUrl: resolution.candidate
        ? `/api/youtube-audio?v=${encodeURIComponent(videoId)}`
        : null,
      downloadUrl: resolution.candidate
        ? `/api/youtube-audio?v=${encodeURIComponent(videoId)}&download=1`
        : null,
      availableFormats: resolution.availableFormats ?? [],
      fallbackReason: resolution.candidate ? null : resolution.reason,
    });
  });

  app.get('/api/youtube-audio', async (req, res) => {
    const rawId = typeof req.query['v'] === 'string' ? req.query['v'] : '';
    const videoId = extractYouTubeVideoId(rawId);
    const fmtParam = req.query['format'];
    const preferredFormat: 'auto' | 'webm' | 'mp4' =
      fmtParam === 'webm' ? 'webm' : fmtParam === 'mp4' ? 'mp4' : 'auto';
    const isDownload = req.query['download'] === '1';

    if (!videoId) {
      res.status(400).json({ ok: false, error: 'Mã video YouTube không hợp lệ.' });
      return;
    }

    const resolution = await tryResolveAudioStream(videoId, preferredFormat);
    if (!resolution.candidate) {
      res.status(422).json({
        ok: false,
        fallbackToEmbed: true,
        embedUrl: `https://www.youtube-nocookie.com/embed/${videoId}?rel=0&modestbranding=1`,
        error:
          resolution.reason ??
          'Không thể trích xuất luồng âm thanh trực tiếp từ YouTube. Hãy dùng chế độ thu âm thanh Tab hoặc chọn file nội bộ.',
      });
      return;
    }

    const { url, mimeType, ext, contentLength } = resolution.candidate;
    if (!isAllowedMediaHost(url)) {
      res.status(502).json({ ok: false, error: 'Nguồn stream không nằm trong danh sách cho phép.' });
      return;
    }

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 25000);

    try {
      const upstream = await fetch(url, {
        headers: {
          'User-Agent': 'com.google.android.apps.youtube.vr.oculus/1.60.19',
          Range: `bytes=0-${MAX_AUDIO_BYTES - 1}`,
        },
        signal: controller.signal,
      });

      if (!upstream.ok && upstream.status !== 206) {
        clearTimeout(timeout);
        res.status(422).json({
          ok: false,
          fallbackToEmbed: true,
          error: `Luồng âm thanh YouTube trả mã ${upstream.status}.`,
        });
        return;
      }

      const contentLengthHeader = upstream.headers.get('content-length');
      const declaredLength = contentLengthHeader ? Number.parseInt(contentLengthHeader, 10) : contentLength;
      if (declaredLength > MAX_AUDIO_BYTES) {
        clearTimeout(timeout);
        res.status(413).json({
          ok: false,
          error: 'Luồng âm thanh vượt giới hạn 25 MB cho phép.',
        });
        return;
      }

      res.setHeader('Content-Type', mimeType);
      res.setHeader('Cache-Control', 'no-store');
      res.setHeader('X-Content-Type-Options', 'nosniff');
      if (declaredLength > 0) {
        res.setHeader('Content-Length', String(declaredLength));
      }
      if (isDownload) {
        res.setHeader('Content-Disposition', `attachment; filename="jacklab-${videoId}.${ext}"`);
      }

      if (!upstream.body) {
        clearTimeout(timeout);
        res.status(502).json({ ok: false, error: 'Không nhận được dữ liệu âm thanh.' });
        return;
      }

      const reader = upstream.body.getReader();
      let received = 0;

      req.on('close', () => {
        controller.abort();
        clearTimeout(timeout);
      });

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        if (value) {
          received += value.byteLength;
          if (received > MAX_AUDIO_BYTES) {
            await reader.cancel();
            break;
          }
          res.write(Buffer.from(value));
        }
      }

      clearTimeout(timeout);
      res.end();
    } catch {
      clearTimeout(timeout);
      if (!res.headersSent) {
        res.status(422).json({
          ok: false,
          fallbackToEmbed: true,
          error: 'Không thể tải luồng âm thanh YouTube từ server.',
        });
      } else {
        res.end();
      }
    }
  });

  if (!isProd) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get(/.*/, (_req, res) => {
      const indexHtml = path.join(distDir, 'index.html');
      if (fs.existsSync(indexHtml)) {
        res.sendFile(indexHtml);
      } else {
        res.status(404).send('Build output not found.');
      }
    });
  }

  app.listen(port, '0.0.0.0', () => {
    console.log(`JackLab 3.5 server listening on http://localhost:${port}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
