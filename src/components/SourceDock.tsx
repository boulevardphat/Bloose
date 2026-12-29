import React, { useRef, useState } from 'react';
import {
  Download,
  FileAudio,
  Link2,
  Pause,
  Play,
  Radio,
  Upload,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import type { AudioSourceInfo } from '../types/audio';

type SourceTab = 'file' | 'youtube' | 'live';

interface SourceDockProps {
  source: AudioSourceInfo | null;
  isPlaying: boolean;
  isLiveCaptureActive: boolean;
  currentTime: number;
  duration: number;
  volume: number;
  isMuted: boolean;
  isLoadingSource: boolean;
  sourceError: string | null;
  onUploadFile: (file: File) => void;
  onLoadYouTube: (url: string) => void;
  onStartLiveCapture: () => void;
  onStopLiveCapture: () => void;
  onDismissEmbed: () => void;
  onTogglePlay: () => void;
  onToggleMute: () => void;
  onSeek: (sec: number) => void;
  onChangeVolume: (vol: number) => void;
}

function formatTime(sec: number): string {
  if (!Number.isFinite(sec) || sec < 0) return '0:00';
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${m}:${s.toString().padStart(2, '0')}`;
}

export const SourceDock: React.FC<SourceDockProps> = ({
  source,
  isPlaying,
  isLiveCaptureActive,
  currentTime,
  duration,
  volume,
  isMuted,
  isLoadingSource,
  sourceError,
  onUploadFile,
  onLoadYouTube,
  onStartLiveCapture,
  onStopLiveCapture,
  onDismissEmbed,
  onTogglePlay,
  onToggleMute,
  onSeek,
  onChangeVolume,
}) => {
  const [activeTab, setActiveTab] = useState<SourceTab>('file');
  const [ytUrl, setYtUrl] = useState('');
  const [dragActive, setDragActive] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const tabs: Array<{ id: SourceTab; label: string }> = [
    { id: 'file', label: 'Tệp nhạc' },
    { id: 'youtube', label: 'YouTube' },
    { id: 'live', label: 'Live Tab' },
  ];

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
      setActiveTab('file');
      onUploadFile(file);
    }
  };

  const isLive = source?.kind === 'live-tab';
  const isEmbed = source?.kind === 'youtube-embed';
  const canPlay = Boolean(source && !isEmbed);
  const displayVolume = isMuted ? 0 : volume;

  return (
    <section
      id="source"
      className="surface-card rounded-3xl flex flex-col"
      aria-label="Nguồn âm thanh và trình phát"
      onDragOver={(e) => {
        e.preventDefault();
        setDragActive(true);
      }}
      onDragLeave={() => setDragActive(false)}
      onDrop={handleDrop}
    >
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

      {/* Source Tabs */}
      <div className="px-5 sm:px-7 pt-5 pb-5 flex flex-col gap-4">
        <div
          className="inline-flex self-start p-1 rounded-xl bg-[#F1F3F7]"
          role="tablist"
          aria-label="Chọn nguồn âm thanh"
        >
          {tabs.map((tab) => {
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setActiveTab(tab.id)}
                className={`px-4 py-2 min-h-[40px] text-sm font-medium rounded-lg transition-all whitespace-nowrap shrink-0 cursor-pointer ${
                  active
                    ? 'bg-white text-[#111318] shadow-xs'
                    : 'text-[#5C6470] hover:text-[#111318]'
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>

        {activeTab === 'file' && (
          <div
            onClick={() => fileInputRef.current?.click()}
            role="button"
            tabIndex={0}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                fileInputRef.current?.click();
              }
            }}
            className={`rounded-2xl border border-dashed px-5 py-6 flex flex-col sm:flex-row items-center justify-between gap-4 transition-colors cursor-pointer ${
              dragActive
                ? 'border-[#2563EB] bg-[#EFF4FF]'
                : 'border-[#CFD5DF] bg-[#F8F9FB] hover:border-[#2563EB]/60'
            }`}
          >
            <div className="flex items-center gap-3.5 text-center sm:text-left min-w-0">
              <div className="w-10 h-10 rounded-xl bg-white shadow-xs flex items-center justify-center text-[#2563EB] shrink-0">
                <FileAudio className="w-5 h-5" strokeWidth={1.75} />
              </div>
              <div className="min-w-0">
                <div className="text-sm font-medium text-[#111318]">
                  Chọn hoặc kéo thả tệp âm thanh
                </div>
                <div className="text-xs text-[#6B7482] mt-0.5">
                  WAV, MP3, FLAC, M4A, OGG
                </div>
              </div>
            </div>
            <span className="inline-flex items-center gap-2 px-4 py-2.5 min-h-[42px] text-sm font-medium rounded-xl bg-[#111318] text-white whitespace-nowrap shrink-0">
              <Upload className="w-4 h-4" strokeWidth={1.75} />
              Chọn tệp
            </span>
          </div>
        )}

        {activeTab === 'youtube' && (
          <div className="flex flex-col gap-3">
            <form onSubmit={handleYtSubmit} className="flex flex-col sm:flex-row gap-2.5">
              <div className="relative flex-1 min-w-0">
                <Link2
                  className="w-4 h-4 text-[#858E9C] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                  strokeWidth={1.75}
                />
                <input
                  type="url"
                  value={ytUrl}
                  onChange={(e) => setYtUrl(e.target.value)}
                  placeholder="Dán đường dẫn YouTube..."
                  aria-label="Đường dẫn YouTube"
                  className="w-full min-h-[44px] bg-[#F6F7F9] rounded-xl pl-10 pr-4 py-2.5 text-sm text-[#111318] placeholder:text-[#858E9C] focus:bg-white focus:ring-2 focus:ring-[#2563EB]/30 focus:outline-none transition-all"
                />
              </div>
              <button
                type="submit"
                disabled={isLoadingSource || !ytUrl.trim()}
                className="px-5 py-2.5 min-h-[44px] text-sm font-medium rounded-xl bg-[#111318] text-white hover:bg-[#232730] transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
              >
                {isLoadingSource ? 'Đang tải...' : 'Nạp audio'}
              </button>
            </form>

            {source?.kind === 'youtube-embed' && source.embedUrl && (
              <div className="rounded-2xl bg-[#F6F7F9] p-3.5 flex flex-col gap-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-sm font-medium text-[#111318] truncate max-w-[380px]">
                    {source.title}
                  </p>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={isLiveCaptureActive ? onStopLiveCapture : onStartLiveCapture}
                      className={`inline-flex items-center gap-1.5 px-3 py-1.5 min-h-[36px] text-xs font-medium rounded-lg transition-colors cursor-pointer whitespace-nowrap ${
                        isLiveCaptureActive
                          ? 'bg-[#DC2626] text-white'
                          : 'bg-[#2563EB] text-white hover:bg-[#1D4ED8]'
                      }`}
                    >
                      <Radio className="w-3.5 h-3.5" />
                      {isLiveCaptureActive ? 'Dừng Live' : 'Thu âm thanh Tab'}
                    </button>
                    {source.downloadUrl && (
                      <a
                        href={source.downloadUrl}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 min-h-[36px] text-xs font-medium rounded-lg bg-white text-[#111318] shadow-xs hover:text-[#2563EB] transition-colors whitespace-nowrap"
                      >
                        <Download className="w-3.5 h-3.5" />
                        Tải về
                      </a>
                    )}
                    <button
                      type="button"
                      onClick={onDismissEmbed}
                      aria-label="Đóng video"
                      className="p-2 min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg bg-white text-[#5C6470] hover:text-[#111318] cursor-pointer"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                </div>
                <div className="aspect-video max-h-[260px] w-full rounded-xl overflow-hidden bg-black">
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
            )}
          </div>
        )}

        {activeTab === 'live' && (
          <div className="rounded-2xl bg-[#F6F7F9] px-5 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex flex-col gap-1 min-w-0">
              <div className="text-sm font-medium text-[#111318]">
                {isLiveCaptureActive
                  ? source?.localAudioSuppressed
                    ? 'Đang phát riêng âm mô phỏng'
                    : 'Đang thu âm thanh Live Tab'
                  : 'Thu âm thanh trực tiếp từ tab khác'}
              </div>
              <p className="text-xs text-[#5C6470]">
                {isLiveCaptureActive
                  ? source?.localAudioSuppressed
                    ? 'Đã tự tắt tiếng gốc của tab đang chia sẻ.'
                    : 'Nếu nghe bị vang, hãy tắt tiếng (mute) tab nguồn.'
                  : 'Chọn đúng "Tab trình duyệt" (Chrome/Edge) để tự tắt tiếng gốc.'}
              </p>
            </div>
            <button
              type="button"
              onClick={isLiveCaptureActive ? onStopLiveCapture : onStartLiveCapture}
              className={`inline-flex items-center justify-center gap-2 px-5 py-2.5 min-h-[44px] text-sm font-medium rounded-xl transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                isLiveCaptureActive
                  ? 'bg-[#DC2626] text-white hover:bg-[#B91C1C]'
                  : 'bg-[#2563EB] text-white hover:bg-[#1D4ED8]'
              }`}
            >
              <Radio className="w-4 h-4" strokeWidth={1.75} />
              {isLiveCaptureActive ? 'Dừng thu' : 'Bắt đầu thu Tab'}
            </button>
          </div>
        )}

        {isLoadingSource && (
          <div className="h-[3px] w-full rounded-full bg-[#ECEFF4] overflow-hidden">
            <div className="h-full w-1/3 rounded-full bg-[#2563EB] animate-indeterminate" />
          </div>
        )}

        {sourceError && (
          <div
            role="alert"
            className="rounded-xl bg-[#FEF2F2] px-4 py-2.5 text-sm text-[#B91C1C]"
          >
            {sourceError}
          </div>
        )}
      </div>

      {/* Transport Bar — clean responsive layout with always-visible unclipped volume slider */}
      <div className="px-5 sm:px-7 py-4 border-t border-[#EEF0F4] bg-[#FBFCFD] rounded-b-3xl flex flex-col gap-3">
        {/* Row 1: Play button + Track title + Volume control (always visible & properly sized) */}
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={isLive ? onStopLiveCapture : onTogglePlay}
            disabled={!canPlay}
            aria-label={isLive ? 'Dừng thu' : isPlaying ? 'Tạm dừng' : 'Phát'}
            className={`w-11 h-11 rounded-full flex items-center justify-center shrink-0 transition-transform active:scale-95 cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed ${
              isLive
                ? 'bg-[#DC2626] text-white hover:bg-[#B91C1C]'
                : 'bg-[#111318] text-white hover:bg-[#232730]'
            }`}
          >
            {isLive ? (
              <Radio className="w-4 h-4" />
            ) : isPlaying ? (
              <Pause className="w-4 h-4 fill-current" />
            ) : (
              <Play className="w-4 h-4 fill-current translate-x-[1px]" />
            )}
          </button>

          <div className="min-w-0 flex-1">
            <div className="text-sm font-medium text-[#111318] truncate">
              {source ? source.title : 'Chưa chọn âm thanh'}
            </div>
            <div className="text-xs text-[#858E9C] truncate">
              {source ? source.subtitle : 'Chọn tệp, dán link YouTube hoặc thu Live Tab'}
            </div>
          </div>

          {/* Volume control — desktop inline */}
          <div className="hidden sm:flex items-center gap-2.5 w-[156px] shrink-0">
            <button
              type="button"
              onClick={onToggleMute}
              aria-label={isMuted || volume === 0 ? 'Bật âm' : 'Tắt âm'}
              className="p-1.5 rounded-lg text-[#5C6470] hover:text-[#111318] hover:bg-[#ECEFF4] transition-colors shrink-0 cursor-pointer"
            >
              {isMuted || volume === 0 ? (
                <VolumeX className="w-4 h-4" strokeWidth={1.75} />
              ) : (
                <Volume2 className="w-4 h-4" strokeWidth={1.75} />
              )}
            </button>
            <input
              type="range"
              min={0}
              max={1}
              step={0.01}
              value={displayVolume}
              onChange={(e) => onChangeVolume(Number(e.target.value))}
              aria-label="Âm lượng"
              className="bloose-slider bloose-slider-ink flex-1"
            />
            <span className="text-[11px] font-mono tabular-nums text-[#858E9C] w-8 text-right shrink-0">
              {Math.round(displayVolume * 100)}%
            </span>
          </div>
        </div>

        {/* Row 2: Seek progress bar (or live indicator) */}
        <div className="flex items-center gap-3 min-w-0">
          {isLive ? (
            <span className="text-xs font-medium text-[#2563EB]">
              {source?.localAudioSuppressed
                ? 'Live · Đã tắt tiếng gốc'
                : 'Live · Tắt tiếng tab gốc nếu bị vang'}
            </span>
          ) : (
            <>
              <span className="text-xs font-mono tabular-nums text-[#858E9C] w-9 text-right shrink-0">
                {formatTime(currentTime)}
              </span>
              <input
                type="range"
                min={0}
                max={Math.max(0.1, duration)}
                step={0.05}
                value={Math.min(currentTime, duration)}
                onChange={(e) => onSeek(Number(e.target.value))}
                disabled={duration <= 0}
                aria-label="Vị trí phát"
                className="bloose-slider bloose-slider-ink flex-1"
              />
              <span className="text-xs font-mono tabular-nums text-[#858E9C] w-9 shrink-0">
                {formatTime(duration)}
              </span>
            </>
          )}
        </div>

        {/* Row 3 (mobile only): Full-width unclipped volume bar */}
        <div className="flex sm:hidden items-center gap-2.5 pt-1 min-w-0">
          <button
            type="button"
            onClick={onToggleMute}
            aria-label={isMuted || volume === 0 ? 'Bật âm' : 'Tắt âm'}
            className="p-1.5 min-w-[36px] min-h-[36px] flex items-center justify-center rounded-lg text-[#5C6470] hover:text-[#111318] hover:bg-[#ECEFF4] transition-colors shrink-0 cursor-pointer"
          >
            {isMuted || volume === 0 ? (
              <VolumeX className="w-4 h-4" strokeWidth={1.75} />
            ) : (
              <Volume2 className="w-4 h-4" strokeWidth={1.75} />
            )}
          </button>
          <input
            type="range"
            min={0}
            max={1}
            step={0.01}
            value={displayVolume}
            onChange={(e) => onChangeVolume(Number(e.target.value))}
            aria-label="Âm lượng"
            className="bloose-slider bloose-slider-ink flex-1"
          />
          <span className="text-xs font-mono tabular-nums text-[#858E9C] w-9 text-right shrink-0">
            {Math.round(displayVolume * 100)}%
          </span>
        </div>
      </div>
    </section>
  );
};
