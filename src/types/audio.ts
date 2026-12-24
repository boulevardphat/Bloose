export type ConnectorType = 'TRS' | 'TRRS';
export type WiringStandard = 'CTIA' | 'OMTP';
export type BypassMode = 'A' | 'B'; // A = Original/Dry, B = Simulated/Wet
export type ContactStatus = 'contact' | 'partial' | 'short' | 'open';

export interface PoleContacts {
  tip: ContactStatus;   // Left signal (L)
  ring1: ContactStatus; // Right signal (R)
  ring2: ContactStatus; // GND (OMTP) or MIC (CTIA) — N/A on TRS
  sleeve: ContactStatus;// GND (CTIA/TRS) or MIC (OMTP)
}

export interface DspMatrixParams {
  a11: number; // L -> L_out (-1.5 .. 1.5)
  a12: number; // R -> L_out (-1.5 .. 1.5)
  a21: number; // L -> R_out (-1.5 .. 1.5)
  a22: number; // R -> R_out (-1.5 .. 1.5)
  contactResistanceOhm: number; // 0 .. 200 Ohm
  eqFreqHz: number;             // 200 .. 6000 Hz (impedance coloration)
  eqGainDb: number;             // -12 .. 12 dB
  phaseDelayMs: number;         // 0 .. 12 ms
  crackleLevel: number;         // 0 .. 1
  dropoutRate: number;          // 0 .. 1
}

export type FaultPresetId =
  | 'seated'
  | 'tip_open'
  | 'ring_open'
  | 'ground_open'
  | 'trrs_mismatch'
  | 'mono_bridge'
  | 'intermittent'
  | 'custom';

export interface FaultPreset {
  id: Exclude<FaultPresetId, 'custom'>;
  nameVi: string;
  nameEn: string;
  shortNoteVi: string;
  shortNoteEn: string;
  centerImpact: string;
  sideImpact: string;
  connector: ConnectorType;
  wiring: WiringStandard;
  depth: number; // 0 = seated, 1 = completely pulled out
  contacts: PoleContacts;
  params: DspMatrixParams;
  circuitMode:
    | 'normal'
    | 'tip_open'
    | 'ring_open'
    | 'gnd_open'
    | 'mismatch'
    | 'mono_short'
    | 'intermittent';
}

export interface SavedCustomPreset {
  id: string;
  name: string;
  connector: ConnectorType;
  wiring: WiringStandard;
  depth: number;
  params: DspMatrixParams;
}

export type AudioSourceKind = 'demo' | 'file' | 'youtube-stream' | 'youtube-embed' | 'live-tab';

export type DemoTrackId = 'vocal_backing' | 'channel_phase' | 'pink_stereo';

export interface AudioSourceInfo {
  kind: AudioSourceKind;
  title: string;
  subtitle: string;
  duration: number;
  sampleRate: number;
  channels: number;
  demoId?: DemoTrackId;
  videoId?: string;
  embedUrl?: string;
  downloadUrl?: string | null;
  thumbnailUrl?: string;
  fallbackReason?: string | null;
}

export interface LiveTelemetry {
  peakLeftDb: number;
  peakRightDb: number;
  midLevel: number;  // 0..1 RMS of (L+R)/2
  sideLevel: number; // 0..1 RMS of (L-R)/2
  correlation: number; // -1..+1 phase correlation
  centerReductionDb: number;
}
