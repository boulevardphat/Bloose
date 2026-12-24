import type { IncomingMessage, ServerResponse } from 'node:http';

const VIDEO_ID_REGEX = /^[a-zA-Z0-9_-]{11}$/;
const MAX_VERCEL_AUDIO_BYTES = 4 * 1024 * 1024;
const FETCH_TIMEOUT_MS = 10000;

function isAllowedMediaHost(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    return parsed.protocol === 'https:' && parsed.hostname.toLowerCase().endsWith('.googlevideo.com');
  } catch {
    return false;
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
  const videoId = (reqUrl.searchParams.get('v') ?? '').trim();
  const fmtParam = reqUrl.searchParams.get('format');
  const preferredFormat: 'auto' | 'webm' | 'mp4' =
    fmtParam === 'webm' ? 'webm' : fmtParam === 'mp4' ? 'mp4' : 'auto';
  const isDownload = reqUrl.searchParams.get('download') === '1';

  if (!VIDEO_ID_REGEX.test(videoId)) {
    sendJson(res, 400, { ok: false, error: 'Mã video YouTube không hợp lệ.' });
    return;
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);

  try {
    const playerResp = await fetch('https://www.youtube.com/youtubei/v1/player?prettyPrint=false', {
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
      signal: controller.signal,
    });

    if (!playerResp.ok) {
      clearTimeout(timeout);
      sendJson(res, 422, { ok: false, fallbackToEmbed: true, error: `YouTube trả mã ${playerResp.status}.` });
      return;
    }

    const data = (await playerResp.json()) as {
      playabilityStatus?: { status?: string; reason?: string };
      streamingData?: {
        adaptiveFormats?: Array<{ url?: string; mimeType?: string; bitrate?: number; contentLength?: string }>;
      };
    };

    if (data.playabilityStatus?.status !== 'OK') {
      clearTimeout(timeout);
      sendJson(res, 422, {
        ok: false,
        fallbackToEmbed: true,
        error: data.playabilityStatus?.reason ?? 'Video không cho phép trích xuất luồng âm thanh.',
      });
      return;
    }

    const candidates = (data.streamingData?.adaptiveFormats ?? [])
      .filter((f): f is { url: string; mimeType: string; bitrate?: number; contentLength?: string } => {
        const len = f.contentLength ? Number.parseInt(f.contentLength, 10) : 0;
        return (
          typeof f.url === 'string' &&
          typeof f.mimeType === 'string' &&
          f.mimeType.startsWith('audio/') &&
          isAllowedMediaHost(f.url) &&
          len > 0 &&
          len <= MAX_VERCEL_AUDIO_BYTES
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
      .sort((a, b) => {
        if (preferredFormat === 'mp4' && a.ext !== b.ext) return a.ext === 'm4a' ? -1 : 1;
        if (preferredFormat !== 'mp4' && a.ext !== b.ext) return a.ext === 'webm' ? -1 : 1;
        return b.bitrate - a.bitrate;
      });

    if (candidates.length === 0) {
      clearTimeout(timeout);
      sendJson(res, 422, {
        ok: false,
        fallbackToEmbed: true,
        error: 'Luồng âm thanh vượt giới hạn 4 MB của Vercel Serverless.',
      });
      return;
    }

    const chosen = candidates[0];
    const upstream = await fetch(chosen.url, {
      headers: {
        'User-Agent': 'com.google.android.apps.youtube.vr.oculus/1.60.19',
        Range: `bytes=0-${MAX_VERCEL_AUDIO_BYTES - 1}`,
      },
      signal: controller.signal,
    });

    if (!upstream.ok && upstream.status !== 206) {
      clearTimeout(timeout);
      sendJson(res, 422, { ok: false, fallbackToEmbed: true, error: `Media stream trả mã ${upstream.status}.` });
      return;
    }

    const arrayBuf = await upstream.arrayBuffer();
    clearTimeout(timeout);

    res.statusCode = 200;
    res.setHeader('Content-Type', chosen.mimeType);
    res.setHeader('Content-Length', String(arrayBuf.byteLength));
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    if (isDownload) {
      res.setHeader('Content-Disposition', `attachment; filename="jacklab-${videoId}.${chosen.ext}"`);
    }
    res.end(Buffer.from(arrayBuf));
  } catch {
    clearTimeout(timeout);
    if (!res.headersSent) {
      sendJson(res, 422, {
        ok: false,
        fallbackToEmbed: true,
        error: 'Không thể tải luồng âm thanh YouTube.',
      });
    } else {
      res.end();
    }
  }
}
