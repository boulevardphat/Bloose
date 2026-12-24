import crypto from 'node:crypto';
import type { IncomingMessage, ServerResponse } from 'node:http';

const SPOTIFY_TOKEN_URL = 'https://accounts.spotify.com/api/token';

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

function verifyStatelessState(
  state: string | undefined,
  nonce: string | undefined,
  secret: string,
): { ok: true } | { ok: false; reason: string } {
  if (!state) return { ok: false, reason: 'Thiếu tham số state từ Spotify.' };
  if (!nonce) {
    return {
      ok: false,
      reason:
        'Thiếu cookie oauth_state_nonce (trình duyệt có thể đang chặn cookie bên thứ ba hoặc ẩn danh). Hãy thử cho phép cookie hoặc dùng trình duyệt thường.',
    };
  }
  const parts = state.split('.');
  if (parts.length !== 3) return { ok: false, reason: 'Định dạng state OAuth không hợp lệ.' };
  const [nonceHash, expStr, sig] = parts;
  const exp = Number.parseInt(expStr, 10);
  if (!Number.isFinite(exp) || exp <= Date.now()) {
    return { ok: false, reason: 'Phiên xác thực OAuth đã hết hạn (quá 10 phút). Hãy thử lại.' };
  }

  const expectedSig = crypto
    .createHmac('sha256', secret)
    .update(`${nonceHash}.${expStr}`, 'utf8')
    .digest('base64url');
  const sigBuf = Buffer.from(sig, 'utf8');
  const expSigBuf = Buffer.from(expectedSig, 'utf8');
  if (sigBuf.length !== expSigBuf.length || !crypto.timingSafeEqual(sigBuf, expSigBuf)) {
    return { ok: false, reason: 'Chữ ký state OAuth không khớp (kiểm tra SPOTIFY_CLIENT_SECRET).' };
  }

  const actualNonceHash = crypto.createHash('sha256').update(nonce, 'utf8').digest('hex');
  const aBuf = Buffer.from(actualNonceHash, 'utf8');
  const eBuf = Buffer.from(nonceHash, 'utf8');
  if (aBuf.length !== eBuf.length || !crypto.timingSafeEqual(aBuf, eBuf)) {
    return { ok: false, reason: 'Cookie phiên OAuth không khớp với yêu cầu đăng nhập hiện tại.' };
  }
  return { ok: true };
}

function encryptSession(payload: object, secret: string): string {
  const key = crypto.createHash('sha256').update(`jacklab-spotify:${secret}`, 'utf8').digest();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const plain = Buffer.from(JSON.stringify(payload), 'utf8');
  const encrypted = Buffer.concat([cipher.update(plain), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `${iv.toString('base64url')}.${tag.toString('base64url')}.${encrypted.toString('base64url')}`;
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function renderCallbackHtml(success: boolean, errorMessage?: string): string {
  const safeError = errorMessage?.slice(0, 300) || 'Đăng nhập Spotify thất bại.';
  const payload = success
    ? { type: 'OAUTH_AUTH_SUCCESS' }
    : { type: 'OAUTH_AUTH_ERROR', error: safeError };
  const safeJson = JSON.stringify(payload).replace(/</g, '\\u003c');
  const statusText = success
    ? 'Đăng nhập Spotify thành công. Cửa sổ này sẽ tự đóng.'
    : `Đăng nhập Spotify thất bại: ${escapeHtml(safeError)}`;
  const fallbackScript = success
    ? `window.location.href = '/';`
    : `/* keep error visible when window.opener is unavailable */`;

  return `<!doctype html>
<html lang="vi">
  <head><meta charset="utf-8" /><title>Spotify OAuth</title></head>
  <body style="background:#0A0C0F;color:#ECEFF4;font-family:system-ui,sans-serif;padding:24px;line-height:1.5;">
    <script>
      (function () {
        var msg = ${safeJson};
        if (window.opener) {
          window.opener.postMessage(msg, window.location.origin);
          window.close();
        } else {
          ${fallbackScript}
        }
      })();
    </script>
    <p>${statusText}</p>
    ${success ? '' : '<p><a href="/" style="color:#E5A93B;">Quay lại JackLab 3.5</a></p>'}
  </body>
</html>`;
}

export default async function handler(req: IncomingMessage, res: ServerResponse): Promise<void> {
  const baseUrl = getBaseUrl(req);
  const redirectUri = `${baseUrl}/auth/callback`;
  const reqUrl = new URL(req.url ?? '/', baseUrl);
  const error = reqUrl.searchParams.get('error') ?? undefined;
  const code = reqUrl.searchParams.get('code') ?? undefined;
  const state = reqUrl.searchParams.get('state') ?? undefined;
  const cookies = parseCookies(req.headers.cookie);
  const nonce = cookies['oauth_state_nonce'];

  const clearNonce = 'oauth_state_nonce=; HttpOnly; Secure; SameSite=None; Path=/; Max-Age=0';
  const clientId = process.env['SPOTIFY_CLIENT_ID']?.trim();
  const clientSecret = process.env['SPOTIFY_CLIENT_SECRET']?.trim();

  if (!clientId || !clientSecret) {
    res.statusCode = 500;
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.setHeader('Set-Cookie', clearNonce);
    res.end(renderCallbackHtml(false, 'Thiếu cấu hình SPOTIFY_CLIENT_ID / SECRET trên Vercel.'));
    return;
  }

  if (error) {
    res.statusCode = 400;
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.setHeader('Set-Cookie', clearNonce);
    res.end(renderCallbackHtml(false, `Spotify từ chối đăng nhập: ${error}`));
    return;
  }

  if (!code) {
    res.statusCode = 400;
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.setHeader('Set-Cookie', clearNonce);
    res.end(renderCallbackHtml(false, 'Spotify không trả về mã xác thực (code).'));
    return;
  }

  const stateCheck = verifyStatelessState(state, nonce, clientSecret);
  if (!stateCheck.ok) {
    res.statusCode = 400;
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.setHeader('Set-Cookie', clearNonce);
    res.end(renderCallbackHtml(false, stateCheck.reason));
    return;
  }

  try {
    const basicAuth = Buffer.from(`${clientId}:${clientSecret}`).toString('base64');
    const tokenResp = await fetch(SPOTIFY_TOKEN_URL, {
      method: 'POST',
      headers: {
        Authorization: `Basic ${basicAuth}`,
        Accept: 'application/json',
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: new URLSearchParams({
        grant_type: 'authorization_code',
        code,
        redirect_uri: redirectUri,
      }),
    });

    const rawText = await tokenResp.text();
    let tokenData: {
      access_token?: string;
      refresh_token?: string;
      expires_in?: number;
      error?: string;
      error_description?: string;
    } = {};
    try {
      tokenData = JSON.parse(rawText) as typeof tokenData;
    } catch {
      // Non-JSON response from Spotify
    }

    if (!tokenResp.ok || !tokenData.access_token) {
      const detail =
        tokenData.error_description ||
        tokenData.error ||
        rawText.slice(0, 160).trim() ||
        `HTTP ${tokenResp.status}`;
      res.statusCode = 400;
      res.setHeader('Content-Type', 'text/html; charset=utf-8');
      res.setHeader('Set-Cookie', clearNonce);
      res.end(
        renderCallbackHtml(
          false,
          `Spotify không đổi được token (${detail}). Redirect URI đã gửi: ${redirectUri}`,
        ),
      );
      return;
    }

    let user: { id: string; displayName: string; product?: string } | undefined;
    try {
      const meResp = await fetch('https://api.spotify.com/v1/me', {
        headers: {
          Authorization: `Bearer ${tokenData.access_token}`,
          Accept: 'application/json',
        },
      });
      if (meResp.ok) {
        const me = (await meResp.json()) as { id: string; display_name?: string; product?: string };
        user = { id: me.id, displayName: me.display_name || me.id, product: me.product };
      } else if (meResp.status === 403) {
        res.statusCode = 403;
        res.setHeader('Content-Type', 'text/html; charset=utf-8');
        res.setHeader('Set-Cookie', clearNonce);
        res.end(
          renderCallbackHtml(
            false,
            'Tài khoản Spotify chưa được thêm vào User Management trên Spotify Developer Dashboard (chế độ Development).',
          ),
        );
        return;
      }
    } catch {
      // Best-effort profile lookup
    }

    const encrypted = encryptSession(
      {
        accessToken: tokenData.access_token,
        refreshToken: tokenData.refresh_token,
        tokenExpiresAt: Date.now() + (tokenData.expires_in ?? 3600) * 1000,
        user,
      },
      clientSecret,
    );

    res.statusCode = 200;
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.setHeader('Set-Cookie', [
      clearNonce,
      `oauth_session=${encrypted}; HttpOnly; Secure; SameSite=None; Path=/; Max-Age=604800`,
    ]);
    res.end(renderCallbackHtml(true));
  } catch (err) {
    const reason = err instanceof Error ? err.message : 'Lỗi kết nối Spotify';
    res.statusCode = 500;
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.setHeader('Set-Cookie', clearNonce);
    res.end(renderCallbackHtml(false, `Không thể đổi mã xác thực với Spotify: ${reason}`));
  }
}
