import React, { useRef, useState } from 'react';
import { Download, Play, Pause, Upload, Link2, Volume2, X, Radio } from 'lucide-react';
import { DEMO_TRACKS } from '../lib/demoSignals';
import type { AudioSourceInfo, DemoTrackId } from '../types/audio';

interface SourceToolbarProps {
  source: AudioSourceInfo;
  isPlaying: boolean;
  isLiveCaptureActive: boolean;
  currentTime: number;
  duration: number;
  volume: number;
  isLoadingSource: boolean;
  sourceError: string | null;
  onSelectDemo: (id: DemoTrackId) => void;
  onUploadFile: (file: File) => void;
  onLoadYouTube: (url: string) => void;
  onStartLiveCapture: () => void;
  onStopLiveCapture: () => void;
  onDismissEmbed: () => void;
  onTogglePlay: () => void;
  onSeek: (sec: number) => void;
  onChangeVolume: (vol: number) => void;
}

function formatTime(sec: number): string {
  if (!Number.isFinite(sec) || sec < 0) return '0:00';
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${m}:${s.toString().padStart(2, '0')}`;
}

export const SourceToolbar: React.FC<SourceToolbarProps> = ({
  source,
  isPlaying,
  isLiveCaptureActive,
  currentTime,
  duration,
  volume,
  isLoadingSource,
  sourceError,
  onSelectDemo,
  onUploadFile,
  onLoadYouTube,
  onStartLiveCapture,
  onStopLiveCapture,
  onDismissEmbed,
  onTogglePlay,
  onSeek,
  onChangeVolume,
}) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [ytUrl, setYtUrl] = useState('');
  const [dragActive, setDragActive] = useState(false);

  const handleYtSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!ytUrl.trim() || isLoadingSource) return;
    onLoadYouTube(ytUrl.trim());
  };

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setDragActive(false);
    const file = e.dataTransfer.files?.[0];
    if (file) {
      onUploadFile(file);
    }
  };

  return (
    <div
      className={`bg-[#111419] border transition-colors ${
        dragActive ? 'border-[#E5A93B] bg-[#191D24]' : 'border-[#262C36]'
      }`}
      onDragOver={(e) => {
        e.preventDefault();
        setDragActive(true);
      }}
      onDragLeave={() => setDragActive(false)}
      onDrop={handleDrop}
    >
      {/* Row 1: Source Inputs (File + YouTube + Built-in Demo Tracks) */}
      <div className="p-4 flex flex-col lg:flex-row lg:items-center gap-3 border-b border-[#262C36]">
        {/* Local Audio Upload */}
        <div className="flex items-center gap-2 shrink-0">
          <input
            ref={fileInputRef}
            type="file"
            accept="audio/*,.wav,.mp3,.flac,.ogg,.m4a,.webm"
            className="sr-only"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) onUploadFile(file);
              e.target.value = '';
            }}
          />
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            disabled={isLoadingSource}
            className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-mono font-medium bg-[#1C222B] border border-[#37404E] text-[#ECEFF4] hover:border-[#E5A93B] hover:text-[#E5A93B] transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
          >
            <Upload className="w-3.5 h-3.5" strokeWidth={1.75} />
            Chọn file âm thanh
          </button>
        </div>

        {/* YouTube URL Form */}
        <form onSubmit={handleYtSubmit} className="flex flex-1 items-stretch min-w-0">
          <div className="relative flex-1 min-w-0">
            <Link2
              className="w-3.5 h-3.5 text-[#7C8798] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
              strokeWidth={1.75}
            />
            <input
              type="url"
              value={ytUrl}
              onChange={(e) => setYtUrl(e.target.value)}
              placeholder="Dán link YouTube (youtube.com/watch?v=... hoặc youtu.be/...)"
              aria-label="Đường dẫn video YouTube"
              className="w-full h-full bg-[#0A0C0F] border border-[#262C36] border-r-0 pl-9 pr-3 py-2 text-xs font-mono text-[#ECEFF4] placeholder:text-[#6B7686] focus:border-[#E5A93B] focus:outline-none"
            />
          </div>
          <button
            type="submit"
            disabled={isLoadingSource || !ytUrl.trim()}
            className="px-4 py-2 text-xs font-mono font-semibold bg-[#222833] border border-[#37404E] text-[#ECEFF4] hover:bg-[#E5A93B] hover:text-[#0A0C0F] hover:border-[#E5A93B] transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
          >
            {isLoadingSource ? 'Đang nạp...' : 'Tải YouTube'}
          </button>
        </form>

        {/* Built-in Test Signal Selector */}
        <div className="flex items-center gap-1 border border-[#262C36] bg-[#0A0C0F] p-0.5 overflow-x-auto shrink-0">
          {DEMO_TRACKS.map((track) => {
            const active = source.kind === 'demo' && source.demoId === track.id;
            return (
              <button
                key={track.id}
                type="button"
                onClick={() => onSelectDemo(track.id)}
                title={track.descVi}
                className={`px-2.5 py-1.5 text-[11px] font-mono transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  active
                    ? 'bg-[#222833] text-[#E5A93B] font-semibold'
                    : 'text-[#8B95A5] hover:text-[#ECEFF4]'
                }`}
              >
                {track.id === 'vocal_backing'
                  ? 'Test Vocal'
                  : track.id === 'channel_phase'
                    ? 'Quét L/R'
                    : 'Pink Noise'}
              </button>
            );
          })}
        </div>
      </div>

      {/* Inline progress / error banner */}
      {isLoadingSource && (
        <div className="h-[2px] w-full bg-[#1C222B] overflow-hidden">
          <div className="h-full w-1/3 bg-[#E5A93B] animate-[pulse_900ms_ease-in-out_infinite]" />
        </div>
      )}

      {sourceError && (
        <div className="px-4 py-2 bg-[#1D1214] border-b border-[#5C262C] text-xs font-mono text-[#FCA5A5]">
          {sourceError}
        </div>
      )}

      {/* Row 2: Active Track Transport (or Embedded YouTube fallback) */}
      {source.kind === 'youtube-embed' && source.embedUrl ? (
        <div className="p-4 bg-[#0D1014] flex flex-col gap-3">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div className="flex flex-col gap-0.5 min-w-0">
              <div className="flex items-center gap-2 text-xs font-mono text-[#E5A93B]">
                <Radio className="w-3.5 h-3.5 shrink-0" strokeWidth={1.75} />
                <span>Chế độ tham chiếu YouTube (iframe không cấp luồng PCM trực tiếp)</span>
              </div>
              <p className="text-sm font-medium text-[#ECEFF4] truncate">{source.title}</p>
              {source.fallbackReason && (
                <p className="text-xs text-[#9BA5B4]">{source.fallbackReason}</p>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={isLiveCaptureActive ? onStopLiveCapture : onStartLiveCapture}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-mono font-semibold border transition-colors whitespace-nowrap cursor-pointer ${
                  isLiveCaptureActive
                    ? 'bg-[#EF4444] border-[#EF4444] text-white'
                    : 'bg-[#1D180F] border-[#E5A93B] text-[#E5A93B] hover:bg-[#E5A93B] hover:text-[#0A0C0F]'
                }`}
              >
                <Radio className="w-3.5 h-3.5" />
                {isLiveCaptureActive ? 'Dừng thu Tab DSP' : 'Thu âm thanh Tab để áp DSP'}
              </button>
              {source.downloadUrl && (
                <a
                  href={source.downloadUrl}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-mono border border-[#37404E] text-[#ECEFF4] hover:border-[#38BDF8] hover:text-[#38BDF8] transition-colors whitespace-nowrap"
                >
                  <Download className="w-3.5 h-3.5" />
                  Tải audio
                </a>
              )}
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="px-3 py-1.5 text-xs font-mono bg-[#E5A93B] text-[#0A0C0F] font-semibold hover:bg-[#F0BA52] transition-colors whitespace-nowrap cursor-pointer"
              >
                Chọn file nội bộ
              </button>
              <button
                type="button"
                onClick={onDismissEmbed}
                aria-label="Đóng khung YouTube"
                className="p-1.5 border border-[#37404E] text-[#9BA5B4] hover:text-[#ECEFF4] hover:border-[#ECEFF4] transition-colors cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
          <div className="aspect-video max-h-[280px] w-full bg-black border border-[#262C36]">
            <iframe
              src={source.embedUrl}
              title={source.title}
              className="w-full h-full"
              allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
              allowFullScreen
              referrerPolicy="strict-origin-when-cross-origin"
            />
          </div>
        </div>
      ) : (
        <div className="px-4 py-3 flex flex-wrap items-center gap-4 bg-[#0D1014]">
          <button
            type="button"
            onClick={source.kind === 'live-tab' ? onStopLiveCapture : onTogglePlay}
            aria-label={isPlaying ? 'Tạm dừng' : 'Phát âm thanh'}
            className={`inline-flex items-center justify-center gap-2 px-4 py-2 text-xs font-mono font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              source.kind === 'live-tab'
                ? 'bg-[#EF4444] text-white hover:bg-[#DC2626]'
                : isPlaying
                  ? 'bg-[#E5A93B] text-[#0A0C0F] hover:bg-[#F0BA52]'
                  : 'bg-[#ECEFF4] text-[#0A0C0F] hover:bg-white'
            }`}
          >
            {source.kind === 'live-tab' ? (
              <Radio className="w-3.5 h-3.5" />
            ) : isPlaying ? (
              <Pause className="w-3.5 h-3.5" />
            ) : (
              <Play className="w-3.5 h-3.5" />
            )}
            {source.kind === 'live-tab'
              ? 'Dừng thu Tab'
              : isPlaying
                ? 'Tạm dừng'
                : 'Phát · Play'}
          </button>

          <div className="flex flex-col min-w-[160px] max-w-[260px]">
            <span className="text-xs font-medium text-[#ECEFF4] truncate">{source.title}</span>
            <span className="text-[11px] font-mono text-[#7C8798] truncate">
              {source.kind === 'live-tab'
                ? 'Live Stream · DSP thời gian thực'
                : `${source.sampleRate > 0 ? `${(source.sampleRate / 1000).toFixed(1)} kHz` : '—'} · ${source.channels === 2 ? 'Stereo' : 'Mono'} · ${source.subtitle}`}
            </span>
          </div>

          <div className="flex-1 flex items-center gap-3 min-w-[180px]">
            {source.kind === 'live-tab' ? (
              <div className="text-xs font-mono text-[#E5A93B]">
                Đang xử lý trực tiếp luồng âm thanh từ tab trình duyệt — kéo jack hoặc đổi A/B ngay!
              </div>
            ) : (
              <>
                <span className="text-[11px] font-mono tabular-nums text-[#9BA5B4] w-9 text-right">
                  {formatTime(currentTime)}
                </span>
                <input
                  type="range"
                  min={0}
                  max={Math.max(0.1, duration)}
                  step={0.05}
                  value={Math.min(currentTime, duration)}
                  onChange={(e) => onSeek(Number(e.target.value))}
                  aria-label="Vị trí phát âm thanh"
                  className="lab-slider lab-slider-cyan flex-1"
                />
                <span className="text-[11px] font-mono tabular-nums text-[#9BA5B4] w-9">
                  {formatTime(duration)}
                </span>
              </>
            )}
          </div>

          <div className="flex items-center gap-2 w-[124px] shrink-0">
            <Volume2 className="w-3.5 h-3.5 text-[#9BA5B4] shrink-0" strokeWidth={1.75} />
            <input
              type="range"
              min={0}
              max={1}
              step={0.01}
              value={volume}
              onChange={(e) => onChangeVolume(Number(e.target.value))}
              aria-label="Âm lượng đầu ra"
              className="lab-slider flex-1"
            />
            <span className="text-[11px] font-mono tabular-nums text-[#9BA5B4] w-8 text-right">
              {Math.round(volume * 100)}%
            </span>
          </div>
        </div>
      )}
    </div>
  );
};
