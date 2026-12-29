export type ConnectorType = 'TRS' | 'TRRS';
export type WiringStandard = 'CTIA' | 'OMTP';
export type BypassMode = 'A' | 'B';
export type ContactStatus = 'contact' | 'partial' | 'short' | 'open';

export interface PoleContacts {
  tip: ContactStatus;
  ring1: ContactStatus;
  ring2: ContactStatus;
  sleeve: ContactStatus;
}

export interface DspMatrixParams {
  a11: number;
  a12: number;
  a21: number;
  a22: number;
  contactResistanceOhm: number;
  eqFreqHz: number;
  eqGainDb: number;
  phaseDelayMs: number;
  crackleLevel: number;
  dropoutRate: number;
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
  label: string;
  shortDesc: string;
  connector: ConnectorType;
  wiring: WiringStandard;
  depth: number;
  contacts: PoleContacts;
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
  localAudioSuppressed?: boolean;
}
