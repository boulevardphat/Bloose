import React, { useEffect, useRef, useState } from 'react';
import { audioEngine } from '../lib/jackAudioEngine';
import type { BypassMode, LiveTelemetry } from '../types/audio';

interface OscilloscopeTrayProps {
  isPlaying: boolean;
  bypassMode: BypassMode;
}

const INITIAL_TELEMETRY: LiveTelemetry = {
  peakLeftDb: -60,
  peakRightDb: -60,
  midLevel: 0,
  sideLevel: 0,
  correlation: 1,
  centerReductionDb: 0,
};

function dbToPercent(db: number): number {
  return Math.max(0, Math.min(100, ((db + 60) / 66) * 100));
}

export const OscilloscopeTray: React.FC<OscilloscopeTrayProps> = ({ isPlaying, bypassMode }) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [telemetry, setTelemetry] = useState<LiveTelemetry>(INITIAL_TELEMETRY);
  const frameRef = useRef<number | null>(null);
  const lastUiUpdateRef = useRef(0);

  useEffect(() => {
    const draw = (ts: number) => {
      const canvas = canvasRef.current;
      const { inL, inR, outL, outR, telemetry: nextTel } = audioEngine.sampleWaveforms();

      if (canvas) {
        const dpr = Math.min(2, window.devicePixelRatio || 1);
        const cssW = canvas.clientWidth;
        const cssH = canvas.clientHeight;
        if (canvas.width !== Math.round(cssW * dpr) || canvas.height !== Math.round(cssH * dpr)) {
          canvas.width = Math.round(cssW * dpr);
          canvas.height = Math.round(cssH * dpr);
        }

        const ctx = canvas.getContext('2d');
        if (ctx) {
          ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
          ctx.fillStyle = '#07090C';
          ctx.fillRect(0, 0, cssW, cssH);

          // Grid lines
          ctx.strokeStyle = 'rgba(255,255,255,0.06)';
          ctx.lineWidth = 1;
          for (let i = 1; i < 4; i++) {
            const y = (cssH / 4) * i;
            ctx.beginPath();
            ctx.moveTo(0, y);
            ctx.lineTo(cssW, y);
            ctx.stroke();
          }
          for (let i = 1; i < 8; i++) {
            const x = (cssW / 8) * i;
            ctx.beginPath();
            ctx.moveTo(x, 0);
            ctx.lineTo(x, cssH);
            ctx.stroke();
          }

          // Zero centerline
          ctx.strokeStyle = 'rgba(255,255,255,0.14)';
          ctx.beginPath();
          ctx.moveTo(0, cssH / 2);
          ctx.lineTo(cssW, cssH / 2);
          ctx.stroke();

          const n = inL.length;
          const stepX = cssW / (n - 1);

          // Reference Input Wave (mono sum L+R/2) in Cyan
          ctx.strokeStyle = 'rgba(56, 189, 248, 0.55)';
          ctx.lineWidth = 1.4;
          ctx.beginPath();
          for (let i = 0; i < n; i++) {
            const v = (inL[i] + inR[i]) * 0.5;
            const y = cssH / 2 - v * (cssH * 0.42);
            if (i === 0) ctx.moveTo(0, y);
            else ctx.lineTo(i * stepX, y);
          }
          ctx.stroke();

          // Active Output Wave (mono sum L+R/2) in Amber (or bright Cyan when Bypassed)
          ctx.strokeStyle = bypassMode === 'A' ? '#38BDF8' : '#E5A93B';
          ctx.lineWidth = 2;
          ctx.beginPath();
          for (let i = 0; i < n; i++) {
            const v = (outL[i] + outR[i]) * 0.5;
            const y = cssH / 2 - v * (cssH * 0.42);
            if (i === 0) ctx.moveTo(0, y);
            else ctx.lineTo(i * stepX, y);
          }
          ctx.stroke();
        }
      }

      if (ts - lastUiUpdateRef.current > 65) {
        setTelemetry(nextTel);
        lastUiUpdateRef.current = ts;
      }

      frameRef.current = window.requestAnimationFrame(draw);
    };

    frameRef.current = window.requestAnimationFrame(draw);
    return () => {
      if (frameRef.current !== null) {
        window.cancelAnimationFrame(frameRef.current);
      }
    };
  }, [bypassMode]);

  const corrPercent = ((telemetry.correlation + 1) / 2) * 100;
  const corrLabel =
    !isPlaying
      ? 'Chờ phát'
      : telemetry.correlation < -0.3
        ? 'Ngược pha · Triệt vocal'
        : telemetry.correlation > 0.65
          ? 'Đồng pha · Center rõ'
          : 'Stereo rộng';

  return (
    <section
      className="bg-[#111419] border border-[#262C36] grid grid-cols-1 lg:grid-cols-12"
      aria-label="Dao động ký và đồng hồ đo âm thanh"
    >
      {/* Dual Oscilloscope Canvas */}
      <div className="lg:col-span-7 p-4 border-b lg:border-b-0 lg:border-r border-[#262C36] flex flex-col gap-2">
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-mono">
          <span className="font-display text-sm font-semibold text-[#ECEFF4]">
            Dao động ký kép · Dual Oscilloscope
          </span>
          <div className="flex items-center gap-4 text-[11px]">
            <span className="text-[#38BDF8]">━ Gốc (Input)</span>
            <span className={bypassMode === 'A' ? 'text-[#38BDF8]' : 'text-[#E5A93B]'}>
              ━ Đầu ra ({bypassMode === 'A' ? 'A · Bypass' : 'B · Mô phỏng'})
            </span>
          </div>
        </div>
        <div className="border border-[#202630] bg-[#07090C] h-[144px] w-full">
          <canvas ref={canvasRef} className="w-full h-full block" />
        </div>
      </div>

      {/* Meters & Phase Correlation */}
      <div className="lg:col-span-5 p-4 flex flex-col justify-between gap-3">
        {/* Peak L/R dB */}
        <div className="flex flex-col gap-1.5">
          <div className="flex items-center justify-between text-[11px] font-mono text-[#9BA5B4]">
            <span>Mức đỉnh · Peak dB (L / R)</span>
            <span className="tabular-nums text-[#ECEFF4]">
              {telemetry.peakLeftDb.toFixed(1)} / {telemetry.peakRightDb.toFixed(1)} dB
            </span>
          </div>
          <div className="flex flex-col gap-1">
            <div className="h-2.5 bg-[#07090C] border border-[#202630] relative">
              <div
                className="h-full bg-[#38BDF8] transition-[width] duration-75"
                style={{ width: `${dbToPercent(telemetry.peakLeftDb)}%` }}
              />
            </div>
            <div className="h-2.5 bg-[#07090C] border border-[#202630] relative">
              <div
                className="h-full bg-[#E5A93B] transition-[width] duration-75"
                style={{ width: `${dbToPercent(telemetry.peakRightDb)}%` }}
              />
            </div>
          </div>
        </div>

        {/* Mid (L+R) vs Side (L-R) balance */}
        <div className="grid grid-cols-2 gap-3 pt-1">
          <div className="bg-[#0A0C0F] border border-[#202630] px-2.5 py-2">
            <div className="flex items-center justify-between text-[10px] font-mono text-[#7C8798] mb-1">
              <span>Mid (L+R)</span>
              <span className="tabular-nums text-[#ECEFF4]">
                {Math.round(telemetry.midLevel * 100)}%
              </span>
            </div>
            <div className="h-1.5 bg-[#171B22]">
              <div
                className="h-full bg-[#34D399]"
                style={{ width: `${Math.min(100, telemetry.midLevel * 100)}%` }}
              />
            </div>
          </div>

          <div className="bg-[#0A0C0F] border border-[#202630] px-2.5 py-2">
            <div className="flex items-center justify-between text-[10px] font-mono text-[#7C8798] mb-1">
              <span>Side (L−R)</span>
              <span className="tabular-nums text-[#ECEFF4]">
                {Math.round(telemetry.sideLevel * 100)}%
              </span>
            </div>
            <div className="h-1.5 bg-[#171B22]">
              <div
                className="h-full bg-[#E5A93B]"
                style={{ width: `${Math.min(100, telemetry.sideLevel * 100)}%` }}
              />
            </div>
          </div>
        </div>

        {/* Phase Correlation Meter */}
        <div className="flex flex-col gap-1">
          <div className="flex items-center justify-between text-[11px] font-mono">
            <span className="text-[#9BA5B4]">Tương quan pha · {corrLabel}</span>
            <span className="tabular-nums text-[#ECEFF4]">
              {telemetry.correlation >= 0 ? `+${telemetry.correlation.toFixed(2)}` : telemetry.correlation.toFixed(2)}
            </span>
          </div>
          <div className="h-2.5 bg-[#07090C] border border-[#202630] relative">
            <div className="absolute left-1/2 top-0 bottom-0 w-px bg-[#4B5563]" />
            <div
              className="absolute top-0 bottom-0 w-2 -ml-1 transition-[left] duration-75"
              style={{
                left: `${corrPercent}%`,
                backgroundColor: telemetry.correlation < -0.2 ? '#EF4444' : telemetry.correlation > 0.5 ? '#34D399' : '#E5A93B',
              }}
            />
          </div>
          <div className="flex justify-between text-[10px] font-mono text-[#6B7686]">
            <span>−1 (L=−R)</span>
            <span>Δ Mid: {telemetry.centerReductionDb.toFixed(1)} dB</span>
            <span>+1 (L=R)</span>
          </div>
        </div>
      </div>
    </section>
  );
};
