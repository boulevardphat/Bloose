import type { DemoTrackId } from '../types/audio';

export interface DemoTrackMeta {
  id: DemoTrackId;
  titleVi: string;
  titleEn: string;
  descVi: string;
  durationSec: number;
}

export const DEMO_TRACKS: DemoTrackMeta[] = [
  {
    id: 'vocal_backing',
    titleVi: 'Vocal giữa + Nhạc nền stereo',
    titleEn: 'Center Vocal + Stereo Backing',
    descVi: 'Giọng hát formant & bass khóa giữa (L=R); hợp âm, bè và hi-hat trải rộng hai bên.',
    durationSec: 12,
  },
  {
    id: 'channel_phase',
    titleVi: 'Đo kênh L/R & Quét pha',
    titleEn: 'L/R Channel ID & Phase Sweep',
    descVi: 'Thử lần lượt Trái → Phải → Giữa (L=R) → Ngược pha (L=−R) và sóng quét sin.',
    durationSec: 10,
  },
  {
    id: 'pink_stereo',
    titleVi: 'Nhiễu hồng stereo (Lab)',
    titleEn: 'Pink Noise + Center Pulse',
    descVi: 'Nền nhiễu hồng hai kênh độc lập kèm nhịp dải mid khóa giữa để kiểm chứng Mid/Side.',
    durationSec: 10,
  },
];

function createPinkFilterState() {
  return { b0: 0, b1: 0, b2: 0, b3: 0, b4: 0, b5: 0, b6: 0 };
}

function stepPink(s: ReturnType<typeof createPinkFilterState>, white: number): number {
  s.b0 = 0.99886 * s.b0 + white * 0.0555179;
  s.b1 = 0.99332 * s.b1 + white * 0.0750759;
  s.b2 = 0.96900 * s.b2 + white * 0.1538520;
  s.b3 = 0.86650 * s.b3 + white * 0.3104856;
  s.b4 = 0.55000 * s.b4 + white * 0.5329522;
  s.b5 = -0.7616 * s.b5 - white * 0.0168980;
  const out = (s.b0 + s.b1 + s.b2 + s.b3 + s.b4 + s.b5 + s.b6 + white * 0.5362) * 0.085;
  s.b6 = white * 0.115926;
  return out;
}

export function generateDemoBuffer(ctx: BaseAudioContext, id: DemoTrackId): AudioBuffer {
  const sr = ctx.sampleRate;
  const meta = DEMO_TRACKS.find((t) => t.id === id) ?? DEMO_TRACKS[0];
  const length = Math.floor(sr * meta.durationSec);
  const buffer = ctx.createBuffer(2, length, sr);
  const left = buffer.getChannelData(0);
  const right = buffer.getChannelData(1);

  if (id === 'vocal_backing') {
    // Musical key: A minor (MIDI notes)
    const melody = [
      { t0: 0.5, t1: 1.7, freq: 440 },
      { t0: 1.8, t1: 2.7, freq: 523.25 },
      { t0: 2.8, t1: 3.9, freq: 493.88 },
      { t0: 4.1, t1: 5.5, freq: 392 },
      { t0: 6.0, t1: 7.2, freq: 440 },
      { t0: 7.3, t1: 8.3, freq: 587.33 },
      { t0: 8.4, t1: 9.7, freq: 523.25 },
      { t0: 9.9, t1: 11.4, freq: 440 },
    ];
    const chords = [
      [220, 261.63, 329.63],   // Am
      [174.61, 220, 261.63],   // F
      [196, 246.94, 293.66],   // G
      [164.81, 196, 246.94],   // Em
    ];

    let vocalPhase = 0;
    let vocalFormant1 = 0;
    let vocalFormant2 = 0;
    let bassPhase = 0;

    for (let i = 0; i < length; i++) {
      const t = i / sr;

      // 1) CENTER (L === R): Lead vocal-like formant melody
      let vocal = 0;
      for (const note of melody) {
        if (t >= note.t0 && t < note.t1) {
          const nt = t - note.t0;
          const dur = note.t1 - note.t0;
          const env = Math.min(1, nt / 0.08) * Math.min(1, (dur - nt) / 0.12);
          const vibrato = 1 + 0.006 * Math.sin(2 * Math.PI * 5.2 * nt);
          const f = note.freq * vibrato;
          vocalPhase += (2 * Math.PI * f) / sr;
          vocalFormant1 += (2 * Math.PI * (f * 2)) / sr;
          vocalFormant2 += (2 * Math.PI * (f * 3)) / sr;
          const raw =
            0.55 * Math.sin(vocalPhase) +
            0.3 * Math.sin(vocalFormant1 + 0.2) +
            0.18 * Math.sin(vocalFormant2);
          // Gentle vocal formant breath envelope
          vocal = raw * env * (0.85 + 0.15 * Math.sin(2 * Math.PI * 3.1 * nt)) * 0.36;
          break;
        }
      }

      // 2) CENTER (L === R): Kick drum on every 0.5s beat
      const beatTime = t % 0.5;
      const kickEnv = Math.exp(-beatTime * 16);
      const kickFreq = 52 + 115 * Math.exp(-beatTime * 28);
      const kick = Math.sin(2 * Math.PI * kickFreq * beatTime) * kickEnv * 0.24;

      // 3) CENTER (L === R): Mono bass
      const barIdx = Math.floor(t / 3) % chords.length;
      const bassFreq = chords[barIdx][0] * 0.5;
      bassPhase += (2 * Math.PI * bassFreq) / sr;
      const bass = (Math.sin(bassPhase) + 0.25 * Math.sin(2 * bassPhase)) * 0.16;

      const centerMono = vocal + kick + bass;

      // 4) WIDE STEREO SIDES: Panned arpeggiated pad & harmony (strong L-R content)
      const chord = chords[barIdx];
      const padL =
        0.09 * Math.sin(2 * Math.PI * chord[0] * t) +
        0.08 * Math.sin(2 * Math.PI * chord[1] * 2 * t + 0.4) +
        0.06 * Math.sin(2 * Math.PI * chord[2] * 2 * t + 1.1);
      const padR =
        0.09 * Math.sin(2 * Math.PI * chord[0] * 1.004 * t + 2.2) +
        0.08 * Math.sin(2 * Math.PI * chord[1] * 2 * t + 2.7) +
        0.06 * Math.sin(2 * Math.PI * chord[2] * 2 * t - 1.4);

      // Panned stereo arpeggio (alternating hard L / hard R)
      const stepIdx = Math.floor(t * 4);
      const stepT = (t * 4) % 1;
      const arpFreq = chord[stepIdx % chord.length] * 2;
      const arpEnv = Math.exp(-stepT * 6.5);
      const arpSig = Math.sin(2 * Math.PI * arpFreq * t) * arpEnv * 0.16;
      const arpL = stepIdx % 2 === 0 ? arpSig : arpSig * 0.12;
      const arpR = stepIdx % 2 === 1 ? arpSig : arpSig * 0.12;

      // Stereo backing vocal shimmer (slightly opposite phase so it pops when GND lifts)
      const backingEnv = 0.5 + 0.5 * Math.sin(2 * Math.PI * 0.35 * t);
      const backingRaw =
        0.075 * Math.sin(2 * Math.PI * chord[2] * 2 * t) +
        0.055 * Math.sin(2 * Math.PI * chord[1] * 4 * t);
      const backingL = backingRaw * backingEnv;
      const backingR = -backingRaw * backingEnv * 0.92;

      // Off-center shaker/hat
      const hatT = (t + 0.25) % 0.5;
      const hatEnv = Math.exp(-hatT * 42);
      const hatNoiseL = (Math.random() * 2 - 1) * hatEnv * 0.08;
      const hatNoiseR = (Math.random() * 2 - 1) * hatEnv * 0.04;

      left[i] = Math.max(-0.95, Math.min(0.95, centerMono + padL + arpL + backingL + hatNoiseL));
      right[i] = Math.max(-0.95, Math.min(0.95, centerMono + padR + arpR + backingR + hatNoiseR));
    }
    return buffer;
  }

  if (id === 'channel_phase') {
    let sweepPhase = 0;
    for (let i = 0; i < length; i++) {
      const t = i / sr;
      let l = 0;
      let r = 0;
      const env = (localT: number, dur: number) =>
        Math.min(1, localT / 0.04) * Math.min(1, (dur - localT) / 0.05);

      if (t < 1.8) {
        // Left only (440 Hz)
        l = Math.sin(2 * Math.PI * 440 * t) * env(t, 1.8) * 0.5;
      } else if (t < 3.6) {
        // Right only (660 Hz)
        const lt = t - 1.8;
        r = Math.sin(2 * Math.PI * 660 * lt) * env(lt, 1.8) * 0.5;
      } else if (t < 5.6) {
        // Center in-phase (L = R, 523.25 Hz) — vanishes when GND open!
        const lt = t - 3.6;
        const s = Math.sin(2 * Math.PI * 523.25 * lt) * env(lt, 2.0) * 0.42;
        l = s;
        r = s;
      } else if (t < 7.4) {
        // Out of phase (L = -R, 523.25 Hz) — survives when GND open, cancels in mono!
        const lt = t - 5.6;
        const s = Math.sin(2 * Math.PI * 523.25 * lt) * env(lt, 1.8) * 0.42;
        l = s;
        r = -s;
      } else {
        // Log sine sweep (100 Hz -> 4000 Hz) in-phase center
        const lt = t - 7.4;
        const dur = meta.durationSec - 7.4;
        const freq = 100 * Math.pow(40, lt / dur);
        sweepPhase += (2 * Math.PI * freq) / sr;
        const s = Math.sin(sweepPhase) * env(lt, dur) * 0.35;
        l = s;
        r = s;
      }

      left[i] = l;
      right[i] = r;
    }
    return buffer;
  }

  // pink_stereo
  const stateL = createPinkFilterState();
  const stateR = createPinkFilterState();
  for (let i = 0; i < length; i++) {
    const t = i / sr;
    const pL = stepPink(stateL, Math.random() * 2 - 1);
    const pR = stepPink(stateR, Math.random() * 2 - 1);

    // Periodic center 1 kHz vocal-range pulse (L === R)
    const cycle = t % 1.0;
    const pulseEnv = cycle < 0.4 ? Math.sin((cycle / 0.4) * Math.PI) : 0;
    const centerPulse = Math.sin(2 * Math.PI * 1000 * t) * pulseEnv * 0.28;

    left[i] = Math.max(-0.95, Math.min(0.95, pL * 0.65 + centerPulse));
    right[i] = Math.max(-0.95, Math.min(0.95, pR * 0.65 + centerPulse));
  }
  return buffer;
}
