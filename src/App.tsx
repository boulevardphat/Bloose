/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Download } from 'lucide-react';
import { DspControlDeck } from './components/DspControlDeck';
import { EquivalentCircuit } from './components/EquivalentCircuit';
import { JackStage } from './components/JackStage';
import { OscilloscopeTray } from './components/OscilloscopeTray';
import { ReferenceSection } from './components/ReferenceSection';
import { SourceToolbar } from './components/SourceToolbar';
import { SpotifyPanel } from './components/SpotifyPanel';
import { DEMO_TRACKS, generateDemoBuffer } from './lib/demoSignals';
import { audioEngine } from './lib/jackAudioEngine';
import { FAULT_PRESETS, deriveSimulationFromDepth } from './lib/presets';
import { renderProcessedWav } from './lib/wavExport';
import { buildYouTubeEmbedUrl, extractYouTubeVideoId } from './lib/youtube';
import type {
  AudioSourceInfo,
  BypassMode,
  ConnectorType,
  DemoTrackId,
  DspMatrixParams,
  FaultPreset,
  FaultPresetId,
  PoleContacts,
  SavedCustomPreset,
  WiringStandard,
} from './types/audio';

const STORAGE_KEY_PRESETS = 'jacklab35_custom_presets_v1';

function loadSavedPresets(): SavedCustomPreset[] {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY_PRESETS);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    return Array.isArray(parsed) ? (parsed as SavedCustomPreset[]) : [];
  } catch {
    return [];
  }
}

export default function App() {
  const initialPreset = FAULT_PRESETS[0];

  const [connector, setConnector] = useState<ConnectorType>(initialPreset.connector);
  const [wiring, setWiring] = useState<WiringStandard>(initialPreset.wiring);
  const [depth, setDepth] = useState<number>(initialPreset.depth);
  const [contacts, setContacts] = useState<PoleContacts>(initialPreset.contacts);
  const [circuitMode, setCircuitMode] = useState<FaultPreset['circuitMode']>(
    initialPreset.circuitMode,
  );
  const [stageLabelVi, setStageLabelVi] = useState<string>('Cắm kín · Tiếp xúc chuẩn');
  const [stageLabelEn, setStageLabelEn] = useState<string>('Fully Seated · Nominal');
  const [activePresetId, setActivePresetId] = useState<FaultPresetId>(initialPreset.id);
  const [snapMode, setSnapMode] = useState<boolean>(true);
  const [params, setParams] = useState<DspMatrixParams>(initialPreset.params);
  const [bypassMode, setBypassMode] = useState<BypassMode>('B');
  const [savedPresets, setSavedPresets] = useState<SavedCustomPreset[]>(() => loadSavedPresets());

  const [source, setSource] = useState<AudioSourceInfo>({
    kind: 'demo',
    demoId: 'vocal_backing',
    title: DEMO_TRACKS[0].titleVi,
    subtitle: 'Tín hiệu mẫu · Built-in Synth',
    duration: DEMO_TRACKS[0].durationSec,
    sampleRate: 48000,
    channels: 2,
  });
  const [isPlaying, setIsPlaying] = useState(false);
  const [isLiveCaptureActive, setIsLiveCaptureActive] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [volume, setVolume] = useState(0.8);
  const [isLoadingSource, setIsLoadingSource] = useState(false);
  const [sourceError, setSourceError] = useState<string | null>(null);
  const [isExporting, setIsExporting] = useState(false);
  const [exportMessage, setExportMessage] = useState<string | null>(null);

  const demoLoadedRef = useRef(false);

  // Sync DSP params into Web Audio engine whenever they change
  useEffect(() => {
    audioEngine.updateDspParams(params);
  }, [params]);

  useEffect(() => {
    audioEngine.setBypassMode(bypassMode);
  }, [bypassMode]);

  useEffect(() => {
    audioEngine.setVolume(volume);
  }, [volume]);

  // Persist custom presets in localStorage
  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_KEY_PRESETS, JSON.stringify(savedPresets));
    } catch {
      // ignore storage quota errors
    }
  }, [savedPresets]);

  // Transport progress timer
  useEffect(() => {
    const id = window.setInterval(() => {
      if (audioEngine.getIsPlaying()) {
        setCurrentTime(audioEngine.getCurrentTime());
      }
    }, 120);
    return () => window.clearInterval(id);
  }, []);

  // Keyboard shortcut: Space toggles play/pause, B toggles A/B comparison
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)
      ) {
        return;
      }
      if (e.code === 'Space') {
        e.preventDefault();
        handleTogglePlay();
      } else if (e.key === 'b' || e.key === 'B') {
        setBypassMode((prev) => (prev === 'A' ? 'B' : 'A'));
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  });

  // Dispose audio engine on unmount
  useEffect(() => {
    return () => {
      audioEngine.dispose();
    };
  }, []);

  const ensureDemoLoaded = useCallback((demoId: DemoTrackId, autoPlay = false) => {
    const ctx = audioEngine.ensureContext();
    const buf = generateDemoBuffer(ctx, demoId);
    const meta = DEMO_TRACKS.find((t) => t.id === demoId) ?? DEMO_TRACKS[0];
    audioEngine.setBuffer(buf, autoPlay);
    demoLoadedRef.current = true;
    setSource({
      kind: 'demo',
      demoId,
      title: meta.titleVi,
      subtitle: 'Tín hiệu mẫu · Built-in Synth',
      duration: buf.duration,
      sampleRate: buf.sampleRate,
      channels: buf.numberOfChannels,
    });
    setCurrentTime(0);
    if (autoPlay) setIsPlaying(true);
  }, []);

  const handleTogglePlay = useCallback(() => {
    if (source.kind === 'youtube-embed') return;
    if (!audioEngine.getBuffer()) {
      ensureDemoLoaded(source.demoId ?? 'vocal_backing', true);
      return;
    }
    if (audioEngine.getIsPlaying()) {
      audioEngine.pause();
      setIsPlaying(false);
    } else {
      audioEngine.play();
      setIsPlaying(true);
    }
  }, [ensureDemoLoaded, source.demoId, source.kind]);

  const handleSelectDemo = useCallback(
    (id: DemoTrackId) => {
      setSourceError(null);
      ensureDemoLoaded(id, isPlaying || !demoLoadedRef.current);
      if (!isPlaying && demoLoadedRef.current) {
        audioEngine.play(0);
        setIsPlaying(true);
      }
    },
    [ensureDemoLoaded, isPlaying],
  );

  const handleUploadFile = useCallback(async (file: File) => {
    if (!file.type.startsWith('audio/') && !/\.(wav|mp3|flac|ogg|m4a)$/i.test(file.name)) {
      setSourceError('Định dạng file không hợp lệ. Hãy chọn tệp WAV, MP3, FLAC, OGG hoặc M4A.');
      return;
    }
    setSourceError(null);
    setIsLoadingSource(true);
    try {
      const ctx = audioEngine.ensureContext();
      const arrayBuf = await file.arrayBuffer();
      const decoded = await ctx.decodeAudioData(arrayBuf.slice(0));
      audioEngine.setBuffer(decoded, true);
      demoLoadedRef.current = true;
      setSource({
        kind: 'file',
        title: file.name,
        subtitle: 'File nội bộ · Local Audio',
        duration: decoded.duration,
        sampleRate: decoded.sampleRate,
        channels: decoded.numberOfChannels,
      });
      setCurrentTime(0);
      setIsPlaying(true);
    } catch {
      setSourceError('Không giải mã được tệp âm thanh này. Thử chuyển sang định dạng WAV hoặc MP3.');
    } finally {
      setIsLoadingSource(false);
    }
  }, []);

  const handleLoadYouTube = useCallback(async (rawUrl: string) => {
    setSourceError(null);
    const localVideoId = extractYouTubeVideoId(rawUrl);
    if (!localVideoId) {
      setSourceError(
        'Link YouTube không hợp lệ. Vui lòng dán URL dạng youtube.com/watch?v=... hoặc youtu.be/...',
      );
      return;
    }

    setIsLoadingSource(true);
    type YouTubeInfoPayload = {
      ok: boolean;
      error?: string;
      videoId?: string;
      title?: string;
      author?: string;
      embedUrl?: string;
      thumbnailUrl?: string;
      audioAvailable?: boolean;
      audioProxyUrl?: string | null;
      downloadUrl?: string | null;
      fallbackReason?: string | null;
    };

    const info: YouTubeInfoPayload | null = await (async () => {
      try {
        const infoRes = await fetch(`/api/youtube-info?url=${encodeURIComponent(rawUrl)}`);
        const contentType = infoRes.headers.get('content-type') ?? '';
        if (contentType.includes('application/json')) {
          return (await infoRes.json()) as YouTubeInfoPayload;
        }
        return null;
      } catch {
        return null;
      }
    })();

    try {
      if (info && !info.ok && info.error) {
        setSourceError(info.error);
        return;
      }

      const videoId = info?.videoId ?? localVideoId;
      let title = info?.title ?? `YouTube (${videoId})`;
      let author = info?.author ?? 'YouTube';
      const embedUrl = info?.embedUrl ?? buildYouTubeEmbedUrl(videoId);
      const downloadUrl =
        info?.downloadUrl ??
        (info?.audioAvailable ? `/api/youtube-audio?v=${encodeURIComponent(videoId)}&download=1` : null);
      const thumbnailUrl = info?.thumbnailUrl ?? `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`;

      // Attempt WebM/Opus first, then MP4/AAC for maximum browser decodeAudioData compatibility
      if (info?.audioAvailable && info.audioProxyUrl) {
        const candidateUrls = [
          `${info.audioProxyUrl}${info.audioProxyUrl.includes('?') ? '&' : '?'}format=webm`,
          `${info.audioProxyUrl}${info.audioProxyUrl.includes('?') ? '&' : '?'}format=mp4`,
        ];
        for (const streamUrl of candidateUrls) {
          try {
            const audioRes = await fetch(streamUrl);
            const audioType = audioRes.headers.get('content-type') ?? '';
            if (audioRes.ok && audioType.startsWith('audio/')) {
              const bytes = await audioRes.arrayBuffer();
              const ctx = audioEngine.ensureContext();
              const decoded = await ctx.decodeAudioData(bytes.slice(0));
              audioEngine.setBuffer(decoded, true);
              setIsLiveCaptureActive(false);
              demoLoadedRef.current = true;
              setSource({
                kind: 'youtube-stream',
                videoId,
                title,
                subtitle: `${author} · DSP trực tiếp`,
                duration: decoded.duration,
                sampleRate: decoded.sampleRate,
                channels: decoded.numberOfChannels,
                downloadUrl,
                thumbnailUrl,
              });
              setCurrentTime(0);
              setIsPlaying(true);
              return;
            }
          } catch {
            // Try next format before falling back to embed
          }
        }
      }

      // If /api was unreachable, try best-effort public oEmbed metadata directly from browser
      if (!info) {
        try {
          const oe = await fetch(
            `https://www.youtube.com/oembed?url=${encodeURIComponent(`https://www.youtube.com/watch?v=${videoId}`)}&format=json`,
          );
          if (oe.ok) {
            const meta = (await oe.json()) as { title?: string; author_name?: string };
            if (meta.title) title = meta.title;
            if (meta.author_name) author = meta.author_name;
          }
        } catch {
          // Ignore CORS/network errors
        }
      }

      // Graceful fallback: pause local DSP audio & show YouTube reference player
      audioEngine.pause();
      setIsPlaying(false);
      setIsLiveCaptureActive(false);
      setSource({
        kind: 'youtube-embed',
        videoId,
        title,
        subtitle: author,
        duration: 0,
        sampleRate: 0,
        channels: 2,
        embedUrl,
        downloadUrl,
        thumbnailUrl,
        fallbackReason:
          info?.fallbackReason ??
          'Không giải mã trực tiếp được luồng audio này. Bạn có thể bấm "Thu âm thanh Tab để áp DSP", bấm "Tải audio" về rồi chọn file, hoặc nghe tham chiếu ở đây.',
      });
    } finally {
      setIsLoadingSource(false);
    }
  }, []);

  const handleStopLiveCapture = useCallback(() => {
    audioEngine.disconnectLiveStream();
    setIsLiveCaptureActive(false);
    setIsPlaying(false);
    if (source.kind === 'live-tab') {
      ensureDemoLoaded('vocal_backing', false);
    }
  }, [ensureDemoLoaded, source.kind]);

  const handleStartLiveCapture = useCallback(async () => {
    setSourceError(null);
    if (!navigator.mediaDevices || typeof navigator.mediaDevices.getDisplayMedia !== 'function') {
      setSourceError(
        'Trình duyệt này chưa hỗ trợ thu âm thanh Tab. Hãy dùng Chrome hoặc Edge trên máy tính.',
      );
      return;
    }
    try {
      const displayStream = await navigator.mediaDevices.getDisplayMedia({
        video: true,
        audio: {
          echoCancellation: false,
          noiseSuppression: false,
          autoGainControl: false,
        },
      });
      const audioTracks = displayStream.getAudioTracks();
      if (audioTracks.length === 0) {
        for (const t of displayStream.getTracks()) t.stop();
        setSourceError(
          'Bạn chưa tick chọn "Chia sẻ âm thanh tab / Share tab audio". Hãy thử lại và bật tùy chọn âm thanh.',
        );
        return;
      }
      // Immediately stop video track; we only need live stereo audio for DSP
      for (const vt of displayStream.getVideoTracks()) {
        vt.stop();
      }
      const audioOnlyStream = new MediaStream(audioTracks);
      audioTracks[0].addEventListener('ended', () => {
        audioEngine.disconnectLiveStream();
        setIsLiveCaptureActive(false);
        setIsPlaying(false);
      });
      audioEngine.connectLiveStream(audioOnlyStream);
      setIsLiveCaptureActive(true);
      setIsPlaying(true);
      setSource({
        kind: 'live-tab',
        title: audioTracks[0].label || 'Âm thanh Tab trình duyệt (Live)',
        subtitle: 'Live Tab Audio · DSP 2×2',
        duration: 0,
        sampleRate: 48000,
        channels: 2,
      });
    } catch {
      setSourceError('Đã hủy hoặc không được phép thu âm thanh từ tab.');
    }
  }, []);

  const handleDismissEmbed = useCallback(() => {
    ensureDemoLoaded('vocal_backing', false);
    setIsPlaying(false);
  }, [ensureDemoLoaded]);

  const handleChangeDepth = useCallback(
    (nextDepth: number) => {
      setDepth(nextDepth);
      const derived = deriveSimulationFromDepth(nextDepth, connector, wiring);
      setContacts(derived.contacts);
      setParams(derived.params);
      setCircuitMode(derived.circuitMode);
      setStageLabelVi(derived.stageLabelVi);
      setStageLabelEn(derived.stageLabelEn);
      setActivePresetId(derived.presetHint);
      setBypassMode('B');
    },
    [connector, wiring],
  );

  const handleChangeConnector = useCallback(
    (nextConnector: ConnectorType) => {
      setConnector(nextConnector);
      const derived = deriveSimulationFromDepth(depth, nextConnector, wiring);
      setContacts(derived.contacts);
      setParams(derived.params);
      setCircuitMode(derived.circuitMode);
      setStageLabelVi(derived.stageLabelVi);
      setStageLabelEn(derived.stageLabelEn);
      setActivePresetId(derived.presetHint);
    },
    [depth, wiring],
  );

  const handleChangeWiring = useCallback(
    (nextWiring: WiringStandard) => {
      setWiring(nextWiring);
      const derived = deriveSimulationFromDepth(depth, connector, nextWiring);
      setContacts(derived.contacts);
      setParams(derived.params);
      setCircuitMode(derived.circuitMode);
      setStageLabelVi(derived.stageLabelVi);
      setStageLabelEn(derived.stageLabelEn);
      setActivePresetId(derived.presetHint);
    },
    [connector, depth],
  );

  const handleSelectPreset = useCallback((preset: FaultPreset) => {
    setActivePresetId(preset.id);
    setConnector(preset.connector);
    setWiring(preset.wiring);
    setDepth(preset.depth);
    setContacts(preset.contacts);
    setParams({ ...preset.params });
    setCircuitMode(preset.circuitMode);
    setStageLabelVi(preset.nameVi);
    setStageLabelEn(preset.nameEn);
    setBypassMode('B');
  }, []);

  const handleSelectDetent = useCallback(
    (presetId: Exclude<FaultPresetId, 'custom'>) => {
      const target = FAULT_PRESETS.find((p) => p.id === presetId);
      if (target) {
        handleSelectPreset(target);
      }
    },
    [handleSelectPreset],
  );

  const handleUpdateParam = useCallback(
    <K extends keyof DspMatrixParams>(key: K, value: DspMatrixParams[K]) => {
      setParams((prev) => ({ ...prev, [key]: value }));
      setActivePresetId('custom');
      setBypassMode('B');
    },
    [],
  );

  const handleSaveCustomPreset = useCallback(
    (name: string) => {
      const next: SavedCustomPreset = {
        id: `${Date.now()}`,
        name,
        connector,
        wiring,
        depth,
        params: { ...params },
      };
      setSavedPresets((prev) => [next, ...prev].slice(0, 8));
    },
    [connector, depth, params, wiring],
  );

  const handleApplyCustomPreset = useCallback((sp: SavedCustomPreset) => {
    setConnector(sp.connector);
    setWiring(sp.wiring);
    setDepth(sp.depth);
    setParams({ ...sp.params });
    setActivePresetId('custom');
    setStageLabelVi(sp.name);
    setStageLabelEn('Custom Saved Preset');
    setBypassMode('B');
  }, []);

  const handleDeleteCustomPreset = useCallback((id: string) => {
    setSavedPresets((prev) => prev.filter((item) => item.id !== id));
  }, []);

  const handleExportWav = useCallback(async () => {
    let buffer = audioEngine.getBuffer();
    if (!buffer) {
      const ctx = audioEngine.ensureContext();
      buffer = generateDemoBuffer(ctx, source.demoId ?? 'vocal_backing');
      audioEngine.setBuffer(buffer, false);
    }
    setIsExporting(true);
    setExportMessage(null);
    try {
      const blob = await renderProcessedWav(buffer, params);
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `jacklab-3.5-${activePresetId}.wav`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      window.setTimeout(() => URL.revokeObjectURL(url), 10000);
      const mins = Math.floor(buffer.duration / 60);
      const secs = Math.floor(buffer.duration % 60)
        .toString()
        .padStart(2, '0');
      setExportMessage(`Đã xuất tệp WAV mô phỏng đủ độ dài gốc (${mins}:${secs}).`);
      window.setTimeout(() => setExportMessage(null), 3500);
    } catch {
      setExportMessage('Không thể xuất WAV. Hãy thử lại.');
    } finally {
      setIsExporting(false);
    }
  }, [activePresetId, params, source.demoId]);

  return (
    <div className="min-h-screen bg-[#0A0C0F] text-[#ECEFF4] flex flex-col">
      {/* Top Bar — Strict 3-Zone Contract */}
      <header className="sticky top-0 z-30 bg-[#0A0C0F] border-b border-[#262C36]">
        <div className="max-w-[1440px] mx-auto px-4 sm:px-6 h-14 flex items-center justify-between gap-8">
          {/* Zone 1: Single text wordmark */}
          <a
            href="#simulator"
            className="font-display text-lg font-bold tracking-tight text-[#ECEFF4] whitespace-nowrap shrink-0"
          >
            JackLab 3.5
          </a>

          {/* Zone 2: 4 concise single-line navigation links */}
          <nav
            className="hidden md:flex items-center gap-6 text-sm font-medium text-[#9BA5B4]"
            aria-label="Điều hướng chính"
          >
            <a
              href="#simulator"
              className="hover:text-[#ECEFF4] transition-colors whitespace-nowrap shrink-0"
            >
              Mô phỏng
            </a>
            <a
              href="#dsp-matrix"
              className="hover:text-[#ECEFF4] transition-colors whitespace-nowrap shrink-0"
            >
              DSP 2×2
            </a>
            <a
              href="#comparison"
              className="hover:text-[#ECEFF4] transition-colors whitespace-nowrap shrink-0"
            >
              Bảng lỗi
            </a>
            <a
              href="#reference"
              className="hover:text-[#ECEFF4] transition-colors whitespace-nowrap shrink-0"
            >
              So sánh
            </a>
          </nav>

          {/* Zone 3: 1 primary action */}
          <div className="flex items-center shrink-0">
            <button
              type="button"
              onClick={handleExportWav}
              disabled={isExporting}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-mono font-semibold bg-[#E5A93B] text-[#0A0C0F] hover:bg-[#F0BA52] transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60"
            >
              <Download className="w-3.5 h-3.5" strokeWidth={2} />
              {isExporting ? 'Đang xuất...' : 'Xuất WAV'}
            </button>
          </div>
        </div>
      </header>

      {/* Main Lab Workspace */}
      <main className="flex-1 max-w-[1440px] w-full mx-auto px-4 sm:px-6 py-6 flex flex-col gap-6">
        {/* Compact Intro Header */}
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-3 border-b border-[#202630] pb-5">
          <div>
            <h1 className="font-display text-2xl sm:text-[32px] font-bold tracking-tight text-[#ECEFF4] leading-tight text-balance">
              Trình mô phỏng hiện tượng cắm lỏng jack 3.5 mm
            </h1>
            <p className="text-sm text-[#9BA5B4] mt-1.5 max-w-3xl">
              Nạp file âm thanh nội bộ, dán link YouTube hoặc phát tín hiệu test mẫu, sau đó kéo rút đầu jack để nghe và đo trực tiếp hiện tượng triệt giọng giữa (Mid/Side) qua ma trận DSP 2×2.
            </p>
          </div>
          <div className="text-[11px] font-mono text-[#7C8798] whitespace-nowrap shrink-0">
            Phím tắt: Space Phát/Dừng · B Đổi A/B
          </div>
        </div>

        {exportMessage && (
          <div className="px-4 py-2 bg-[#161E18] border border-[#2F593A] text-xs font-mono text-[#86EFAC]">
            {exportMessage}
          </div>
        )}

        {/* Audio Source & Transport Bar */}
        <SourceToolbar
          source={source}
          isPlaying={isPlaying}
          isLiveCaptureActive={isLiveCaptureActive}
          currentTime={currentTime}
          duration={source.duration}
          volume={volume}
          isLoadingSource={isLoadingSource}
          sourceError={sourceError}
          onSelectDemo={handleSelectDemo}
          onUploadFile={handleUploadFile}
          onLoadYouTube={handleLoadYouTube}
          onStartLiveCapture={handleStartLiveCapture}
          onStopLiveCapture={handleStopLiveCapture}
          onDismissEmbed={handleDismissEmbed}
          onTogglePlay={handleTogglePlay}
          onSeek={(sec) => {
            audioEngine.seek(sec);
            setCurrentTime(sec);
          }}
          onChangeVolume={setVolume}
        />

        {/* Spotify Developer OAuth + Live Tab DSP Panel */}
        <SpotifyPanel
          isLiveCaptureActive={isLiveCaptureActive}
          onStartLiveCapture={handleStartLiveCapture}
          onStopLiveCapture={handleStopLiveCapture}
        />

        {/* Asymmetric Split Console */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Left Main Stage (8 cols) */}
          <div className="lg:col-span-8 flex flex-col gap-6 min-w-0">
            <JackStage
              connector={connector}
              wiring={wiring}
              depth={depth}
              contacts={contacts}
              bypassMode={bypassMode}
              activePresetId={activePresetId}
              snapMode={snapMode}
              stageLabelVi={stageLabelVi}
              stageLabelEn={stageLabelEn}
              onChangeConnector={handleChangeConnector}
              onChangeWiring={handleChangeWiring}
              onChangeDepth={handleChangeDepth}
              onChangeBypass={setBypassMode}
              onToggleSnapMode={() => setSnapMode((v) => !v)}
              onSelectDetent={handleSelectDetent}
            />

            <EquivalentCircuit
              circuitMode={circuitMode}
              contactResistanceOhm={params.contactResistanceOhm}
              a11={params.a11}
              a12={params.a12}
              a21={params.a21}
              a22={params.a22}
            />

            <OscilloscopeTray isPlaying={isPlaying} bypassMode={bypassMode} />
          </div>

          {/* Right Control Deck (4 cols) */}
          <div className="lg:col-span-4 min-w-0">
            <DspControlDeck
              activePresetId={activePresetId}
              params={params}
              savedPresets={savedPresets}
              onSelectPreset={handleSelectPreset}
              onUpdateParam={handleUpdateParam}
              onResetMatrix={() => handleSelectPreset(FAULT_PRESETS[0])}
              onSaveCustomPreset={handleSaveCustomPreset}
              onApplyCustomPreset={handleApplyCustomPreset}
              onDeleteCustomPreset={handleDeleteCustomPreset}
            />
          </div>
        </div>

        {/* Technical Reference Tables from PDFs */}
        <ReferenceSection />
      </main>

      <footer className="border-t border-[#202630] mt-8">
        <div className="max-w-[1440px] mx-auto px-4 sm:px-6 py-5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs font-mono text-[#6B7686]">
          <span>JackLab 3.5 · Web Audio API Real-Time DSP Simulator</span>
          <span>Lưu ý: Mô phỏng hướng tới tương đồng cảm nhận thính giác; không thay thế phép đo lab phần cứng.</span>
        </div>
      </footer>
    </div>
  );
}
