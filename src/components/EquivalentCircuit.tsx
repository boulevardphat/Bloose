import React from 'react';
import type { FaultPreset } from '../types/audio';

interface EquivalentCircuitProps {
  circuitMode: FaultPreset['circuitMode'];
  contactResistanceOhm: number;
  a11: number;
  a12: number;
  a21: number;
  a22: number;
}

export const EquivalentCircuit: React.FC<EquivalentCircuitProps> = ({
  circuitMode,
  contactResistanceOhm,
  a11,
  a12,
  a21,
  a22,
}) => {
  const isTipOpen = circuitMode === 'tip_open';
  const isRingOpen = circuitMode === 'ring_open';
  const isGndOpen = circuitMode === 'gnd_open' || circuitMode === 'mismatch';
  const isMonoShort = circuitMode === 'mono_short';
  const isMismatch = circuitMode === 'mismatch';
  const isIntermittent = circuitMode === 'intermittent';

  const statusText = (() => {
    switch (circuitMode) {
      case 'normal':
        return 'Mạch chuẩn: Hai driver L & R hồi tiếp chung qua mass GND.';
      case 'tip_open':
        return 'Hở nhánh L (Tip): Chỉ còn nguồn R đi qua driver R xuống mass.';
      case 'ring_open':
        return 'Hở nhánh R (Ring1): Chỉ còn nguồn L đi qua driver L xuống mass.';
      case 'gnd_open':
        return 'Mất mass chung: Hai driver L & R mắc nối tiếp giữa nguồn L và R (L − R).';
      case 'mismatch':
        return 'Sai chuẩn CTIA↔OMTP: Chân GND đi vòng qua trở kháng micro, tạo mạch nối tiếp ngược pha.';
      case 'mono_short':
        return 'Chập Tip–Ring: Hai cực L và R nối tắt về mono (L + R).';
      case 'intermittent':
        return 'Oxy hóa chập chờn: Điện trở tiếp xúc R_c biến thiên mạnh gây rò kênh và ngắt quãng.';
    }
  })();

  const lLineColor = isTipOpen ? '#EF4444' : isMonoShort ? '#F97316' : '#38BDF8';
  const rLineColor = isRingOpen ? '#EF4444' : isMonoShort ? '#F97316' : '#38BDF8';
  const gndColor = isGndOpen ? '#EF4444' : isIntermittent ? '#E5A93B' : '#34D399';

  return (
    <div className="bg-[#111419] border border-[#262C36] p-4 flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="font-display text-sm font-semibold tracking-wide text-[#ECEFF4]">
          Sơ đồ mạch tương đương · Equivalent Circuit
        </h3>
        <span className="text-[11px] font-mono tabular-nums text-[#9BA5B4]">
          R_contact: <strong className="text-[#E5A93B]">{contactResistanceOhm} Ω</strong>
        </span>
      </div>

      <div className="bg-[#0A0C0F] border border-[#202630] p-2 overflow-x-auto">
        <svg viewBox="0 0 640 165" className="w-full min-w-[460px] h-auto block" aria-label="Sơ đồ mạch điện tương đương jack 3.5 mm">
          {/* Left Out Terminal */}
          <rect x="16" y="40" width="84" height="32" fill="#171B22" stroke="#37404E" />
          <text x="58" y="60" fill="#ECEFF4" fontSize="11" fontFamily="IBM Plex Mono, monospace" textAnchor="middle">
            Left Out
          </text>

          {/* Left wire -> L driver */}
          <line
            x1="100"
            y1="56"
            x2="165"
            y2="56"
            stroke={lLineColor}
            strokeWidth="2"
            strokeDasharray={isTipOpen ? '5 4' : undefined}
          />
          {isTipOpen && (
            <text x="132" y="46" fill="#EF4444" fontSize="11" fontFamily="IBM Plex Mono, monospace" textAnchor="middle">
              × HỞ
            </text>
          )}

          {/* L Driver box */}
          <rect
            x="165"
            y="34"
            width="108"
            height="44"
            fill="#141922"
            stroke={isTipOpen ? '#EF4444' : '#38BDF8'}
            strokeWidth="1.5"
          />
          <text x="219" y="53" fill="#ECEFF4" fontSize="11" fontWeight="600" fontFamily="IBM Plex Mono, monospace" textAnchor="middle">
            L-Driver
          </text>
          <text x="219" y="69" fill="#9BA5B4" fontSize="10" fontFamily="IBM Plex Mono, monospace" textAnchor="middle">
            ~32 Ω {isGndOpen ? '(+)' : ''}
          </text>

          {/* Center return node */}
          <line x1="273" y1="56" x2="367" y2="56" stroke={isGndOpen ? '#E5A93B' : '#9BA5B4'} strokeWidth="2" />
          <rect x="316" y="52" width="8" height="8" fill={gndColor} />

          {/* R Driver box */}
          <rect
            x="367"
            y="34"
            width="108"
            height="44"
            fill="#141922"
            stroke={isRingOpen ? '#EF4444' : isGndOpen ? '#E5A93B' : '#38BDF8'}
            strokeWidth="1.5"
          />
          <text x="421" y="53" fill="#ECEFF4" fontSize="11" fontWeight="600" fontFamily="IBM Plex Mono, monospace" textAnchor="middle">
            R-Driver
          </text>
          <text x="421" y="69" fill={isGndOpen ? '#E5A93B' : '#9BA5B4'} fontSize="10" fontFamily="IBM Plex Mono, monospace" textAnchor="middle">
            ~32 Ω {isGndOpen ? '(−)' : ''}
          </text>

          {/* Right wire -> Right Out */}
          <line
            x1="475"
            y1="56"
            x2="540"
            y2="56"
            stroke={rLineColor}
            strokeWidth="2"
            strokeDasharray={isRingOpen ? '5 4' : undefined}
          />
          {isRingOpen && (
            <text x="508" y="46" fill="#EF4444" fontSize="11" fontFamily="IBM Plex Mono, monospace" textAnchor="middle">
              × HỞ
            </text>
          )}

          {/* Right Out Terminal */}
          <rect x="540" y="40" width="84" height="32" fill="#171B22" stroke="#37404E" />
          <text x="582" y="60" fill="#ECEFF4" fontSize="11" fontFamily="IBM Plex Mono, monospace" textAnchor="middle">
            Right Out
          </text>

          {/* Mono bridge jumper */}
          {isMonoShort && (
            <g>
              <path d="M 124 56 L 124 16 L 516 16 L 516 56" fill="none" stroke="#F97316" strokeWidth="2" strokeDasharray="6 3" />
              <text x="320" y="13" fill="#F97316" fontSize="10" fontFamily="IBM Plex Mono, monospace" textAnchor="middle">
                CHẬP TIP–RING (MONO L+R)
              </text>
            </g>
          )}

          {/* Ground path */}
          <line
            x1="320"
            y1="60"
            x2="320"
            y2={isGndOpen ? '92' : '122'}
            stroke={gndColor}
            strokeWidth="2"
            strokeDasharray={isGndOpen ? '4 4' : undefined}
          />

          {isMismatch && (
            <g>
              <rect x="275" y="92" width="90" height="22" fill="#1A150E" stroke="#E5A93B" strokeWidth="1" />
              <text x="320" y="107" fill="#E5A93B" fontSize="10" fontFamily="IBM Plex Mono, monospace" textAnchor="middle">
                MIC ~2.2kΩ
              </text>
            </g>
          )}

          {isGndOpen && !isMismatch && (
            <text x="320" y="110" fill="#EF4444" fontSize="11" fontFamily="IBM Plex Mono, monospace" textAnchor="middle">
              × NO GND (NỐI TIẾP L−R)
            </text>
          )}

          {/* Ground symbol */}
          <g stroke={gndColor} strokeWidth="2" opacity={isGndOpen && !isMismatch ? 0.35 : 1}>
            <line x1="298" y1="126" x2="342" y2="126" />
            <line x1="306" y1="133" x2="334" y2="133" />
            <line x1="314" y1="140" x2="326" y2="140" />
          </g>
          <text x="320" y="156" fill="#9BA5B4" fontSize="10" fontFamily="IBM Plex Mono, monospace" textAnchor="middle">
            SLEEVE / GND
          </text>
        </svg>
      </div>

      {/* Live mathematical matrix formula */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs font-mono text-[#9BA5B4]">
        <span>{statusText}</span>
        <span className="tabular-nums text-[#ECEFF4] whitespace-nowrap shrink-0">
          y_L={a11.toFixed(2)}L{a12 >= 0 ? '+' : ''}{a12.toFixed(2)}R · y_R={a21.toFixed(2)}L{a22 >= 0 ? '+' : ''}{a22.toFixed(2)}R
        </span>
      </div>
    </div>
  );
};
