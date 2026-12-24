import type { IncomingMessage, ServerResponse } from 'node:http';

const ALLOWED_YT_HOSTS = new Set([
  'youtube.com',
  'www.youtube.com',
  'm.youtube.com',
  'music.youtube.com',
  'youtu.be',
]);
const VIDEO_ID_REGEX = /^[a-zA-Z0-9_-]{11}$/;
const MAX_VERCEL_AUDIO_BYTES = 4 * 1024 * 1024; // Stay safely under Vercel's 4.5 MB payload cap
const FETCH_TIMEOUT_MS = 8000;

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

function sendJson(res: ServerResponse, status: number, body: unknown): void {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.end(JSON.stringify(body));
}

export default async function handler(req: IncomingMessage, res: ServerResponse): Promise<void> {
  const reqUrl = new URL(req.url ?? '/', 'https://localhost');
  const rawUrl = reqUrl.searchParams.get('url') ?? '';
  const videoId = extractYouTubeVideoId(rawUrl);

  if (!videoId) {
    sendJson(res, 400, {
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
    // Metadata best effort
  }

  let audioAvailable = false;
  let fallbackReason: string | null = 'YouTube từ chối cấp luồng audio trực tiếp.';

  try {
    const playerResp = await fetchWithTimeout(
      'https://www.youtube.com/youtubei/v1/player?prettyPrint=false',
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'User-Agent':
            'com.google.android.apps.youtube.vr.oculus/1.60.19 (Linux; U; Android 12L; eureka-user Build/SQ3A.220605.009.A1) gzip',
          Accept: 'application/json',
        },
        body: JSON.stringify({
          videoId,
          context: {
            client: {
              clientName: 'ANDROID_VR',
              clientVersion: '1.60.19',
              androidSdkVersion: 32,
              hl: 'en',
              gl: 'US',
            },
          },
          contentCheckOk: true,
          racyCheckOk: true,
        }),
      },
      FETCH_TIMEOUT_MS,
    );

    if (playerResp.ok) {
      const data = (await playerResp.json()) as {
        playabilityStatus?: { status?: string; reason?: string };
        streamingData?: {
          adaptiveFormats?: Array<{ url?: string; mimeType?: string; contentLength?: string }>;
        };
      };

      if (data.playabilityStatus?.status === 'OK') {
        const usable = (data.streamingData?.adaptiveFormats ?? []).filter((f) => {
          const len = f.contentLength ? Number.parseInt(f.contentLength, 10) : 0;
          return (
            typeof f.url === 'string' &&
            typeof f.mimeType === 'string' &&
            f.mimeType.startsWith('audio/') &&
            isAllowedMediaHost(f.url) &&
            len > 0 &&
            len <= MAX_VERCEL_AUDIO_BYTES
          );
        });

        if (usable.length > 0) {
          audioAvailable = true;
          fallbackReason = null;
        } else {
          fallbackReason =
            'Video dài hoặc dung lượng luồng audio vượt giới hạn 4 MB của Vercel Serverless. Hãy nghe tham chiếu bên dưới hoặc chọn file nội bộ để chạy DSP đầy đủ.';
        }
      } else {
        fallbackReason = data.playabilityStatus?.reason ?? 'Video bị hạn chế phát luồng trực tiếp.';
      }
    } else {
      fallbackReason = `YouTube trả mã HTTP ${playerResp.status}.`;
    }
  } catch {
    fallbackReason = 'Hết thời gian kết nối khi hỏi luồng audio từ YouTube.';
  }

  sendJson(res, 200, {
    ok: true,
    videoId,
    title,
    author,
    thumbnailUrl,
    watchUrl,
    embedUrl,
    audioAvailable,
    audioProxyUrl: audioAvailable ? `/api/youtube-audio?v=${encodeURIComponent(videoId)}` : null,
    downloadUrl: audioAvailable
      ? `/api/youtube-audio?v=${encodeURIComponent(videoId)}&download=1`
      : null,
    fallbackReason,
  });
}
