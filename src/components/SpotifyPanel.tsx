import React, { useCallback, useEffect, useRef, useState } from 'react';
import { LogOut, Pause, Play, Radio, Search } from 'lucide-react';
import { isTrustedOAuthOrigin } from '../lib/oauthOrigin';

interface SpotifyUser {
  id: string;
  displayName: string;
  email?: string;
  product?: string;
  imageUrl?: string;
}

interface SpotifyTrackItem {
  id: string;
  uri: string;
  name: string;
  artist: string;
  album: string;
  durationMs: number;
  imageUrl: string | null;
  previewUrl: string | null;
}

interface SpotifyPlayerInstance {
  connect: () => Promise<boolean>;
  disconnect: () => void;
  togglePlay: () => Promise<void>;
  addListener: (event: string, cb: (payload: unknown) => void) => void;
}

declare global {
  interface Window {
    Spotify?: {
      Player: new (options: {
        name: string;
        getOAuthToken: (cb: (token: string) => void) => void;
        volume?: number;
      }) => SpotifyPlayerInstance;
    };
    onSpotifyWebPlaybackSDKReady?: () => void;
  }
}

interface SpotifyPanelProps {
  isLiveCaptureActive: boolean;
  onStartLiveCapture: () => void;
  onStopLiveCapture: () => void;
}

function formatMs(ms: number): string {
  const s = Math.floor(ms / 1000);
  return `${Math.floor(s / 60)}:${(s % 60).toString().padStart(2, '0')}`;
}

export const SpotifyPanel: React.FC<SpotifyPanelProps> = ({
  isLiveCaptureActive,
  onStartLiveCapture,
  onStopLiveCapture,
}) => {
  const [configured, setConfigured] = useState<boolean>(false);
  const [statusLoading, setStatusLoading] = useState<boolean>(true);
  const [statusError, setStatusError] = useState<string | null>(null);
  const [missingFlags, setMissingFlags] = useState<{ id: boolean; secret: boolean }>({
    id: false,
    secret: false,
  });
  const [serverRedirectUri, setServerRedirectUri] = useState<string | null>(null);
  const [connected, setConnected] = useState<boolean>(false);
  const [user, setUser] = useState<SpotifyUser | null>(null);
  const [connecting, setConnecting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const [searching, setSearching] = useState(false);
  const [tracks, setTracks] = useState<SpotifyTrackItem[]>([]);
  const [deviceId, setDeviceId] = useState<string | null>(null);
  const [sdkReady, setSdkReady] = useState(false);
  const [sdkPaused, setSdkPaused] = useState(true);
  const [nowPlaying, setNowPlaying] = useState<string | null>(null);

  const popupRef = useRef<Window | null>(null);
  const pollTimerRef = useRef<number | null>(null);
  const playerRef = useRef<SpotifyPlayerInstance | null>(null);

  const stopPolling = () => {
    if (pollTimerRef.current !== null) {
      window.clearInterval(pollTimerRef.current);
      pollTimerRef.current = null;
    }
  };

  const fetchAuthStatus = useCallback(async () => {
    setStatusLoading(true);
    setStatusError(null);
    try {
      const res = await fetch('/api/auth/status', { credentials: 'include' });
      const contentType = res.headers.get('content-type') ?? '';
      if (!res.ok) {
        setConfigured(false);
        setConnected(false);
        setStatusError(`API /api/auth/status trả lỗi HTTP ${res.status}. Kiểm tra Vercel Function logs.`);
        return;
      }
      if (!contentType.includes('application/json')) {
        setConfigured(false);
        setConnected(false);
        setStatusError('API /api/auth/status không trả về JSON (route /api có thể chưa được deploy).');
        return;
      }
      const data = (await res.json()) as {
        configured: boolean;
        missingClientId?: boolean;
        missingClientSecret?: boolean;
        redirectUri?: string;
        connected: boolean;
        user: SpotifyUser | null;
      };
      setConfigured(data.configured);
      setConnected(data.connected);
      setUser(data.user);
      setMissingFlags({
        id: Boolean(data.missingClientId),
        secret: Boolean(data.missingClientSecret),
      });
      if (data.redirectUri) setServerRedirectUri(data.redirectUri);
    } catch {
      setConfigured(false);
      setConnected(false);
      setStatusError('Không thể gọi /api/auth/status từ trình duyệt.');
    } finally {
      setStatusLoading(false);
    }
  }, []);

  useEffect(() => {
    void fetchAuthStatus();
  }, [fetchAuthStatus]);

  // Same-origin OAuth popup message listener
  useEffect(() => {
    const handleMessage = (event: MessageEvent) => {
      if (!isTrustedOAuthOrigin(event.origin)) return;
      if (!popupRef.current || event.source !== popupRef.current) return;
      if (event.data?.type === 'OAUTH_AUTH_SUCCESS') {
        stopPolling();
        popupRef.current = null;
        setConnecting(false);
        setError(null);
        void fetchAuthStatus();
      } else if (event.data?.type === 'OAUTH_AUTH_ERROR') {
        stopPolling();
        popupRef.current = null;
        setConnecting(false);
        setError(event.data.error || 'Đăng nhập Spotify thất bại.');
      }
    };
    window.addEventListener('message', handleMessage);
    return () => {
      window.removeEventListener('message', handleMessage);
      stopPolling();
    };
  }, [fetchAuthStatus]);

  // Initialize Spotify Web Playback SDK when connected
  useEffect(() => {
    if (!connected) {
      if (playerRef.current) {
        playerRef.current.disconnect();
        playerRef.current = null;
      }
      setDeviceId(null);
      setSdkReady(false);
      return;
    }

    const initPlayer = () => {
      if (!window.Spotify || playerRef.current) return;
      const player = new window.Spotify.Player({
        name: 'JackLab 3.5 DSP Player',
        volume: 0.8,
        getOAuthToken: (cb) => {
          void (async () => {
            try {
              const res = await fetch('/api/spotify/token', { credentials: 'include' });
              if (!res.ok) return;
              const data = (await res.json()) as { accessToken?: string };
              if (data.accessToken) cb(data.accessToken);
            } catch {
              // ignore transient token error
            }
          })();
        },
      });

      player.addListener('ready', (payload) => {
        const p = payload as { device_id?: string };
        if (p.device_id) {
          setDeviceId(p.device_id);
          setSdkReady(true);
        }
      });

      player.addListener('not_ready', () => {
        setSdkReady(false);
      });

      player.addListener('player_state_changed', (payload) => {
        const st = payload as {
          paused?: boolean;
          track_window?: { current_track?: { name?: string; artists?: Array<{ name?: string }> } };
        } | null;
        if (!st) return;
        setSdkPaused(Boolean(st.paused));
        const cur = st.track_window?.current_track;
        if (cur?.name) {
          const artists = (cur.artists ?? []).map((a) => a.name).filter(Boolean).join(', ');
          setNowPlaying(artists ? `${cur.name} — ${artists}` : cur.name);
        }
      });

      player.addListener('account_error', () => {
        setError('Spotify Web Playback SDK yêu cầu tài khoản Spotify Premium để phát đầy đủ.');
      });

      playerRef.current = player;
      void player.connect();
    };

    if (window.Spotify) {
      initPlayer();
      return;
    }

    window.onSpotifyWebPlaybackSDKReady = initPlayer;
    if (!document.getElementById('spotify-sdk-script')) {
      const script = document.createElement('script');
      script.id = 'spotify-sdk-script';
      script.src = 'https://sdk.scdn.co/spotify-player.js';
      script.async = true;
      document.body.appendChild(script);
    }
  }, [connected]);

  const handleConnect = async () => {
    setError(null);
    setConnecting(true);
    try {
      const res = await fetch('/api/auth/url', { credentials: 'include' });
      const contentType = res.headers.get('content-type') ?? '';
      if (!contentType.includes('application/json')) {
        setConnecting(false);
        setError(`API /api/auth/url trả lỗi HTTP ${res.status} (không phải JSON).`);
        return;
      }
      const data = (await res.json()) as { url?: string; redirectUri?: string; error?: string };
      if (data.redirectUri) setServerRedirectUri(data.redirectUri);
      if (!res.ok || !data.url) {
        setConnecting(false);
        setError(data.error || `Chưa lấy được đường dẫn đăng nhập Spotify (HTTP ${res.status}).`);
        return;
      }

      const popup = window.open(data.url, 'spotify_oauth_popup', 'width=560,height=720');
      if (!popup) {
        setConnecting(false);
        setError('Trình duyệt đang chặn popup. Vui lòng cho phép popup để đăng nhập Spotify.');
        return;
      }

      popupRef.current = popup;
      stopPolling();
      pollTimerRef.current = window.setInterval(() => {
        if (!popup.closed) return;
        stopPolling();
        popupRef.current = null;
        setConnecting(false);
        void fetchAuthStatus();
      }, 500);
    } catch {
      setConnecting(false);
      setError('Không kết nối được server xác thực Spotify.');
    }
  };

  const handleLogout = async () => {
    setError(null);
    try {
      await fetch('/api/auth/logout', { method: 'POST', credentials: 'include' });
    } catch {
      // ignore
    }
    if (playerRef.current) {
      playerRef.current.disconnect();
      playerRef.current = null;
    }
    setConnected(false);
    setUser(null);
    setTracks([]);
    setNowPlaying(null);
    setDeviceId(null);
    setSdkReady(false);
  };

  const handleSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = query.trim();
    if (!cleaned) return;
    setError(null);
    setSearching(true);
    try {
      const res = await fetch(`/api/spotify/search?q=${encodeURIComponent(cleaned)}`, {
        credentials: 'include',
      });
      const data = (await res.json()) as { tracks?: SpotifyTrackItem[]; error?: string };
      if (!res.ok) {
        setError(data.error || 'Không tìm thấy bài hát.');
        return;
      }
      setTracks(data.tracks ?? []);
    } catch {
      setError('Lỗi kết nối khi tìm kiếm trên Spotify.');
    } finally {
      setSearching(false);
    }
  };

  const handlePlayTrack = async (track: SpotifyTrackItem) => {
    setError(null);
    if (!deviceId) {
      setError('Trình phát Spotify Web SDK chưa sẵn sàng (yêu cầu tài khoản Spotify Premium).');
      return;
    }
    try {
      const res = await fetch('/api/spotify/play', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ deviceId, uri: track.uri }),
      });
      if (!res.ok) {
        const data = (await res.json()) as { error?: string };
        setError(data.error || 'Không phát được bài hát trên Spotify.');
        return;
      }
      setNowPlaying(`${track.name} — ${track.artist}`);
      setSdkPaused(false);
    } catch {
      setError('Không gửi được lệnh phát tới Spotify.');
    }
  };

  const callbackUrl =
    serverRedirectUri ??
    (typeof window !== 'undefined' ? `${window.location.origin}/auth/callback` : '/auth/callback');

  return (
    <section
      id="spotify"
      className="bg-[#111419] border border-[#262C36] p-4 flex flex-col gap-3"
      aria-label="Tích hợp Spotify Developer và thu âm thanh Tab"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-col gap-0.5 min-w-0">
          <h2 className="font-display text-sm font-semibold tracking-wide text-[#ECEFF4]">
            Spotify Developer · Live Tab DSP
          </h2>
          <p className="text-xs text-[#9BA5B4]">
            Nhạc Spotify (và YouTube DRM) được trình duyệt khóa đọc trực tiếp; dùng{' '}
            <strong className="text-[#ECEFF4]">Thu âm thanh Tab</strong> để đưa thẳng âm thanh đang phát vào ma trận DSP 2×2.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={isLiveCaptureActive ? onStopLiveCapture : onStartLiveCapture}
            className={`inline-flex items-center gap-2 px-3 py-1.5 text-xs font-mono font-semibold border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              isLiveCaptureActive
                ? 'bg-[#EF4444] border-[#EF4444] text-white'
                : 'bg-[#1D180F] border-[#E5A93B] text-[#E5A93B] hover:bg-[#E5A93B] hover:text-[#0A0C0F]'
            }`}
          >
            <Radio className="w-3.5 h-3.5" strokeWidth={1.75} />
            {isLiveCaptureActive ? 'Dừng thu Tab DSP' : 'Thu âm thanh Tab · Live DSP'}
          </button>

          {connected ? (
            <button
              type="button"
              onClick={handleLogout}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-mono border border-[#37404E] text-[#CBD5E1] hover:border-[#EF4444] hover:text-[#EF4444] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5" />
              Đăng xuất ({user?.displayName || 'Spotify'})
            </button>
          ) : (
            <button
              type="button"
              onClick={handleConnect}
              disabled={connecting || statusLoading || !configured}
              className="px-3.5 py-1.5 text-xs font-mono font-semibold bg-[#1DB954] text-[#0A0C0F] hover:bg-[#22D360] transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
            >
              {connecting
                ? 'Đang kết nối...'
                : statusLoading
                  ? 'Đang kiểm tra...'
                  : 'Đăng nhập Spotify'}
            </button>
          )}
        </div>
      </div>

      {statusError && !connected && (
        <div
          role="alert"
          className="px-3 py-2 bg-[#1D1214] border border-[#5C262C] text-xs font-mono text-[#FCA5A5] flex flex-wrap items-center justify-between gap-2"
        >
          <span>{statusError}</span>
          <button
            type="button"
            onClick={() => void fetchAuthStatus()}
            className="px-2 py-0.5 border border-[#7F343C] text-[#FCA5A5] hover:border-[#FCA5A5] cursor-pointer whitespace-nowrap"
          >
            Thử lại
          </button>
        </div>
      )}

      {!statusLoading && !statusError && !configured && !connected && (
        <div className="bg-[#0A0C0F] border border-[#202630] px-3 py-2.5 text-xs font-mono text-[#9BA5B4] leading-relaxed">
          Server chưa đọc được biến môi trường Spotify
          {missingFlags.id || missingFlags.secret ? (
            <>
              {' '}
              (đang thiếu:{' '}
              <span className="text-[#FCA5A5]">
                {[
                  missingFlags.id ? 'SPOTIFY_CLIENT_ID' : null,
                  missingFlags.secret ? 'SPOTIFY_CLIENT_SECRET' : null,
                ]
                  .filter(Boolean)
                  .join(', ')}
              </span>
              )
            </>
          ) : null}
          . Trên Vercel, hãy kiểm tra cả hai biến đã bật cho <strong className="text-[#ECEFF4]">Production</strong> (và Preview nếu dùng link nhánh) rồi nhấn <strong className="text-[#E5A93B]">Redeploy</strong>. Redirect URI cần khớp chính xác:{' '}
          <span className="text-[#38BDF8] select-all break-all">{callbackUrl}</span>
        </div>
      )}

      {!statusLoading && !statusError && configured && !connected && (
        <div className="bg-[#0A0C0F] border border-[#202630] px-3 py-2 text-[11px] font-mono text-[#7C8798] leading-relaxed">
          Redirect URI đang gửi cho Spotify:{' '}
          <span className="text-[#38BDF8] select-all break-all">{callbackUrl}</span>
          {' · '}Ở chế độ Development, nhớ thêm email tài khoản Spotify vào mục{' '}
          <span className="text-[#CBD5E1]">User Management</span> trên Spotify Developer Dashboard.
        </div>
      )}

      {error && (
        <div
          role="alert"
          className="px-3 py-2 bg-[#1D1214] border border-[#5C262C] text-xs font-mono text-[#FCA5A5]"
        >
          {error}
        </div>
      )}

      {connected && (
        <div className="flex flex-col gap-3 pt-2 border-t border-[#202630]">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-mono text-[#9BA5B4]">
            <span>
              Tài khoản: <strong className="text-[#ECEFF4]">{user?.displayName}</strong>
              {user?.product ? ` · ${user.product.toUpperCase()}` : ''}
              {' · '}
              {sdkReady ? 'Trình phát SDK sẵn sàng' : 'Đang khởi tạo Web Playback SDK...'}
            </span>
            {nowPlaying && (
              <div className="flex items-center gap-2">
                <span className="text-[#E5A93B] truncate max-w-[260px]">{nowPlaying}</span>
                <button
                  type="button"
                  onClick={() => void playerRef.current?.togglePlay()}
                  className="inline-flex items-center gap-1 px-2 py-1 border border-[#37404E] text-[#ECEFF4] hover:border-[#E5A93B] cursor-pointer"
                >
                  {sdkPaused ? <Play className="w-3 h-3" /> : <Pause className="w-3 h-3" />}
                  {sdkPaused ? 'Phát' : 'Dừng'}
                </button>
              </div>
            )}
          </div>

          <form onSubmit={handleSearch} className="flex items-stretch">
            <div className="relative flex-1 min-w-0">
              <Search className="w-3.5 h-3.5 text-[#7C8798] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Tìm bài hát trên Spotify để phát qua trình phát này..."
                className="w-full bg-[#0A0C0F] border border-[#262C36] border-r-0 pl-9 pr-3 py-2 text-xs font-mono text-[#ECEFF4] placeholder:text-[#6B7686] focus:border-[#E5A93B] focus:outline-none"
              />
            </div>
            <button
              type="submit"
              disabled={searching || !query.trim()}
              className="px-4 py-2 text-xs font-mono font-semibold bg-[#222833] border border-[#37404E] text-[#ECEFF4] hover:border-[#E5A93B] hover:text-[#E5A93B] transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-45"
            >
              {searching ? 'Đang tìm...' : 'Tìm'}
            </button>
          </form>

          {tracks.length > 0 && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-1.5 max-h-[220px] overflow-y-auto">
              {tracks.map((track) => (
                <button
                  key={track.id}
                  type="button"
                  onClick={() => void handlePlayTrack(track)}
                  className="text-left flex items-center justify-between gap-3 px-3 py-2 bg-[#0D1014] border border-[#202630] hover:border-[#E5A93B] transition-colors cursor-pointer"
                >
                  <div className="min-w-0">
                    <div className="text-xs font-medium text-[#ECEFF4] truncate">{track.name}</div>
                    <div className="text-[11px] font-mono text-[#7C8798] truncate">
                      {track.artist}
                    </div>
                  </div>
                  <span className="text-[11px] font-mono tabular-nums text-[#9BA5B4] shrink-0">
                    {formatMs(track.durationMs)}
                  </span>
                </button>
              ))}
            </div>
          )}
        </div>
      )}
    </section>
  );
};
