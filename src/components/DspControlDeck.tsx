import React, { useState } from 'react';
import { RotateCcw, Save, Trash2 } from 'lucide-react';
import { FAULT_PRESETS } from '../lib/presets';
import type {
  DspMatrixParams,
  FaultPreset,
  FaultPresetId,
  SavedCustomPreset,
} from '../types/audio';

interface DspControlDeckProps {
  activePresetId: FaultPresetId;
  params: DspMatrixParams;
  savedPresets: SavedCustomPreset[];
  onSelectPreset: (preset: FaultPreset) => void;
  onUpdateParam: <K extends keyof DspMatrixParams>(key: K, value: DspMatrixParams[K]) => void;
  onResetMatrix: () => void;
  onSaveCustomPreset: (name: string) => void;
  onApplyCustomPreset: (preset: SavedCustomPreset) => void;
  onDeleteCustomPreset: (id: string) => void;
}

const MATRIX_CELLS: Array<{
  key: 'a11' | 'a12' | 'a21' | 'a22';
  label: string;
  desc: string;
}> = [
  { key: 'a11', label: 'a₁₁', desc: 'L → L' },
  { key: 'a12', label: 'a₁₂', desc: 'R → L' },
  { key: 'a21', label: 'a₂₁', desc: 'L → R' },
  { key: 'a22', label: 'a₂₂', desc: 'R → R' },
];

export const DspControlDeck: React.FC<DspControlDeckProps> = ({
  activePresetId,
  params,
  savedPresets,
  onSelectPreset,
  onUpdateParam,
  onResetMatrix,
  onSaveCustomPreset,
  onApplyCustomPreset,
  onDeleteCustomPreset,
}) => {
  const [presetName, setPresetName] = useState('');
  const [showSaveRow, setShowSaveRow] = useState(false);

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = presetName.trim();
    if (!cleaned) return;
    onSaveCustomPreset(cleaned);
    setPresetName('');
    setShowSaveRow(false);
  };

  return (
    <aside
      id="dsp-matrix"
      className="bg-[#111419] border border-[#262C36] flex flex-col"
      aria-label="Bảng điều khiển preset lỗi và ma trận DSP 2×2"
    >
      {/* Section 1: Fault Presets */}
      <div className="p-4 border-b border-[#262C36]">
        <div className="flex items-center justify-between gap-2 mb-3">
          <h2 className="font-display text-sm font-semibold tracking-wide text-[#ECEFF4]">
            Tình huống lỗi jack · Fault Presets
          </h2>
          <span className="text-[11px] font-mono text-[#7C8798]">7 mẫu chuẩn</span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-1 gap-1.5">
          {FAULT_PRESETS.map((preset) => {
            const active = activePresetId === preset.id;
            return (
              <button
                key={preset.id}
                type="button"
                onClick={() => onSelectPreset(preset)}
                className={`w-full text-left px-3 py-2 border transition-colors cursor-pointer ${
                  active
                    ? 'bg-[#1D180F] border-[#E5A93B] text-[#ECEFF4]'
                    : 'bg-[#0D1014] border-[#202630] text-[#CBD5E1] hover:border-[#37404E] hover:bg-[#14181F]'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold truncate">
                    {preset.nameVi}
                    <span className="font-normal text-[#7C8798]"> · {preset.nameEn}</span>
                  </span>
                  <span
                    className={`text-[10px] font-mono whitespace-nowrap shrink-0 ${
                      active ? 'text-[#E5A93B]' : 'text-[#6B7686]'
                    }`}
                  >
                    {preset.centerImpact}
                  </span>
                </div>
              </button>
            );
          })}
        </div>

        {/* Custom Saved Presets (localStorage) */}
        {savedPresets.length > 0 && (
          <div className="mt-3 pt-3 border-t border-[#202630]">
            <div className="text-[11px] font-mono text-[#7C8798] mb-1.5">
              Cấu hình đã lưu · Saved
            </div>
            <div className="flex flex-col gap-1">
              {savedPresets.map((sp) => (
                <div
                  key={sp.id}
                  className="flex items-stretch border border-[#202630] bg-[#0D1014]"
                >
                  <button
                    type="button"
                    onClick={() => onApplyCustomPreset(sp)}
                    className="flex-1 text-left px-2.5 py-1.5 text-xs font-mono text-[#CBD5E1] hover:text-[#E5A93B] truncate cursor-pointer"
                  >
                    {sp.name} · {sp.connector} ({Math.round(sp.depth * 100)}%)
                  </button>
                  <button
                    type="button"
                    onClick={() => onDeleteCustomPreset(sp.id)}
                    aria-label={`Xóa cấu hình ${sp.name}`}
                    className="px-2 border-l border-[#202630] text-[#7C8798] hover:text-[#EF4444] transition-colors cursor-pointer"
                  >
                    <Trash2 className="w-3 h-3" />
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Section 2: 2x2 DSP Matrix Editor */}
      <div className="p-4 border-b border-[#262C36]">
        <div className="flex items-center justify-between gap-2 mb-3">
          <div>
            <h3 className="font-display text-sm font-semibold tracking-wide text-[#ECEFF4]">
              Ma trận DSP 2×2
            </h3>
            <p className="text-[11px] font-mono text-[#7C8798]">
              y_L = a₁₁L + a₁₂R · y_R = a₂₁L + a₂₂R
            </p>
          </div>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setShowSaveRow((v) => !v)}
              title="Lưu preset hiện tại"
              aria-label="Lưu preset hiện tại"
              className="p-1.5 border border-[#262C36] text-[#9BA5B4] hover:text-[#E5A93B] hover:border-[#E5A93B] transition-colors cursor-pointer"
            >
              <Save className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={onResetMatrix}
              title="Đặt lại về mặc định (Cắm kín)"
              aria-label="Đặt lại ma trận"
              className="p-1.5 border border-[#262C36] text-[#9BA5B4] hover:text-[#ECEFF4] hover:border-[#37404E] transition-colors cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        {showSaveRow && (
          <form onSubmit={handleSave} className="mb-3 flex items-stretch gap-1">
            <input
              type="text"
              value={presetName}
              onChange={(e) => setPresetName(e.target.value)}
              placeholder="Tên preset (vd: Tai nghe A)"
              maxLength={32}
              className="flex-1 bg-[#0A0C0F] border border-[#37404E] px-2.5 py-1.5 text-xs font-mono text-[#ECEFF4] placeholder:text-[#6B7686] focus:border-[#E5A93B] focus:outline-none"
            />
            <button
              type="submit"
              className="px-3 py-1.5 text-xs font-mono font-semibold bg-[#E5A93B] text-[#0A0C0F] hover:bg-[#F0BA52] cursor-pointer"
            >
              Lưu
            </button>
          </form>
        )}

        <div className="grid grid-cols-2 gap-2.5">
          {MATRIX_CELLS.map((cell) => {
            const val = params[cell.key];
            const isNegative = val < -0.01;
            return (
              <div
                key={cell.key}
                className="bg-[#0A0C0F] border border-[#202630] p-2.5 flex flex-col gap-1.5"
              >
                <div className="flex items-center justify-between text-[11px] font-mono">
                  <span className="text-[#ECEFF4] font-semibold">
                    {cell.label}{' '}
                    <span className="text-[#6B7686] font-normal">({cell.desc})</span>
                  </span>
                  <span
                    className={`tabular-nums font-semibold ${
                      isNegative ? 'text-[#E5A93B]' : 'text-[#38BDF8]'
                    }`}
                  >
                    {val >= 0 ? `+${val.toFixed(2)}` : val.toFixed(2)}
                  </span>
                </div>
                <input
                  type="range"
                  min={-1.5}
                  max={1.5}
                  step={0.02}
                  value={val}
                  onChange={(e) => onUpdateParam(cell.key, Number(e.target.value))}
                  aria-label={`Hệ số ma trận ${cell.label}`}
                  className={`lab-slider w-full ${isNegative ? '' : 'lab-slider-cyan'}`}
                />
              </div>
            );
          })}
        </div>
      </div>

      {/* Section 3: Analog Fault Modifiers */}
      <div className="p-4 flex flex-col gap-3">
        <h3 className="font-display text-sm font-semibold tracking-wide text-[#ECEFF4]">
          Đặc tính tiếp xúc analog · Analog Faults
        </h3>

        <SliderRow
          id="param-resistance"
          label="Trở kháng tiếp xúc · R_contact"
          valueLabel={`${params.contactResistanceOhm} Ω`}
          min={0}
          max={200}
          step={1}
          value={params.contactResistanceOhm}
          onChange={(v) => onUpdateParam('contactResistanceOhm', v)}
        />
        <SliderRow
          id="param-eq-gain"
          label={`Màu âm trở kháng · EQ (${params.eqFreqHz} Hz)`}
          valueLabel={`${params.eqGainDb >= 0 ? '+' : ''}${params.eqGainDb.toFixed(1)} dB`}
          min={-12}
          max={12}
          step={0.5}
          value={params.eqGainDb}
          onChange={(v) => onUpdateParam('eqGainDb', v)}
        />
        <SliderRow
          id="param-eq-freq"
          label="Tần số cộng hưởng · EQ Freq"
          valueLabel={`${params.eqFreqHz} Hz`}
          min={200}
          max={6000}
          step={50}
          value={params.eqFreqHz}
          onChange={(v) => onUpdateParam('eqFreqHz', v)}
        />
        <SliderRow
          id="param-delay"
          label="Độ trễ lệch pha · Phase Lag"
          valueLabel={`${params.phaseDelayMs.toFixed(2)} ms`}
          min={0}
          max={8}
          step={0.05}
          value={params.phaseDelayMs}
          onChange={(v) => onUpdateParam('phaseDelayMs', v)}
        />
        <SliderRow
          id="param-crackle"
          label="Tiếng lách tách · Crackle"
          valueLabel={`${Math.round(params.crackleLevel * 100)}%`}
          min={0}
          max={1}
          step={0.02}
          value={params.crackleLevel}
          onChange={(v) => onUpdateParam('crackleLevel', v)}
        />
        <SliderRow
          id="param-dropout"
          label="Tần suất ngắt quãng · Dropout"
          valueLabel={`${Math.round(params.dropoutRate * 100)}%`}
          min={0}
          max={1}
          step={0.02}
          value={params.dropoutRate}
          onChange={(v) => onUpdateParam('dropoutRate', v)}
        />
      </div>
    </aside>
  );
};

interface SliderRowProps {
  id: string;
  label: string;
  valueLabel: string;
  min: number;
  max: number;
  step: number;
  value: number;
  onChange: (val: number) => void;
}

const SliderRow: React.FC<SliderRowProps> = ({
  id,
  label,
  valueLabel,
  min,
  max,
  step,
  value,
  onChange,
}) => (
  <div className="flex flex-col gap-1">
    <div className="flex items-center justify-between text-[11px] font-mono">
      <label htmlFor={id} className="text-[#9BA5B4] truncate">
        {label}
      </label>
      <span className="tabular-nums text-[#ECEFF4] shrink-0 ml-2">{valueLabel}</span>
    </div>
    <input
      id={id}
      type="range"
      min={min}
      max={max}
      step={step}
      value={value}
      onChange={(e) => onChange(Number(e.target.value))}
      className="lab-slider w-full"
    />
  </div>
);
