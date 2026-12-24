import type { DspMatrixParams } from '../types/audio';

function writeString(view: DataView, offset: number, str: string): void {
  for (let i = 0; i < str.length; i++) {
    view.setUint8(offset + i, str.charCodeAt(i));
  }
}

function encodeAudioBufferToWav(buffer: AudioBuffer): Blob {
  const numChannels = 2;
  const sampleRate = buffer.sampleRate;
  const length = buffer.length;
  const bytesPerSample = 2;
  const blockAlign = numChannels * bytesPerSample;
  const dataSize = length * blockAlign;
  const arrayBuffer = new ArrayBuffer(44 + dataSize);
  const view = new DataView(arrayBuffer);

  writeString(view, 0, 'RIFF');
  view.setUint32(4, 36 + dataSize, true);
  writeString(view, 8, 'WAVE');
  writeString(view, 12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true); // PCM
  view.setUint16(22, numChannels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * blockAlign, true);
  view.setUint16(32, blockAlign, true);
  view.setUint16(34, 16, true);
  writeString(view, 36, 'data');
  view.setUint32(40, dataSize, true);

  const left = buffer.getChannelData(0);
  const right = buffer.numberOfChannels > 1 ? buffer.getChannelData(1) : left;

  let offset = 44;
  for (let i = 0; i < length; i++) {
    const l = Math.max(-1, Math.min(1, left[i]));
    const r = Math.max(-1, Math.min(1, right[i]));
    view.setInt16(offset, l < 0 ? l * 0x8000 : l * 0x7fff, true);
    view.setInt16(offset + 2, r < 0 ? r * 0x8000 : r * 0x7fff, true);
    offset += 4;
  }

  return new Blob([arrayBuffer], { type: 'audio/wav' });
}

export async function renderProcessedWav(
  sourceBuffer: AudioBuffer,
  params: DspMatrixParams,
  maxDurationSec?: number,
): Promise<Blob> {
  const sr = sourceBuffer.sampleRate;
  const renderLength =
    typeof maxDurationSec === 'number' && maxDurationSec > 0
      ? Math.min(sourceBuffer.length, Math.floor(sr * maxDurationSec))
      : sourceBuffer.length;
  const offline = new OfflineAudioContext(2, renderLength, sr);

  const src = offline.createBufferSource();
  src.buffer = sourceBuffer;

  const splitter = offline.createChannelSplitter(2);
  const merger = offline.createChannelMerger(2);

  const g11 = offline.createGain();
  const g12 = offline.createGain();
  const g21 = offline.createGain();
  const g22 = offline.createGain();

  const resistAtten = 32 / (32 + Math.max(0, params.contactResistanceOhm) * 0.45);
  g11.gain.value = params.a11 * resistAtten;
  g12.gain.value = params.a12 * resistAtten;
  g21.gain.value = params.a21 * resistAtten;
  g22.gain.value = params.a22 * resistAtten;

  const eqL = offline.createBiquadFilter();
  const eqR = offline.createBiquadFilter();
  eqL.type = 'peaking';
  eqR.type = 'peaking';
  eqL.frequency.value = params.eqFreqHz;
  eqR.frequency.value = params.eqFreqHz;
  eqL.Q.value = 1.4;
  eqR.Q.value = 1.4;
  eqL.gain.value = params.eqGainDb;
  eqR.gain.value = params.eqGainDb;

  const delayR = offline.createDelay(0.05);
  delayR.delayTime.value = Math.max(0, Math.min(0.05, params.phaseDelayMs / 1000));

  src.connect(splitter);
  // Input 0 = L, Input 1 = R
  splitter.connect(g11, 0);
  splitter.connect(g12, 1);
  splitter.connect(g21, 0);
  splitter.connect(g22, 1);

  g11.connect(eqL);
  g12.connect(eqL);
  g21.connect(eqR);
  g22.connect(eqR);

  eqL.connect(merger, 0, 0);
  eqR.connect(delayR);
  delayR.connect(merger, 0, 1);

  const limiter = offline.createDynamicsCompressor();
  limiter.threshold.value = -1.5;
  limiter.ratio.value = 12;

  merger.connect(limiter);
  limiter.connect(offline.destination);

  src.start(0);
  const rendered = await offline.startRendering();
  return encodeAudioBufferToWav(rendered);
}
