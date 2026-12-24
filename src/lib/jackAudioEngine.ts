import type { BypassMode, DspMatrixParams, LiveTelemetry } from '../types/audio';

export class JackAudioEngine {
  private ctx: AudioContext | null = null;
  private buffer: AudioBuffer | null = null;
  private sourceNode: AudioBufferSourceNode | null = null;
  private liveStream: MediaStream | null = null;
  private liveStreamNode: MediaStreamAudioSourceNode | null = null;

  private masterGain: GainNode | null = null;
  private dryGain: GainNode | null = null;
  private wetGain: GainNode | null = null;
  private g11: GainNode | null = null;
  private g12: GainNode | null = null;
  private g21: GainNode | null = null;
  private g22: GainNode | null = null;
  private eqL: BiquadFilterNode | null = null;
  private eqR: BiquadFilterNode | null = null;
  private delayR: DelayNode | null = null;
  private dropoutGain: GainNode | null = null;
  private crackleGain: GainNode | null = null;
  private crackleSource: AudioBufferSourceNode | null = null;

  private inAnalyserL: AnalyserNode | null = null;
  private inAnalyserR: AnalyserNode | null = null;
  private outAnalyserL: AnalyserNode | null = null;
  private outAnalyserR: AnalyserNode | null = null;

  private isPlaying = false;
  private startOffset = 0;
  private startedAt = 0;
  private dropoutTimer: number | null = null;
  private currentParams: DspMatrixParams | null = null;
  private currentBypass: BypassMode = 'B';
  private currentVolume = 0.8;

  private inBufL = new Float32Array(512);
  private inBufR = new Float32Array(512);
  private outBufL = new Float32Array(512);
  private outBufR = new Float32Array(512);

  public ensureContext(): AudioContext {
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      this.ctx = new AudioCtx();
      this.buildGraph(this.ctx);
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
    return this.ctx;
  }

  private buildGraph(ctx: AudioContext): void {
    const inputSplit = ctx.createChannelSplitter(2);
    const inputMerge = ctx.createChannelMerger(2);

    this.inAnalyserL = ctx.createAnalyser();
    this.inAnalyserR = ctx.createAnalyser();
    this.inAnalyserL.fftSize = 1024;
    this.inAnalyserR.fftSize = 1024;
    this.inAnalyserL.smoothingTimeConstant = 0.5;
    this.inAnalyserR.smoothingTimeConstant = 0.5;

    // 2x2 Matrix nodes
    this.g11 = ctx.createGain();
    this.g12 = ctx.createGain();
    this.g21 = ctx.createGain();
    this.g22 = ctx.createGain();

    this.eqL = ctx.createBiquadFilter();
    this.eqR = ctx.createBiquadFilter();
    this.eqL.type = 'peaking';
    this.eqR.type = 'peaking';
    this.eqL.Q.value = 1.4;
    this.eqR.Q.value = 1.4;

    this.delayR = ctx.createDelay(0.05);
    this.dropoutGain = ctx.createGain();
    this.dropoutGain.gain.value = 1;

    const wetMerge = ctx.createChannelMerger(2);

    // Dry (A) / Wet (B) crossfade buses
    this.dryGain = ctx.createGain();
    this.wetGain = ctx.createGain();
    this.dryGain.gain.value = this.currentBypass === 'A' ? 1 : 0;
    this.wetGain.gain.value = this.currentBypass === 'B' ? 1 : 0;

    // Master bus & safety limiter
    const bus = ctx.createGain();
    const outSplit = ctx.createChannelSplitter(2);
    this.outAnalyserL = ctx.createAnalyser();
    this.outAnalyserR = ctx.createAnalyser();
    this.outAnalyserL.fftSize = 1024;
    this.outAnalyserR.fftSize = 1024;
    this.outAnalyserL.smoothingTimeConstant = 0.45;
    this.outAnalyserR.smoothingTimeConstant = 0.45;

    const limiter = ctx.createDynamicsCompressor();
    limiter.threshold.value = -1.5;
    limiter.knee.value = 6;
    limiter.ratio.value = 10;
    limiter.attack.value = 0.003;
    limiter.release.value = 0.1;

    this.masterGain = ctx.createGain();
    this.masterGain.gain.value = this.currentVolume;

    // Wire Input tap
    this.inSplitNode = inputSplit;
    inputSplit.connect(this.inAnalyserL, 0);
    inputSplit.connect(this.inAnalyserR, 1);

    // Dry path (A)
    inputSplit.connect(inputMerge, 0, 0);
    inputSplit.connect(inputMerge, 1, 1);
    inputMerge.connect(this.dryGain);
    this.dryGain.connect(bus);

    // Wet DSP path (B): 2x2 Matrix
    inputSplit.connect(this.g11, 0);
    inputSplit.connect(this.g12, 1);
    inputSplit.connect(this.g21, 0);
    inputSplit.connect(this.g22, 1);

    this.g11.connect(this.eqL);
    this.g12.connect(this.eqL);
    this.g21.connect(this.eqR);
    this.g22.connect(this.eqR);

    this.eqL.connect(wetMerge, 0, 0);
    this.eqR.connect(this.delayR);
    this.delayR.connect(wetMerge, 0, 1);

    wetMerge.connect(this.dropoutGain);
    this.dropoutGain.connect(this.wetGain);
    this.wetGain.connect(bus);

    // Contact oxidation crackle generator (injected into wet path)
    this.crackleGain = ctx.createGain();
    this.crackleGain.gain.value = 0;
    const crackleFilter = ctx.createBiquadFilter();
    crackleFilter.type = 'bandpass';
    crackleFilter.frequency.value = 2600;
    crackleFilter.Q.value = 0.8;
    crackleFilter.connect(this.crackleGain);
    this.crackleGain.connect(this.wetGain);
    this.startCrackleLoop(ctx, crackleFilter);

    // Output analysers + limiter
    bus.connect(outSplit);
    outSplit.connect(this.outAnalyserL, 0);
    outSplit.connect(this.outAnalyserR, 1);

    bus.connect(limiter);
    limiter.connect(this.masterGain);
    this.masterGain.connect(ctx.destination);

    this.inBufL = new Float32Array(this.inAnalyserL.fftSize);
    this.inBufR = new Float32Array(this.inAnalyserR.fftSize);
    this.outBufL = new Float32Array(this.outAnalyserL.fftSize);
    this.outBufR = new Float32Array(this.outAnalyserR.fftSize);
  }

  private inSplitNode: ChannelSplitterNode | null = null;

  private startCrackleLoop(ctx: AudioContext, dest: AudioNode): void {
    const len = ctx.sampleRate * 3;
    const noiseBuf = ctx.createBuffer(2, len, ctx.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const data = noiseBuf.getChannelData(ch);
      for (let i = 0; i < len; i++) {
        // Sparse sharp micro-pops + subtle hiss simulating oxidized jack scraping
        const r = Math.random();
        if (r > 0.9985) {
          data[i] = (Math.random() * 2 - 1) * 0.85;
        } else if (r > 0.994) {
          data[i] = (Math.random() * 2 - 1) * 0.14;
        } else {
          data[i] = (Math.random() * 2 - 1) * 0.008;
        }
      }
    }
    const src = ctx.createBufferSource();
    src.buffer = noiseBuf;
    src.loop = true;
    src.connect(dest);
    src.start(0);
    this.crackleSource = src;
  }

  public setBuffer(buffer: AudioBuffer, autoPlay = false): void {
    this.disconnectLiveStream();
    const wasPlaying = this.isPlaying;
    this.stopSourceOnly();
    this.buffer = buffer;
    this.startOffset = 0;
    if (autoPlay || wasPlaying) {
      this.play(0);
    }
  }

  public connectLiveStream(stream: MediaStream): void {
    const ctx = this.ensureContext();
    this.stopSourceOnly();
    this.disconnectLiveStream();

    this.liveStream = stream;
    const node = ctx.createMediaStreamSource(stream);
    if (this.inSplitNode) {
      node.connect(this.inSplitNode);
    }
    this.liveStreamNode = node;
    this.isPlaying = true;
    if (this.currentParams) {
      this.updateDspParams(this.currentParams);
    }
    this.scheduleDropoutLoop();
  }

  public disconnectLiveStream(): void {
    if (this.liveStreamNode) {
      try {
        this.liveStreamNode.disconnect();
      } catch {
        // ignore
      }
      this.liveStreamNode = null;
    }
    if (this.liveStream) {
      for (const track of this.liveStream.getTracks()) {
        track.stop();
      }
      this.liveStream = null;
    }
  }

  public isLiveStreamActive(): boolean {
    return this.liveStream !== null;
  }

  public getBuffer(): AudioBuffer | null {
    return this.buffer;
  }

  public play(offset?: number): void {
    if (!this.buffer) return;
    const ctx = this.ensureContext();
    this.disconnectLiveStream();
    this.stopSourceOnly();

    const safeOffset =
      offset !== undefined
        ? Math.max(0, Math.min(this.buffer.duration - 0.01, offset))
        : this.startOffset % Math.max(0.01, this.buffer.duration);

    const src = ctx.createBufferSource();
    src.buffer = this.buffer;
    src.loop = true;
    if (this.inSplitNode) {
      src.connect(this.inSplitNode);
    }
    src.start(0, safeOffset);

    this.sourceNode = src;
    this.startOffset = safeOffset;
    this.startedAt = ctx.currentTime;
    this.isPlaying = true;
    if (this.currentParams) {
      this.updateDspParams(this.currentParams);
    }
    this.scheduleDropoutLoop();
  }

  public pause(): void {
    if (this.liveStream) {
      this.disconnectLiveStream();
      this.isPlaying = false;
      this.clearDropoutTimer();
      return;
    }
    if (!this.isPlaying || !this.ctx) return;
    const dur = this.buffer?.duration ?? 1;
    this.startOffset = (this.startOffset + (this.ctx.currentTime - this.startedAt)) % dur;
    this.stopSourceOnly();
    this.isPlaying = false;
    this.clearDropoutTimer();
  }

  public seek(seconds: number): void {
    if (!this.buffer) return;
    const clamped = Math.max(0, Math.min(this.buffer.duration - 0.02, seconds));
    if (this.isPlaying) {
      this.play(clamped);
    } else {
      this.startOffset = clamped;
    }
  }

  public getCurrentTime(): number {
    if (!this.buffer) return 0;
    if (!this.isPlaying || !this.ctx) return this.startOffset;
    return (this.startOffset + (this.ctx.currentTime - this.startedAt)) % this.buffer.duration;
  }

  public getDuration(): number {
    return this.buffer?.duration ?? 0;
  }

  public getIsPlaying(): boolean {
    return this.isPlaying;
  }

  private stopSourceOnly(): void {
    if (this.sourceNode) {
      try {
        this.sourceNode.stop();
        this.sourceNode.disconnect();
      } catch {
        // Ignore already stopped source
      }
      this.sourceNode = null;
    }
  }

  public setVolume(vol: number): void {
    this.currentVolume = Math.max(0, Math.min(1, vol));
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(this.currentVolume, this.ctx.currentTime, 0.02);
    }
  }

  public setBypassMode(mode: BypassMode): void {
    this.currentBypass = mode;
    if (this.dryGain && this.wetGain && this.ctx) {
      const now = this.ctx.currentTime;
      this.dryGain.gain.setTargetAtTime(mode === 'A' ? 1 : 0, now, 0.015);
      this.wetGain.gain.setTargetAtTime(mode === 'B' ? 1 : 0, now, 0.015);
    }
  }

  public updateDspParams(params: DspMatrixParams): void {
    this.currentParams = params;
    if (!this.ctx || !this.g11 || !this.g12 || !this.g21 || !this.g22) return;

    const now = this.ctx.currentTime;
    const resistAtten = 32 / (32 + Math.max(0, params.contactResistanceOhm) * 0.45);
    const tc = 0.02;

    this.g11.gain.setTargetAtTime(params.a11 * resistAtten, now, tc);
    this.g12.gain.setTargetAtTime(params.a12 * resistAtten, now, tc);
    this.g21.gain.setTargetAtTime(params.a21 * resistAtten, now, tc);
    this.g22.gain.setTargetAtTime(params.a22 * resistAtten, now, tc);

    this.eqL?.frequency.setTargetAtTime(params.eqFreqHz, now, tc);
    this.eqR?.frequency.setTargetAtTime(params.eqFreqHz, now, tc);
    this.eqL?.gain.setTargetAtTime(params.eqGainDb, now, tc);
    this.eqR?.gain.setTargetAtTime(params.eqGainDb, now, tc);

    this.delayR?.delayTime.setTargetAtTime(
      Math.max(0, Math.min(0.05, params.phaseDelayMs / 1000)),
      now,
      tc,
    );

    const effectiveCrackle = this.isPlaying && this.currentBypass === 'B' ? params.crackleLevel * 0.35 : 0;
    this.crackleGain?.gain.setTargetAtTime(effectiveCrackle, now, 0.03);

    this.scheduleDropoutLoop();
  }

  private clearDropoutTimer(): void {
    if (this.dropoutTimer !== null) {
      window.clearTimeout(this.dropoutTimer);
      this.dropoutTimer = null;
    }
  }

  private scheduleDropoutLoop(): void {
    this.clearDropoutTimer();
    if (!this.ctx || !this.dropoutGain || !this.currentParams) return;

    const rate = this.currentParams.dropoutRate;
    if (!this.isPlaying || rate <= 0.01) {
      this.dropoutGain.gain.setTargetAtTime(rate >= 0.99 ? 0 : 1, this.ctx.currentTime, 0.02);
      return;
    }

    if (rate >= 0.99) {
      this.dropoutGain.gain.setTargetAtTime(0, this.ctx.currentTime, 0.02);
      return;
    }

    const tick = () => {
      if (!this.ctx || !this.dropoutGain || !this.currentParams || !this.isPlaying) return;
      const r = this.currentParams.dropoutRate;
      const shouldDrop = Math.random() < r * 0.65;
      const target = shouldDrop ? 0.05 + Math.random() * 0.25 : 0.85 + Math.random() * 0.15;
      this.dropoutGain.gain.setTargetAtTime(target, this.ctx.currentTime, shouldDrop ? 0.008 : 0.025);
      const nextMs = shouldDrop ? 45 + Math.random() * 140 : 90 + Math.random() * (380 * (1 - r * 0.5));
      this.dropoutTimer = window.setTimeout(tick, nextMs);
    };

    this.dropoutTimer = window.setTimeout(tick, 100);
  }

  public sampleWaveforms(): {
    inL: Float32Array;
    inR: Float32Array;
    outL: Float32Array;
    outR: Float32Array;
    telemetry: LiveTelemetry;
  } {
    if (this.inAnalyserL && this.inAnalyserR && this.outAnalyserL && this.outAnalyserR) {
      this.inAnalyserL.getFloatTimeDomainData(this.inBufL);
      this.inAnalyserR.getFloatTimeDomainData(this.inBufR);
      this.outAnalyserL.getFloatTimeDomainData(this.outBufL);
      this.outAnalyserR.getFloatTimeDomainData(this.outBufR);
    }

    let peakL = 0;
    let peakR = 0;
    let sumMidSq = 0;
    let sumSideSq = 0;
    let sumInMidSq = 0;
    let sumLR = 0;
    let sumLL = 0;
    let sumRR = 0;
    const n = this.outBufL.length;

    for (let i = 0; i < n; i++) {
      const l = this.outBufL[i];
      const r = this.outBufR[i];
      const al = Math.abs(l);
      const ar = Math.abs(r);
      if (al > peakL) peakL = al;
      if (ar > peakR) peakR = ar;

      const mid = (l + r) * 0.5;
      const side = (l - r) * 0.5;
      sumMidSq += mid * mid;
      sumSideSq += side * side;

      const inMid = (this.inBufL[i] + this.inBufR[i]) * 0.5;
      sumInMidSq += inMid * inMid;

      sumLR += l * r;
      sumLL += l * l;
      sumRR += r * r;
    }

    const toDb = (val: number) => (val < 1e-5 ? -60 : Math.max(-60, Math.min(6, 20 * Math.log10(val))));
    const midRms = Math.sqrt(sumMidSq / n);
    const sideRms = Math.sqrt(sumSideSq / n);
    const inMidRms = Math.sqrt(sumInMidSq / n);
    const denom = Math.sqrt(sumLL * sumRR);
    const correlation = denom > 1e-7 ? Math.max(-1, Math.min(1, sumLR / denom)) : 0;

    const centerReductionDb =
      inMidRms > 0.005 ? Math.max(-48, Math.min(12, 20 * Math.log10(Math.max(1e-4, midRms) / inMidRms))) : 0;

    return {
      inL: this.inBufL,
      inR: this.inBufR,
      outL: this.outBufL,
      outR: this.outBufR,
      telemetry: {
        peakLeftDb: toDb(peakL),
        peakRightDb: toDb(peakR),
        midLevel: Math.min(1, midRms * 2.8),
        sideLevel: Math.min(1, sideRms * 2.8),
        correlation,
        centerReductionDb,
      },
    };
  }

  public dispose(): void {
    this.clearDropoutTimer();
    this.stopSourceOnly();
    if (this.crackleSource) {
      try {
        this.crackleSource.stop();
      } catch {
        // ignore
      }
      this.crackleSource = null;
    }
    if (this.ctx) {
      void this.ctx.close();
      this.ctx = null;
    }
  }
}

export const audioEngine = new JackAudioEngine();
