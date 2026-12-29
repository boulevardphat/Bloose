import React, { useRef, useState } from 'react';
import { FAULT_PRESETS, JACK_DETENTS, findNearestDetent } from '../lib/presets';
import type {
  BypassMode,
  ConnectorType,
  ContactStatus,
  FaultPreset,
  FaultPresetId,
  PoleContacts,
  WiringStandard,
} from '../types/audio';

interface JackStageProps {
  connector: ConnectorType;
  wiring: WiringStandard;
  depth: number;
  contacts: PoleContacts;
  bypassMode: BypassMode;
  activePresetId: FaultPresetId;
  snapMode: boolean;
  stageLabel: string;
  stageDesc: string;
  isPlaying: boolean;
  onChangeConnector: (c: ConnectorType) => void;
  onChangeWiring: (w: WiringStandard) => void;
  onChangeDepth: (d: number) => void;
  onChangeBypass: (m: BypassMode) => void;
  onToggleSnapMode: () => void;
  onSelectPreset: (preset: FaultPreset) => void;
  onSelectDetent: (presetId: Exclude<FaultPresetId, 'custom'>) => void;
}

const CONTACT_COLOR: Record<ContactStatus, string> = {
  contact: '#10B981',
  partial: '#F59E0B',
  short: '#EA580C',
  open: '#CBD5E1',
};

export const JackStage: React.FC<JackStageProps> = ({
  connector,
  wiring,
  depth,
  contacts,
  bypassMode,
  activePresetId,
  snapMode,
  stageLabel,
  stageDesc,
  isPlaying,
  onChangeConnector,
  onChangeWiring,
  onChangeDepth,
  onChangeBypass,
  onToggleSnapMode,
  onSelectPreset,
  onSelectDetent,
}) => {
  const svgRef = useRef<SVGSVGElement | null>(null);
  const [dragging, setDragging] = useState(false);
  const dragStartRef = useRef<{ clientX: number; startDepth: number } | null>(null);

  const maxTravelPx = 224;
  const offsetX = depth * maxTravelPx;
  const isTrrs = connector === 'TRRS';
  const sleeveRole = isTrrs ? (wiring === 'CTIA' ? 'GND' : 'MIC') : 'GND';
  const ring2Role = isTrrs ? (wiring === 'CTIA' ? 'MIC' : 'GND') : '';

  const stepDetent = (delta: 1 | -1) => {
    const currentIdx = JACK_DETENTS.findIndex((d) => d.presetId === activePresetId);
    const baseIdx =
      currentIdx >= 0
        ? currentIdx
        : JACK_DETENTS.findIndex((d) => d.presetId === findNearestDetent(depth).presetId);
    const nextIdx = Math.max(0, Math.min(JACK_DETENTS.length - 1, baseIdx + delta));
    onSelectDetent(JACK_DETENTS[nextIdx].presetId);
  };

  const handlePointerDown = (e: React.PointerEvent<SVGGElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    setDragging(true);
    dragStartRef.current = { clientX: e.clientX, startDepth: depth };
  };

  const handlePointerMove = (e: React.PointerEvent<SVGGElement>) => {
    if (!dragging || !dragStartRef.current || !svgRef.current) return;
    const rect = svgRef.current.getBoundingClientRect();
    const scale = 720 / Math.max(1, rect.width);
    const deltaSvgX = (e.clientX - dragStartRef.current.clientX) * scale;
    const rawDepth = Math.max(0, Math.min(1, dragStartRef.current.startDepth + deltaSvgX / maxTravelPx));
    if (snapMode) {
      const detent = findNearestDetent(rawDepth);
      if (detent.presetId !== activePresetId) {
        onSelectDetent(detent.presetId);
      }
    } else {
      onChangeDepth(Number(rawDepth.toFixed(3)));
    }
  };

  const handlePointerUp = (e: React.PointerEvent<SVGGElement>) => {
    if (!dragging) return;
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      // ignore
    }
    setDragging(false);
    dragStartRef.current = null;
  };

  const pinTipX = 166;
  const pinRing1X = 224;
  const pinRing2X = 278;
  const pinSleeveX = 336;

  return (
    <section
      id="jack"
      className="surface-card rounded-3xl p-5 sm:p-7 flex flex-col gap-5"
      aria-label="Mô phỏng cắm lỏng jack 3.5 mm"
    >
      {/* Clean top row: state headline + instant A/B toggle */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="min-w-0">
          <div className="flex items-center gap-2.5">
            <h1 className="font-display text-2xl sm:text-[28px] font-bold tracking-tight text-[#111318] leading-tight">
              {bypassMode === 'A' ? 'Âm thanh gốc' : stageLabel}
            </h1>
            {isPlaying && (
              <span
                className="inline-flex items-end gap-[2.5px] h-4 shrink-0"
                aria-hidden="true"
              >
                <span className="w-[3px] h-full rounded-full bg-[#2563EB] origin-bottom animate-eq-1" />
                <span className="w-[3px] h-full rounded-full bg-[#2563EB] origin-bottom animate-eq-2" />
                <span className="w-[3px] h-full rounded-full bg-[#2563EB] origin-bottom animate-eq-3" />
              </span>
            )}
          </div>
          <p className="text-sm text-[#5C6470] mt-1">
            {bypassMode === 'A' ? 'Đang nghe trực tiếp tín hiệu chưa mô phỏng' : stageDesc}
          </p>
        </div>

        {/* Instant A/B Segmented Switch */}
        <div
          className="inline-flex self-start sm:self-center p-1 rounded-xl bg-[#F1F3F7] shrink-0"
          role="group"
          aria-label="So sánh âm gốc và mô phỏng"
        >
          <button
            type="button"
            onClick={() => onChangeBypass('A')}
            className={`px-4 py-2 min-h-[40px] text-sm font-medium rounded-lg transition-all whitespace-nowrap shrink-0 cursor-pointer ${
              bypassMode === 'A'
                ? 'bg-white text-[#111318] shadow-sm'
                : 'text-[#5C6470] hover:text-[#111318]'
            }`}
          >
            Gốc
          </button>
          <button
            type="button"
            onClick={() => onChangeBypass('B')}
            className={`px-4 py-2 min-h-[40px] text-sm font-medium rounded-lg transition-all whitespace-nowrap shrink-0 cursor-pointer ${
              bypassMode === 'B'
                ? 'bg-[#2563EB] text-white shadow-sm'
                : 'text-[#5C6470] hover:text-[#111318]'
            }`}
          >
            Mô phỏng
          </button>
        </div>
      </div>

      {/* Luminous Light-Mode 3.5 mm Jack Cutaway */}
      <div className="jack-well rounded-2xl px-3 sm:px-6 pt-5 pb-4 select-none overflow-hidden">
        <svg
          ref={svgRef}
          viewBox="0 0 720 198"
          className="w-full h-auto block"
          role="img"
          aria-label="Kéo đầu cắm jack 3.5 mm sang phải hoặc sang trái"
        >
          <defs>
            <clipPath id="jackStageClip">
              <rect x="0" y="0" width="720" height="198" rx="10" />
            </clipPath>
            <linearGradient id="blooseBrass" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#F0DCAA" />
              <stop offset="28%" stopColor="#FAF0D4" />
              <stop offset="68%" stopColor="#C9A255" />
              <stop offset="100%" stopColor="#A6823B" />
            </linearGradient>
            <linearGradient id="blooseShell" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#FFFFFF" />
              <stop offset="100%" stopColor="#EAEDF2" />
            </linearGradient>
            <linearGradient id="blooseGrip" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#3B4250" />
              <stop offset="25%" stopColor="#262B35" />
              <stop offset="85%" stopColor="#14171D" />
              <stop offset="100%" stopColor="#0E1014" />
            </linearGradient>
            <filter id="plugShadow" x="-10%" y="-20%" width="120%" height="160%">
              <feDropShadow dx="0" dy="8" stdDeviation="7" floodColor="#111318" floodOpacity="0.14" />
            </filter>
          </defs>

          <g clipPath="url(#jackStageClip)">

          {/* Subtle clickable detent track at top */}
          <line x1="128" y1="16" x2={128 + maxTravelPx} y2="16" stroke="#DCE1E9" strokeWidth="2" strokeLinecap="round" />
          {JACK_DETENTS.map((detent) => {
            const tx = 128 + detent.depth * maxTravelPx;
            const isActive = activePresetId === detent.presetId;
            return (
              <g
                key={detent.presetId}
                onClick={() => onSelectDetent(detent.presetId)}
                style={{ cursor: 'pointer' }}
              >
                <circle cx={tx} cy="16" r="12" fill="transparent" />
                <circle
                  cx={tx}
                  cy="16"
                  r={isActive ? 5 : 3}
                  fill={isActive ? '#2563EB' : '#B9C2D0'}
                  style={{ transition: 'r 160ms ease, fill 160ms ease' }}
                />
              </g>
            );
          })}

          {/* Machined Aluminum Socket Chassis */}
          <rect
            x="24"
            y="44"
            width="352"
            height="118"
            rx="18"
            fill="url(#blooseShell)"
            stroke="#D6DCE6"
            strokeWidth="1.5"
          />
          {/* Inner cavity */}
          <rect x="114" y="72" width="262" height="62" rx="8" fill="#E3E7EE" />
          <rect x="114" y="72" width="262" height="10" rx="4" fill="#D5DBE5" opacity="0.7" />

          {/* Minimal spring-leaf contact pins */}
          {[
            { x: pinTipX, label: 'L', status: contacts.tip, top: true },
            { x: pinRing1X, label: 'R', status: contacts.ring1, top: true },
            ...(isTrrs ? [{ x: pinRing2X, label: ring2Role === 'MIC' ? 'M' : 'G', status: contacts.ring2, top: true }] : []),
            { x: pinSleeveX, label: sleeveRole === 'MIC' ? 'M' : 'G', status: contacts.sleeve, top: false },
          ].map((pin) => {
            const color = CONTACT_COLOR[pin.status];
            return pin.top ? (
              <g key={pin.x}>
                <line x1={pin.x} y1="44" x2={pin.x} y2="79" stroke={color} strokeWidth="2.5" strokeLinecap="round" />
                <circle cx={pin.x} cy="80" r="4.5" fill={color} />
                <text
                  x={pin.x}
                  y="37"
                  fill="#5C6470"
                  fontSize="10"
                  fontWeight="600"
                  fontFamily="IBM Plex Mono, monospace"
                  textAnchor="middle"
                >
                  {pin.label}
                </text>
              </g>
            ) : (
              <g key={pin.x}>
                <line x1={pin.x} y1="127" x2={pin.x} y2="162" stroke={color} strokeWidth="2.5" strokeLinecap="round" />
                <circle cx={pin.x} cy="126" r="4.5" fill={color} />
                <text
                  x={pin.x}
                  y="179"
                  fill="#5C6470"
                  fontSize="10"
                  fontWeight="600"
                  fontFamily="IBM Plex Mono, monospace"
                  textAnchor="middle"
                >
                  {pin.label}
                </text>
              </g>
            );
          })}

          {/* Subtle short arc when Tip & Ring are bridged */}
          {contacts.tip === 'short' && contacts.ring1 === 'short' && (
            <path
              d={`M ${pinTipX} 80 Q ${(pinTipX + pinRing1X) / 2} 96 ${pinRing1X} 80`}
              fill="none"
              stroke="#EA580C"
              strokeWidth="2.5"
              strokeDasharray="4 3"
              strokeLinecap="round"
            />
          )}

          {/* Subtle brand etching on socket */}
          <text
            x="48"
            y="107"
            fill="#94A0B2"
            fontSize="11"
            fontWeight="600"
            fontFamily="IBM Plex Mono, monospace"
            letterSpacing="0.06em"
          >
            3.5
          </text>

          {/* Draggable Plug Assembly */}
          <g
            transform={`translate(${offsetX}, 0)`}
            filter="url(#plugShadow)"
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            onPointerCancel={handlePointerUp}
            style={{
              cursor: dragging ? 'grabbing' : 'grab',
              touchAction: 'none',
              transition:
                dragging && !snapMode ? 'none' : 'transform 220ms cubic-bezier(0.22, 1, 0.36, 1)',
            }}
            role="slider"
            aria-label="Đầu cắm jack 3.5 mm"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={Math.round(depth * 100)}
            tabIndex={0}
            onKeyDown={(e) => {
              if (e.key === 'ArrowRight' || e.key === 'ArrowUp') {
                e.preventDefault();
                if (snapMode) stepDetent(1);
                else onChangeDepth(Math.min(1, Number((depth + 0.05).toFixed(2))));
              } else if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') {
                e.preventDefault();
                if (snapMode) stepDetent(-1);
                else onChangeDepth(Math.max(0, Number((depth - 0.05).toFixed(2))));
              }
            }}
          >
            {/* Brass tip */}
            <path
              d="M132,103 L152,85 L176,85 L176,121 L152,121 Z"
              fill="url(#blooseBrass)"
              stroke="#9D7A35"
              strokeWidth="0.75"
            />
            <rect x="176" y="91" width="10" height="24" fill="#A9853B" />

            {/* Insulator 1 */}
            <rect x="186" y="84" width="8" height="38" fill="#181B22" />

            {/* Ring 1 */}
            <rect
              x="194"
              y="84"
              width="52"
              height="38"
              fill="url(#blooseBrass)"
              stroke="#9D7A35"
              strokeWidth="0.75"
            />

            {/* Insulator 2 */}
            <rect x="246" y="84" width="8" height="38" fill="#181B22" />

            {isTrrs ? (
              <>
                <rect
                  x="254"
                  y="84"
                  width="42"
                  height="38"
                  fill="url(#blooseBrass)"
                  stroke="#9D7A35"
                  strokeWidth="0.75"
                />
                <rect x="296" y="84" width="8" height="38" fill="#181B22" />
                <rect
                  x="304"
                  y="84"
                  width="70"
                  height="38"
                  fill="url(#blooseBrass)"
                  stroke="#9D7A35"
                  strokeWidth="0.75"
                />
              </>
            ) : (
              <rect
                x="254"
                y="84"
                width="120"
                height="38"
                fill="url(#blooseBrass)"
                stroke="#9D7A35"
                strokeWidth="0.75"
              />
            )}

            {/* Machined dark grip housing */}
            <rect x="374" y="75" width="14" height="56" rx="2" fill="#4B5563" />
            <rect x="388" y="62" width="106" height="82" rx="12" fill="url(#blooseGrip)" />
            {/* Signature Bloose cobalt ring */}
            <rect x="398" y="62" width="6" height="82" fill={dragging ? '#60A5FA' : '#2563EB'} />
            {/* Subtle grip ridges */}
            {[424, 434, 444, 454, 464, 474].map((gx) => (
              <line
                key={gx}
                x1={gx}
                y1="76"
                x2={gx}
                y2="130"
                stroke="#FFFFFF"
                strokeOpacity="0.1"
                strokeWidth="2"
                strokeLinecap="round"
              />
            ))}
            {/* Strain relief & braided cable */}
            <rect x="494" y="86" width="24" height="34" rx="5" fill="#1F242D" />
            <line x1="518" y1="103" x2="720" y2="103" stroke="#2B313C" strokeWidth="10" strokeLinecap="round" />
            <line x1="518" y1="101" x2="720" y2="101" stroke="#4B5563" strokeWidth="1.5" strokeLinecap="round" />
          </g>

          {/* Front socket collar lip */}
          <rect x="366" y="44" width="11" height="28" rx="4" fill="#CBD5E1" />
          <rect x="366" y="134" width="11" height="28" rx="4" fill="#CBD5E1" />
          </g>
        </svg>

        {/* Smooth scrubber + minimal controls */}
        <div className="mt-4 flex flex-col sm:flex-row sm:items-center gap-3">
          <div className="flex items-center gap-3 flex-1 min-w-0">
            <span className="text-xs font-mono tabular-nums text-[#5C6470] w-9 text-right shrink-0">
              {Math.round(depth * 100)}%
            </span>
            <input
              type="range"
              min={0}
              max={1}
              step={0.01}
              value={depth}
              onChange={(e) => {
                const raw = Number(e.target.value);
                if (snapMode) {
                  onSelectDetent(findNearestDetent(raw).presetId);
                } else {
                  onChangeDepth(raw);
                }
              }}
              className="bloose-slider flex-1"
              aria-label="Độ rút jack 3.5 mm"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={onToggleSnapMode}
              aria-pressed={snapMode}
              className={`px-3 py-1.5 min-h-[36px] text-xs font-medium rounded-lg transition-colors whitespace-nowrap cursor-pointer ${
                snapMode
                  ? 'bg-[#EFF4FF] text-[#1D4ED8]'
                  : 'bg-[#ECEFF4] text-[#5C6470] hover:text-[#111318]'
              }`}
            >
              {snapMode ? 'Khớp nấc' : 'Kéo tự do'}
            </button>

            <div className="inline-flex rounded-lg bg-[#ECEFF4] p-0.5" role="group" aria-label="Loại jack">
              {(['TRS', 'TRRS'] as ConnectorType[]).map((c) => (
                <button
                  key={c}
                  type="button"
                  onClick={() => onChangeConnector(c)}
                  className={`px-2.5 py-1 min-h-[32px] text-xs font-medium rounded-md transition-all whitespace-nowrap cursor-pointer ${
                    connector === c ? 'bg-white text-[#111318] shadow-xs' : 'text-[#5C6470]'
                  }`}
                >
                  {c}
                </button>
              ))}
            </div>

            {isTrrs && (
              <div className="inline-flex rounded-lg bg-[#ECEFF4] p-0.5" role="group" aria-label="Chuẩn dây">
                {(['CTIA', 'OMTP'] as WiringStandard[]).map((w) => (
                  <button
                    key={w}
                    type="button"
                    onClick={() => onChangeWiring(w)}
                    className={`px-2.5 py-1 min-h-[32px] text-xs font-medium rounded-md transition-all whitespace-nowrap cursor-pointer ${
                      wiring === w ? 'bg-white text-[#111318] shadow-xs' : 'text-[#5C6470]'
                    }`}
                  >
                    {w}
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* 7 clean, one-tap presets */}
      <div
        className="flex flex-wrap gap-2"
        role="group"
        aria-label="Chọn nhanh trạng thái cắm jack"
      >
        {FAULT_PRESETS.map((preset) => {
          const active = activePresetId === preset.id;
          return (
            <button
              key={preset.id}
              type="button"
              onClick={() => onSelectPreset(preset)}
              className={`flex-1 min-w-[98px] px-3 py-2.5 min-h-[44px] text-sm font-medium rounded-xl transition-all whitespace-nowrap cursor-pointer ${
                active
                  ? 'bg-[#111318] text-white shadow-sm'
                  : 'bg-[#F5F6F8] text-[#323842] hover:bg-[#EBEEF3]'
              }`}
            >
              {preset.label}
            </button>
          );
        })}
      </div>
    </section>
  );
};
