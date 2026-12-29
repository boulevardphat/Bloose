/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Download } from 'lucide-react';
import { JackStage } from './components/JackStage';
import { SourceDock } from './components/SourceDock';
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
  WiringStandard,
} from './types/audio';

const DEMO_LABELS: Record<DemoTrackId, string> = {
  vocal_backing: 'Vocal + Nhạc nền',
  channel_phase: 'Kiểm tra Trái / Phải',
  pink_stereo: 'Nhiễu hồng stereo',
};

export default function App() {
  const initialPreset = FAULT_PRESETS[0];

  const [connector, setConnector] = useState<ConnectorType>(initialPreset.connector);
  const [wiring, setWiring] = useState<WiringStandard>(initialPreset.wiring);
  const [depth, setDepth] = useState<number>(initialPreset.depth);
  const [contacts, setContacts] = useState<PoleContacts>(initialPreset.contacts);
  const [stageLabel, setStageLabel] = useState<string>(initialPreset.label);
  const [stageDesc, setStageDesc] = useState<string>(initialPreset.shortDesc);
  const [activePresetId, setActivePresetId] = useState<FaultPresetId>(initialPreset.id);
  const [snapMode, setSnapMode] = useState<boolean>(true);
  const [params, setParams] = useState<DspMatrixParams>(initialPreset.params);
  const [bypassMode, setBypassMode] = useState<BypassMode>('B');

  const [source, setSource] = useState<AudioSourceInfo>({
    kind: 'demo',
    demoId: 'vocal_backing',
    title: DEMO_LABELS.vocal_backing,
    subtitle: 'Nhạc mẫu',
    duration: DEMO_TRACKS[0].durationSec,
    sampleRate: 48000,
    channels: 2,
  });
  const [isPlaying, setIsPlaying] = useState(false);
  const [isLiveCaptureActive, setIsLiveCaptureActive] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [volume, setVolume] = useState(0.85);
  const [isLoadingSource, setIsLoadingSource] = useState(false);
  const [sourceError, setSourceError] = useState<string | null>(null);
  const [isExporting, setIsExporting] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  const demoLoadedRef = useRef(false);

  useEffect(() => {
    audioEngine.updateDspParams(params);
  }, [params]);

  useEffect(() => {
    audioEngine.setBypassMode(bypassMode);
  }, [bypassMode]);

  useEffect(() => {
    audioEngine.setVolume(volume);
  }, [volume]);

  useEffect(() => {
    const id = window.setInterval(() => {
      if (audioEngine.getIsPlaying()) {
        setCurrentTime(audioEngine.getCurrentTime());
      }
    }, 120);
    return () => window.clearInterval(id);
  }, []);

  useEffect(() => {
    return () => {
      audioEngine.dispose();
    };
  }, []);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    window.setTimeout(() => setToast(null), 3200);
  }, []);

  const ensureDemoLoaded = useCallback((demoId: DemoTrackId, autoPlay = false) => {
    const ctx = audioEngine.ensureContext();
    const buf = generateDemoBuffer(ctx, demoId);
    audioEngine.setBuffer(buf, autoPlay);
    demoLoadedRef.current = true;
    setSource({
      kind: 'demo',
      demoId,
      title: DEMO_LABELS[demoId],
      subtitle: 'Nhạc mẫu',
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
  }, [handleTogglePlay]);

  const handleSelectDemo = useCallback(
    (id: DemoTrackId) => {
      setSourceError(null);
      setIsLiveCaptureActive(false);
      ensureDemoLoaded(id, true);
    },
    [ensureDemoLoaded],
  );

  const handleUploadFile = useCallback(async (file: File) => {
    if (!file.type.startsWith('audio/') && !/\.(wav|mp3|flac|ogg|m4a|webm)$/i.test(file.name)) {
      setSourceError('Vui lòng chọn tệp âm thanh (WAV, MP3, FLAC, M4A hoặc OGG).');
      return;
    }
    setSourceError(null);
    setIsLoadingSource(true);
    try {
      const ctx = audioEngine.ensureContext();
      const arrayBuf = await file.arrayBuffer();
      const decoded = await ctx.decodeAudioData(arrayBuf.slice(0));
      audioEngine.setBuffer(decoded, true);
      setIsLiveCaptureActive(false);
      demoLoadedRef.current = true;
      setSource({
        kind: 'file',
        title: file.name,
        subtitle: 'Tệp của bạn',
        duration: decoded.duration,
        sampleRate: decoded.sampleRate,
        channels: decoded.numberOfChannels,
      });
      setCurrentTime(0);
      setIsPlaying(true);
    } catch {
      setSourceError('Không giải mã được tệp này. Thử dùng tệp WAV hoặc MP3.');
    } finally {
      setIsLoadingSource(false);
    }
  }, []);

  const handleLoadYouTube = useCallback(async (rawUrl: string) => {
    setSourceError(null);
    const localVideoId = extractYouTubeVideoId(rawUrl);
    if (!localVideoId) {
      setSourceError('Link YouTube chưa hợp lệ.');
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
    };

    const info: YouTubeInfoPayload | null = await (async () => {
      try {
        const res = await fetch(`/api/youtube-info?url=${encodeURIComponent(rawUrl)}`);
        const contentType = res.headers.get('content-type') ?? '';
        if (contentType.includes('application/json')) {
          return (await res.json()) as YouTubeInfoPayload;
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
        (info?.audioAvailable
          ? `/api/youtube-audio?v=${encodeURIComponent(videoId)}&download=1`
          : null);
      const thumbnailUrl = info?.thumbnailUrl ?? `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`;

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
                subtitle: author,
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
            // Try next format before embed fallback
          }
        }
      }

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
          // ignore
        }
      }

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
      setSourceError('Trình duyệt này chưa hỗ trợ thu âm thanh Tab. Hãy dùng Chrome hoặc Edge.');
      return;
    }

    let displayStream: MediaStream;
    try {
      // Request suppressLocalAudioPlayback so the browser mutes the captured tab automatically (no echo!)
      const advancedConstraints = {
        video: true,
        audio: {
          echoCancellation: false,
          noiseSuppression: false,
          autoGainControl: false,
          channelCount: { ideal: 2 },
          suppressLocalAudioPlayback: true,
        },
        selfBrowserSurface: 'exclude',
        systemAudio: 'exclude',
      } as DisplayMediaStreamOptions;
      displayStream = await navigator.mediaDevices.getDisplayMedia(advancedConstraints);
    } catch (err) {
      // Fallback for browsers rejecting newer Screen Capture hints (e.g. suppressLocalAudioPlayback / selfBrowserSurface)
      if (err instanceof TypeError) {
        try {
          displayStream = await navigator.mediaDevices.getDisplayMedia({
            video: true,
            audio: {
              echoCancellation: false,
              noiseSuppression: false,
              autoGainControl: false,
            },
          });
        } catch {
          setSourceError('Đã hủy chia sẻ âm thanh tab.');
          return;
        }
      } else {
        setSourceError('Đã hủy chia sẻ âm thanh tab.');
        return;
      }
    }

    const audioTracks = displayStream.getAudioTracks();
    if (audioTracks.length === 0) {
      for (const t of displayStream.getTracks()) t.stop();
      setSourceError('Hãy bật tùy chọn "Chia sẻ âm thanh tab" khi chọn tab.');
      return;
    }

    for (const vt of displayStream.getVideoTracks()) {
      vt.stop();
    }

    const track = audioTracks[0];
    // Explicitly reinforce suppression on the captured track if supported
    const trackSettings = track.getSettings() as MediaTrackSettings & {
      suppressLocalAudioPlayback?: boolean;
    };
    const localAudioSuppressed = trackSettings.suppressLocalAudioPlayback === true;

    track.addEventListener('ended', () => {
      audioEngine.disconnectLiveStream();
      setIsLiveCaptureActive(false);
      setIsPlaying(false);
    });

    // Switch away from an active YouTube iframe embed to avoid double playback inside Bloose itself
    const audioOnlyStream = new MediaStream(audioTracks);
    audioEngine.connectLiveStream(audioOnlyStream);
    setIsLiveCaptureActive(true);
    setIsPlaying(true);
    setBypassMode('B');
    setSource({
      kind: 'live-tab',
      title: track.label || 'Âm thanh Tab',
      subtitle: localAudioSuppressed ? 'Đã tắt tiếng gốc' : 'Live Tab',
      duration: 0,
      sampleRate: 48000,
      channels: 2,
      localAudioSuppressed,
    });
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
      setStageLabel(derived.label);
      setStageDesc(derived.shortDesc);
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
      setStageLabel(derived.label);
      setStageDesc(derived.shortDesc);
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
      setStageLabel(derived.label);
      setStageDesc(derived.shortDesc);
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
    setStageLabel(preset.label);
    setStageDesc(preset.shortDesc);
    setBypassMode('B');
  }, []);

  const handleSelectDetent = useCallback(
    (presetId: Exclude<FaultPresetId, 'custom'>) => {
      const target = FAULT_PRESETS.find((p) => p.id === presetId);
      if (target) handleSelectPreset(target);
    },
    [handleSelectPreset],
  );

  const handleExportWav = useCallback(async () => {
    let buffer = audioEngine.getBuffer();
    if (!buffer) {
      const ctx = audioEngine.ensureContext();
      buffer = generateDemoBuffer(ctx, source.demoId ?? 'vocal_backing');
      audioEngine.setBuffer(buffer, false);
    }
    setIsExporting(true);
    try {
      const blob = await renderProcessedWav(buffer, params);
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `bloose-${activePresetId}.wav`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      window.setTimeout(() => URL.revokeObjectURL(url), 10000);
      showToast('Đã xuất tệp WAV thành công.');
    } catch {
      showToast('Không thể xuất tệp WAV.');
    } finally {
      setIsExporting(false);
    }
  }, [activePresetId, params, showToast, source.demoId]);

  return (
    <div className="min-h-screen bg-[#F5F6F8] text-[#111318] flex flex-col">
      {/* Minimal Sticky Header */}
      <header className="sticky top-0 z-30 bg-[#F5F6F8]/90 backdrop-blur-md border-b border-[#E6E8ED]">
        <div className="max-w-[1040px] mx-auto px-4 sm:px-6 h-14 flex items-center justify-between gap-4">
          <a
            href="#jack"
            className="font-display text-xl font-bold tracking-tight text-[#111318] whitespace-nowrap shrink-0"
          >
            Bloose
          </a>

          <button
            type="button"
            onClick={handleExportWav}
            disabled={isExporting}
            className="inline-flex items-center gap-2 px-4 py-2 min-h-[38px] text-sm font-medium rounded-xl bg-[#111318] text-white hover:bg-[#232730] transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
          >
            <Download className="w-4 h-4" strokeWidth={1.75} />
            {isExporting ? 'Đang xuất...' : 'Xuất WAV'}
          </button>
        </div>
      </header>

      {/* Spacious Centered Workspace */}
      <main className="flex-1 max-w-[1040px] w-full mx-auto px-4 sm:px-6 py-5 sm:py-9 flex flex-col gap-5 sm:gap-6">
        {toast && (
          <div
            role="status"
            className="rounded-xl bg-[#EFF4FF] px-4 py-2.5 text-sm text-[#1D4ED8] text-center"
          >
            {toast}
          </div>
        )}

        <JackStage
          connector={connector}
          wiring={wiring}
          depth={depth}
          contacts={contacts}
          bypassMode={bypassMode}
          activePresetId={activePresetId}
          snapMode={snapMode}
          stageLabel={stageLabel}
          stageDesc={stageDesc}
          isPlaying={isPlaying}
          onChangeConnector={handleChangeConnector}
          onChangeWiring={handleChangeWiring}
          onChangeDepth={handleChangeDepth}
          onChangeBypass={setBypassMode}
          onToggleSnapMode={() => setSnapMode((v) => !v)}
          onSelectPreset={handleSelectPreset}
          onSelectDetent={handleSelectDetent}
        />

        <SourceDock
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
      </main>
    </div>
  );
}
