import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer as createViteServer } from 'vite';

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

function extractYouTubeVideoId(rawInput: string): string | null {
  const trimmed = rawInput.trim();
  if (!trimmed) return null;

  if (VIDEO_ID_REGEX.test(trimmed)) {
    return trimmed;
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed.startsWith('http') ? trimmed : `https://${trimmed}`);
  } catch {
    return null;
  }

  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    return null;
  }

  const host = parsed.hostname.toLowerCase();
  if (!ALLOWED_YT_HOSTS.has(host)) {
    return null;
  }

  if (host === 'youtu.be') {
    const id = parsed.pathname.split('/').filter(Boolean)[0] ?? '';
    return VIDEO_ID_REGEX.test(id) ? id : null;
  }

  const vParam = parsed.searchParams.get('v');
  if (vParam && VIDEO_ID_REGEX.test(vParam)) {
    return vParam;
  }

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
    if (parsed.protocol !== 'https:') return false;
    const host = parsed.hostname.toLowerCase();
    return host.endsWith('.googlevideo.com');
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

async function tryResolveAudioStream(videoId: string): Promise<{
  candidate?: AudioCandidate;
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
        streamingData?: { adaptiveFormats?: InnertubeFormat[]; formats?: InnertubeFormat[] };
      };

      const status = data.playabilityStatus?.status;
      if (status && status !== 'OK') {
        lastReason =
          data.playabilityStatus?.reason ??
          `Trạng thái video: ${status}. YouTube yêu cầu phát qua trình phát nhúng.`;
        continue;
      }

      const adaptiveFormats = data.streamingData?.adaptiveFormats ?? [];
      const audioFormats = adaptiveFormats
        .filter((f): f is InnertubeFormat & { url: string; mimeType: string } => {
          return (
            typeof f.url === 'string' &&
            typeof f.mimeType === 'string' &&
            f.mimeType.startsWith('audio/') &&
            isAllowedMediaHost(f.url)
          );
        })
        .map((f) => ({
          url: f.url,
          mimeType: f.mimeType.split(';')[0] ?? 'audio/mp4',
          bitrate: typeof f.bitrate === 'number' ? f.bitrate : 0,
          contentLength: f.contentLength ? Number.parseInt(f.contentLength, 10) : 0,
        }))
        .filter((c) => c.contentLength === 0 || c.contentLength <= MAX_AUDIO_BYTES);

      // Prefer MP4/AAC for widest Web Audio decodeAudioData compatibility, then highest reasonable bitrate
      audioFormats.sort((a, b) => {
        const aMp4 = a.mimeType.includes('mp4') ? 1 : 0;
        const bMp4 = b.mimeType.includes('mp4') ? 1 : 0;
        if (aMp4 !== bMp4) return bMp4 - aMp4;
        return b.bitrate - a.bitrate;
      });

      if (audioFormats.length > 0) {
        return {
          candidate: audioFormats[0],
          title: data.videoDetails?.title,
          author: data.videoDetails?.author,
          lengthSeconds: data.videoDetails?.lengthSeconds
            ? Number.parseInt(data.videoDetails.lengthSeconds, 10)
            : undefined,
        };
      }

      lastReason = 'Không tìm thấy luồng âm thanh trực tiếp không mã hóa (ciphered/restricted).';
    } catch {
      lastReason = 'Hết thời gian kết nối hoặc môi trường server bị giới hạn truy cập YouTube.';
    }
  }

  return { reason: lastReason };
}

async function startServer(): Promise<void> {
  const app = express();
  const port = Number(process.env.PORT) || 3000;
  const isProd = process.env.NODE_ENV === 'production';

  app.disable('x-powered-by');
  app.use(express.json({ limit: '64kb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true });
  });

  app.get('/api/youtube-info', async (req, res) => {
    const rawUrl = typeof req.query.url === 'string' ? req.query.url : '';
    const videoId = extractYouTubeVideoId(rawUrl);

    if (!videoId) {
      res.status(400).json({
        ok: false,
        error: 'Link YouTube không hợp lệ. Vui lòng dán URL dạng youtube.com/watch?v=... hoặc youtu.be/...',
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

    const resolution = await tryResolveAudioStream(videoId);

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
      fallbackReason: resolution.candidate ? null : resolution.reason,
    });
  });

  app.get('/api/youtube-audio', async (req, res) => {
    const rawId = typeof req.query.v === 'string' ? req.query.v : '';
    const videoId = extractYouTubeVideoId(rawId);

    if (!videoId) {
      res.status(400).json({ ok: false, error: 'Mã video YouTube không hợp lệ.' });
      return;
    }

    const resolution = await tryResolveAudioStream(videoId);
    if (!resolution.candidate) {
      res.status(422).json({
        ok: false,
        fallbackToEmbed: true,
        embedUrl: `https://www.youtube-nocookie.com/embed/${videoId}?rel=0&modestbranding=1`,
        error:
          resolution.reason ??
          'Không thể trích xuất luồng âm thanh trực tiếp từ YouTube. Hãy dùng file nội bộ để chạy DSP thời gian thực.',
      });
      return;
    }

    const { url, mimeType } = resolution.candidate;
    if (!isAllowedMediaHost(url)) {
      res.status(502).json({ ok: false, error: 'Nguồn stream không nằm trong danh sách cho phép.' });
      return;
    }

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 20000);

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
          embedUrl: `https://www.youtube-nocookie.com/embed/${videoId}?rel=0&modestbranding=1`,
          error: `Luồng âm thanh YouTube trả mã ${upstream.status}. Chuyển sang chế độ tham chiếu.`,
        });
        return;
      }

      const contentLengthHeader = upstream.headers.get('content-length');
      const declaredLength = contentLengthHeader ? Number.parseInt(contentLengthHeader, 10) : 0;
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
          embedUrl: `https://www.youtube-nocookie.com/embed/${videoId}?rel=0&modestbranding=1`,
          error: 'Không thể tải luồng âm thanh YouTube từ server. Đã chuyển sang chế độ tham chiếu.',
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
