import React, { useRef, useState } from 'react';
import { JACK_DETENTS, findNearestDetent } from '../lib/presets';
import type {
  BypassMode,
  ConnectorType,
  ContactStatus,
  FaultPresetId,
  PoleContacts,
  WiringStandard,
} from '../types/audio';

interface JackStageProps {
  connector: ConnectorType;
  wiring: WiringStandard;
  depth: number; // 0 = seated, 1 = pulled out
  contacts: PoleContacts;
  bypassMode: BypassMode;
  activePresetId: FaultPresetId;
  snapMode: boolean;
  stageLabelVi: string;
  stageLabelEn: string;
  onChangeConnector: (c: ConnectorType) => void;
  onChangeWiring: (w: WiringStandard) => void;
  onChangeDepth: (d: number) => void;
  onChangeBypass: (m: BypassMode) => void;
  onToggleSnapMode: () => void;
  onSelectDetent: (presetId: Exclude<FaultPresetId, 'custom'>) => void;
}

const CONTACT_META: Record<ContactStatus, { glyph: string; label: string; colorClass: string; stroke: string }> = {
  contact: {
    glyph: '●',
    label: 'Tiếp xúc · OK',
    colorClass: 'text-[#34D399]',
    stroke: '#34D399',
  },
  partial: {
    glyph: '▲',
    label: 'Chập chờn · Loose',
    colorClass: 'text-[#E5A93B]',
    stroke: '#E5A93B',
  },
  short: {
    glyph: '⇄',
    label: 'Chập cực · Short',
    colorClass: 'text-[#F97316]',
    stroke: '#F97316',
  },
  open: {
    glyph: '×',
    label: 'Hở mạch · Open',
    colorClass: 'text-[#EF4444]',
    stroke: '#EF4444',
  },
};

export const JackStage: React.FC<JackStageProps> = ({
  connector,
  wiring,
  depth,
  contacts,
  bypassMode,
  activePresetId,
  snapMode,
  stageLabelVi,
  stageLabelEn,
  onChangeConnector,
  onChangeWiring,
  onChangeDepth,
  onChangeBypass,
  onToggleSnapMode,
  onSelectDetent,
}) => {
  const svgRef = useRef<SVGSVGElement | null>(null);
  const [dragging, setDragging] = useState(false);
  const dragStartRef = useRef<{ clientX: number; startDepth: number } | null>(null);

  // Plug horizontal translation: depth=0 -> seated inside socket; depth=1 -> pulled 228px right
  const maxTravelPx = 228;
  const offsetX = depth * maxTravelPx;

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
    const viewBoxWidth = 760;
    const scale = viewBoxWidth / Math.max(1, rect.width);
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
    if (dragging) {
      try {
        e.currentTarget.releasePointerCapture(e.pointerId);
      } catch {
        // ignore
      }
      setDragging(false);
      dragStartRef.current = null;
    }
  };

  const isTrrs = connector === 'TRRS';
  const sleeveRole = isTrrs ? (wiring === 'CTIA' ? 'GND' : 'MIC') : 'GND';
  const ring2Role = isTrrs ? (wiring === 'CTIA' ? 'MIC' : 'GND') : 'N/A';

  const poleRows: Array<{
    key: string;
    name: string;
    signal: string;
    status: ContactStatus;
  }> = [
    { key: 'tip', name: 'Tip (Đầu)', signal: 'L · Left', status: contacts.tip },
    { key: 'ring1', name: 'Ring 1', signal: 'R · Right', status: contacts.ring1 },
    ...(isTrrs
      ? [{ key: 'ring2', name: 'Ring 2', signal: ring2Role, status: contacts.ring2 }]
      : []),
    { key: 'sleeve', name: 'Sleeve (Thân)', signal: sleeveRole, status: contacts.sleeve },
  ];

  // Seated socket spring pin X positions (inside socket cavity)
  const pinTipX = 188;
  const pinRing1X = 248;
  const pinRing2X = 304;
  const pinSleeveX = 362;

  return (
    <section
      id="simulator"
      className="bg-[#111419] border border-[#262C36] flex flex-col"
      aria-label="Khu vực mô phỏng vật lý jack 3.5 mm"
    >
      {/* Top stage toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 border-b border-[#262C36]">
        <div className="flex items-center gap-3 min-w-0">
          <h2 className="font-display text-base font-semibold tracking-wide text-[#ECEFF4] whitespace-nowrap">
            Cắt lớp jack 3.5 mm
          </h2>
          <span className="text-[#4B5563]" aria-hidden="true">·</span>
          <span className="text-xs font-mono text-[#9BA5B4] truncate">
            {stageLabelVi} / {stageLabelEn}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Connector selector */}
          <div className="flex border border-[#262C36] bg-[#0A0C0F]" role="group" aria-label="Loại jack">
            {(['TRS', 'TRRS'] as ConnectorType[]).map((c) => (
              <button
                key={c}
                type="button"
                onClick={() => onChangeConnector(c)}
                className={`px-3 py-1.5 text-xs font-mono font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  connector === c
                    ? 'bg-[#222833] text-[#ECEFF4]'
                    : 'text-[#8B95A5] hover:text-[#ECEFF4]'
                }`}
              >
                {c === 'TRS' ? 'TRS 3 cực' : 'TRRS 4 cực'}
              </button>
            ))}
          </div>

          {/* Wiring standard */}
          <div className="flex border border-[#262C36] bg-[#0A0C0F]" role="group" aria-label="Chuẩn đấu dây">
            {(['CTIA', 'OMTP'] as WiringStandard[]).map((w) => (
              <button
                key={w}
                type="button"
                disabled={connector === 'TRS'}
                onClick={() => onChangeWiring(w)}
                className={`px-2.5 py-1.5 text-xs font-mono font-medium transition-colors whitespace-nowrap shrink-0 ${
                  connector === 'TRS'
                    ? 'text-[#4B5563] cursor-not-allowed'
                    : wiring === w
                      ? 'bg-[#222833] text-[#E5A93B] cursor-pointer'
                      : 'text-[#8B95A5] hover:text-[#ECEFF4] cursor-pointer'
                }`}
              >
                {w}
              </button>
            ))}
          </div>

          {/* Instant A/B Bypass Switch */}
          <div className="flex border border-[#37404E] bg-[#0A0C0F]" role="group" aria-label="So sánh A/B">
            <button
              type="button"
              onClick={() => onChangeBypass('A')}
              className={`px-3 py-1.5 text-xs font-mono font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                bypassMode === 'A'
                  ? 'bg-[#38BDF8] text-[#0A0C0F]'
                  : 'text-[#9BA5B4] hover:text-[#ECEFF4]'
              }`}
            >
              A · Gốc
            </button>
            <button
              type="button"
              onClick={() => onChangeBypass('B')}
              className={`px-3 py-1.5 text-xs font-mono font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                bypassMode === 'B'
                  ? 'bg-[#E5A93B] text-[#0A0C0F]'
                  : 'text-[#9BA5B4] hover:text-[#ECEFF4]'
              }`}
            >
              B · Mô phỏng
            </button>
          </div>
        </div>
      </div>

      {/* Interactive SVG Jack Cutaway */}
      <div className="relative lab-grid-bg px-4 pt-4 pb-3 select-none overflow-x-auto">
        <div className="flex items-center justify-between text-[11px] font-mono text-[#7C8798] mb-1">
          <span>← Đẩy vào để cắm kín (0%)</span>
          <span>Kéo đầu cắm sang phải để rút lỏng →</span>
        </div>

        <svg
          ref={svgRef}
          viewBox="0 0 760 220"
          className="w-full min-w-[540px] h-auto block"
          role="img"
          aria-label="Sơ đồ cắt lớp ổ cắm và đầu jack 3.5 mm có thể kéo rút"
        >
          <defs>
            <linearGradient id="brassMetal" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#D7B26D" />
              <stop offset="35%" stopColor="#F0D49B" />
              <stop offset="70%" stopColor="#A67E38" />
              <stop offset="100%" stopColor="#7C5C24" />
            </linearGradient>
            <linearGradient id="barrelMetal" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#4B5563" />
              <stop offset="30%" stopColor="#6B7280" />
              <stop offset="75%" stopColor="#1F2937" />
              <stop offset="100%" stopColor="#111827" />
            </linearGradient>
            <clipPath id="socketClip">
              <rect x="80" y="34" width="330" height="150" />
            </clipPath>
          </defs>

          {/* Discrete Fault Detent Ticks (Clickable directly on SVG) */}
          {JACK_DETENTS.map((detent, idx) => {
            const tx = 148 + detent.depth * maxTravelPx;
            const isActive = activePresetId === detent.presetId;
            return (
              <g
                key={detent.presetId}
                onClick={() => onSelectDetent(detent.presetId)}
                style={{ cursor: 'pointer' }}
              >
                <line
                  x1={tx}
                  y1="14"
                  x2={tx}
                  y2="28"
                  stroke={isActive ? '#E5A93B' : '#37404E'}
                  strokeWidth={isActive ? '2.5' : '1'}
                />
                {isActive && (
                  <rect x={tx - 3} y="24" width="6" height="6" fill="#E5A93B" />
                )}
                <text
                  x={tx}
                  y="10"
                  fill={isActive ? '#E5A93B' : '#7C8798'}
                  fontSize="9.5"
                  fontWeight={isActive ? '600' : '400'}
                  fontFamily="IBM Plex Mono, monospace"
                  textAnchor="middle"
                >
                  N{idx + 1}
                </text>
              </g>
            );
          })}

          {/* Socket Chassis (Left fixed unit) */}
          <rect x="20" y="42" width="390" height="136" fill="#0F1318" stroke="#37404E" strokeWidth="1.5" />
          {/* Inner cavity */}
          <rect x="130" y="74" width="280" height="72" fill="#07090C" stroke="#262C36" strokeWidth="1" />
          {/* Chassis label */}
          <text x="34" y="64" fill="#9BA5B4" fontSize="11" fontFamily="IBM Plex Mono, monospace">
            Ổ CẮM 3.5 MM ({connector})
          </text>
          <text x="34" y="164" fill="#6B7686" fontSize="10" fontFamily="IBM Plex Mono, monospace">
            DAC / AMP SOCKET
          </text>

          {/* Socket inner spring-leaf contact pins (top rail) */}
          {/* Tip contact pin */}
          <g>
            <line x1={pinTipX} y1="42" x2={pinTipX} y2="83" stroke={CONTACT_META[contacts.tip].stroke} strokeWidth="2" />
            <path
              d={`M ${pinTipX - 10} 75 L ${pinTipX} 86 L ${pinTipX + 10} 75`}
              fill="none"
              stroke={CONTACT_META[contacts.tip].stroke}
              strokeWidth="2.5"
            />
            <text x={pinTipX} y="36" fill={CONTACT_META[contacts.tip].stroke} fontSize="10" fontFamily="IBM Plex Mono, monospace" textAnchor="middle">
              L (Tip)
            </text>
          </g>

          {/* Ring 1 contact pin */}
          <g>
            <line x1={pinRing1X} y1="42" x2={pinRing1X} y2="83" stroke={CONTACT_META[contacts.ring1].stroke} strokeWidth="2" />
            <path
              d={`M ${pinRing1X - 10} 75 L ${pinRing1X} 86 L ${pinRing1X + 10} 75`}
              fill="none"
              stroke={CONTACT_META[contacts.ring1].stroke}
              strokeWidth="2.5"
            />
            <text x={pinRing1X} y="36" fill={CONTACT_META[contacts.ring1].stroke} fontSize="10" fontFamily="IBM Plex Mono, monospace" textAnchor="middle">
              R (Ring1)
            </text>
          </g>

          {/* Ring 2 contact pin (only TRRS) */}
          {isTrrs && (
            <g>
              <line x1={pinRing2X} y1="42" x2={pinRing2X} y2="83" stroke={CONTACT_META[contacts.ring2].stroke} strokeWidth="2" />
              <path
                d={`M ${pinRing2X - 9} 75 L ${pinRing2X} 86 L ${pinRing2X + 9} 75`}
                fill="none"
                stroke={CONTACT_META[contacts.ring2].stroke}
                strokeWidth="2.5"
              />
              <text x={pinRing2X} y="36" fill={CONTACT_META[contacts.ring2].stroke} fontSize="10" fontFamily="IBM Plex Mono, monospace" textAnchor="middle">
                {ring2Role}
              </text>
            </g>
          )}

          {/* Sleeve contact pin (bottom rail for clarity) */}
          <g>
            <line x1={pinSleeveX} y1="138" x2={pinSleeveX} y2="178" stroke={CONTACT_META[contacts.sleeve].stroke} strokeWidth="2" />
            <path
              d={`M ${pinSleeveX - 10} 146 L ${pinSleeveX} 135 L ${pinSleeveX + 10} 146`}
              fill="none"
              stroke={CONTACT_META[contacts.sleeve].stroke}
              strokeWidth="2.5"
            />
            <text x={pinSleeveX} y="196" fill={CONTACT_META[contacts.sleeve].stroke} fontSize="10" fontFamily="IBM Plex Mono, monospace" textAnchor="middle">
              {sleeveRole} (Sleeve)
            </text>
          </g>

          {/* Tip-Ring short arc indicator when bridged */}
          {contacts.tip === 'short' && contacts.ring1 === 'short' && (
            <path
              d={`M ${pinTipX} 86 Q ${(pinTipX + pinRing1X) / 2} 102 ${pinRing1X} 86`}
              fill="none"
              stroke="#F97316"
              strokeWidth="2"
              strokeDasharray="4 2"
            />
          )}

          {/* Draggable 3.5 mm Plug Assembly */}
          <g
            transform={`translate(${offsetX}, 0)`}
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            onPointerCancel={handlePointerUp}
            style={{
              cursor: dragging ? 'grabbing' : 'grab',
              transition: dragging && !snapMode ? 'none' : 'transform 160ms cubic-bezier(0.16, 1, 0.3, 1)',
            }}
            role="slider"
            aria-label="Đầu jack 3.5 mm"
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
            {/* Tip (cone + neck) */}
            <polygon points="154,110 174,90 198,90 198,130 174,130" fill="url(#brassMetal)" stroke="#0A0C0F" strokeWidth="1" />
            <rect x="198" y="96" width="12" height="28" fill="#1E242D" stroke="#0A0C0F" strokeWidth="1" />

            {/* Insulator Ring 1 */}
            <rect x="210" y="88" width="9" height="44" fill="#0A0C0F" />

            {/* Ring 1 (R) */}
            <rect x="219" y="88" width="54" height="44" fill="url(#brassMetal)" stroke="#0A0C0F" strokeWidth="1" />

            {/* Insulator Ring 2 */}
            <rect x="273" y="88" width="9" height="44" fill="#0A0C0F" />

            {/* Ring 2 (if TRRS) or extended Sleeve (if TRS) */}
            {isTrrs ? (
              <>
                <rect x="282" y="88" width="44" height="44" fill="url(#brassMetal)" stroke="#0A0C0F" strokeWidth="1" />
                <rect x="326" y="88" width="9" height="44" fill="#0A0C0F" />
                <rect x="335" y="88" width="75" height="44" fill="url(#brassMetal)" stroke="#0A0C0F" strokeWidth="1" />
              </>
            ) : (
              <rect x="282" y="88" width="128" height="44" fill="url(#brassMetal)" stroke="#0A0C0F" strokeWidth="1" />
            )}

            {/* Band micro-labels inside brass */}
            <text x="182" y="114" fill="#111419" fontSize="11" fontWeight="700" fontFamily="IBM Plex Mono, monospace" textAnchor="middle">
              T
            </text>
            <text x="246" y="114" fill="#111419" fontSize="11" fontWeight="700" fontFamily="IBM Plex Mono, monospace" textAnchor="middle">
              R1
            </text>
            {isTrrs ? (
              <>
                <text x="304" y="114" fill="#111419" fontSize="11" fontWeight="700" fontFamily="IBM Plex Mono, monospace" textAnchor="middle">
                  R2
                </text>
                <text x="372" y="114" fill="#111419" fontSize="11" fontWeight="700" fontFamily="IBM Plex Mono, monospace" textAnchor="middle">
                  S
                </text>
              </>
            ) : (
              <text x="346" y="114" fill="#111419" fontSize="11" fontWeight="700" fontFamily="IBM Plex Mono, monospace" textAnchor="middle">
                S (GND)
              </text>
            )}

            {/* Connector collar & grip barrel */}
            <rect x="410" y="78" width="18" height="64" fill="#2A313D" stroke="#0A0C0F" strokeWidth="1" />
            <rect x="428" y="64" width="104" height="92" fill="url(#barrelMetal)" stroke="#4B5563" strokeWidth="1.2" />
            {/* Knurling grip grooves */}
            {[442, 452, 462, 472, 482, 492, 502, 512].map((gx) => (
              <line key={gx} x1={gx} y1="74" x2={gx} y2="146" stroke="#111419" strokeWidth="2" />
            ))}
            {/* Active amber grip stripe */}
            <rect x="428" y="64" width="5" height="92" fill={dragging ? '#F0BA52' : '#E5A93B'} />
            {/* Strain relief & cable */}
            <rect x="532" y="90" width="28" height="40" fill="#1F242D" stroke="#37404E" strokeWidth="1" />
            <line x1="560" y1="110" x2="758" y2="110" stroke="#2D3542" strokeWidth="12" />
            <line x1="560" y1="108" x2="758" y2="108" stroke="#475569" strokeWidth="2" />
          </g>

          {/* Socket Front Bezel (overlay right lip) */}
          <rect x="398" y="42" width="14" height="32" fill="#2D3542" stroke="#4B5563" strokeWidth="1" />
          <rect x="398" y="146" width="14" height="32" fill="#2D3542" stroke="#4B5563" strokeWidth="1" />
        </svg>

        {/* Interactive 7-notch fault rail */}
        <div
          className="mt-2 grid grid-cols-4 sm:grid-cols-7 gap-1"
          role="group"
          aria-label="Chọn nhanh theo từng nấc lỗi jack"
        >
          {JACK_DETENTS.map((detent, idx) => {
            const active = activePresetId === detent.presetId;
            return (
              <button
                key={detent.presetId}
                type="button"
                onClick={() => onSelectDetent(detent.presetId)}
                className={`px-2 py-1.5 text-[11px] font-mono border transition-colors whitespace-nowrap truncate cursor-pointer ${
                  active
                    ? 'bg-[#E5A93B] border-[#E5A93B] text-[#0A0C0F] font-semibold'
                    : 'bg-[#0D1014] border-[#262C36] text-[#9BA5B4] hover:border-[#E5A93B] hover:text-[#ECEFF4]'
                }`}
              >
                {idx + 1}. {detent.shortLabel}
              </button>
            );
          })}
        </div>

        {/* Fine depth scrubber + Snap Detent toggle */}
        <div className="mt-3 pt-3 border-t border-[#202630] flex flex-col sm:flex-row sm:items-center gap-3">
          <div className="flex items-center justify-between sm:justify-start gap-3 min-w-[175px]">
            <label htmlFor="jack-depth-slider" className="text-xs font-mono text-[#9BA5B4] whitespace-nowrap">
              Độ cắm lỏng · Depth
            </label>
            <span className="text-sm font-mono font-semibold tabular-nums text-[#E5A93B]">
              {Math.round(depth * 100)}%
            </span>
          </div>
          <input
            id="jack-depth-slider"
            type="range"
            min={0}
            max={1}
            step={0.01}
            value={depth}
            onChange={(e) => {
              const raw = Number(e.target.value);
              if (snapMode) {
                const detent = findNearestDetent(raw);
                onSelectDetent(detent.presetId);
              } else {
                onChangeDepth(raw);
              }
            }}
            className="lab-slider flex-1"
            aria-label="Thanh trượt độ cắm lỏng jack 3.5 mm"
          />
          <button
            type="button"
            onClick={onToggleSnapMode}
            aria-pressed={snapMode}
            className={`px-3 py-1.5 text-xs font-mono border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              snapMode
                ? 'bg-[#1D180F] border-[#E5A93B] text-[#E5A93B]'
                : 'bg-[#0D1014] border-[#37404E] text-[#9BA5B4] hover:text-[#ECEFF4]'
            }`}
          >
            {snapMode ? 'Khóa nấc · Bật' : 'Kéo tự do'}
          </button>
          <button
            type="button"
            onClick={() => onSelectDetent('seated')}
            className="px-3 py-1.5 text-xs font-mono border border-[#37404E] text-[#ECEFF4] hover:border-[#E5A93B] hover:text-[#E5A93B] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            Cắm kín · Seat
          </button>
        </div>
      </div>

      {/* Live pole contact readout table */}
      <div className="grid grid-cols-2 md:grid-cols-4 border-t border-[#262C36] divide-y md:divide-y-0 md:divide-x divide-[#262C36] bg-[#0D1014]">
        {poleRows.map((pole) => {
          const meta = CONTACT_META[pole.status];
          return (
            <div key={pole.key} className="px-3.5 py-2.5 flex flex-col gap-0.5">
              <div className="flex items-center justify-between text-[11px] font-mono text-[#7C8798]">
                <span>{pole.name}</span>
                <span>{pole.signal}</span>
              </div>
              <div className={`text-xs font-mono font-medium ${meta.colorClass}`}>
                <span aria-hidden="true" className="mr-1.5">
                  {meta.glyph}
                </span>
                {meta.label}
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
};
