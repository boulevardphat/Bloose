import type {
  ConnectorType,
  DspMatrixParams,
  FaultPreset,
  FaultPresetId,
  PoleContacts,
  WiringStandard,
} from '../types/audio';

export const FAULT_PRESETS: FaultPreset[] = [
  {
    id: 'seated',
    label: 'Cắm kín',
    shortDesc: 'Âm thanh gốc đầy đủ hai bên',
    connector: 'TRS',
    wiring: 'CTIA',
    depth: 0,
    contacts: { tip: 'contact', ring1: 'contact', ring2: 'open', sleeve: 'contact' },
    params: {
      a11: 1,
      a12: 0,
      a21: 0,
      a22: 1,
      contactResistanceOhm: 0,
      eqFreqHz: 1800,
      eqGainDb: 0,
      phaseDelayMs: 0,
      crackleLevel: 0,
      dropoutRate: 0,
    },
  },
  {
    id: 'trrs_mismatch',
    label: 'Sai chuẩn',
    shortDesc: 'Giọng chính nhỏ, rỗng âm',
    connector: 'TRRS',
    wiring: 'OMTP',
    depth: 0.16,
    contacts: { tip: 'contact', ring1: 'contact', ring2: 'short', sleeve: 'partial' },
    params: {
      a11: 0.72,
      a12: -0.72,
      a21: -0.7,
      a22: 0.7,
      contactResistanceOhm: 68,
      eqFreqHz: 1450,
      eqGainDb: -5,
      phaseDelayMs: 0.65,
      crackleLevel: 0.06,
      dropoutRate: 0,
    },
  },
  {
    id: 'mono_bridge',
    label: 'Chập mono',
    shortDesc: 'Gộp hai bên thành một kênh',
    connector: 'TRS',
    wiring: 'CTIA',
    depth: 0.32,
    contacts: { tip: 'short', ring1: 'short', ring2: 'open', sleeve: 'contact' },
    params: {
      a11: 0.55,
      a12: 0.55,
      a21: 0.55,
      a22: 0.55,
      contactResistanceOhm: 8,
      eqFreqHz: 950,
      eqGainDb: -1,
      phaseDelayMs: 0,
      crackleLevel: 0.02,
      dropoutRate: 0,
    },
  },
  {
    id: 'ground_open',
    label: 'Mất mass',
    shortDesc: 'Triệt giọng hát chính, còn nhạc nền',
    connector: 'TRS',
    wiring: 'CTIA',
    depth: 0.48,
    contacts: { tip: 'contact', ring1: 'contact', ring2: 'open', sleeve: 'open' },
    params: {
      a11: 0.78,
      a12: -0.78,
      a21: -0.78,
      a22: 0.78,
      contactResistanceOhm: 36,
      eqFreqHz: 2100,
      eqGainDb: -3.5,
      phaseDelayMs: 0.35,
      crackleLevel: 0.05,
      dropoutRate: 0,
    },
  },
  {
    id: 'tip_open',
    label: 'Mất trái',
    shortDesc: 'Chỉ nghe tai bên phải',
    connector: 'TRS',
    wiring: 'CTIA',
    depth: 0.66,
    contacts: { tip: 'open', ring1: 'contact', ring2: 'open', sleeve: 'contact' },
    params: {
      a11: 0,
      a12: 0,
      a21: 0,
      a22: 1,
      contactResistanceOhm: 12,
      eqFreqHz: 1200,
      eqGainDb: -1.5,
      phaseDelayMs: 0,
      crackleLevel: 0.08,
      dropoutRate: 0,
    },
  },
  {
    id: 'ring_open',
    label: 'Mất phải',
    shortDesc: 'Chỉ nghe tai bên trái',
    connector: 'TRS',
    wiring: 'CTIA',
    depth: 0.83,
    contacts: { tip: 'contact', ring1: 'open', ring2: 'open', sleeve: 'contact' },
    params: {
      a11: 1,
      a12: 0,
      a21: 0,
      a22: 0,
      contactResistanceOhm: 12,
      eqFreqHz: 1200,
      eqGainDb: -1.5,
      phaseDelayMs: 0,
      crackleLevel: 0.08,
      dropoutRate: 0,
    },
  },
  {
    id: 'intermittent',
    label: 'Chập chờn',
    shortDesc: 'Lách tách, ngắt quãng liên tục',
    connector: 'TRRS',
    wiring: 'CTIA',
    depth: 1,
    contacts: { tip: 'partial', ring1: 'partial', ring2: 'partial', sleeve: 'partial' },
    params: {
      a11: 0.68,
      a12: -0.24,
      a21: 0.22,
      a22: 0.52,
      contactResistanceOhm: 110,
      eqFreqHz: 2800,
      eqGainDb: -4.5,
      phaseDelayMs: 1.4,
      crackleLevel: 0.42,
      dropoutRate: 0.36,
    },
  },
];

export interface JackDetent {
  presetId: Exclude<FaultPresetId, 'custom'>;
  depth: number;
  label: string;
}

export const JACK_DETENTS: JackDetent[] = FAULT_PRESETS.map((p) => ({
  presetId: p.id,
  depth: p.depth,
  label: p.label,
}));

export function findNearestDetent(depth: number): JackDetent {
  let best = JACK_DETENTS[0];
  let minDiff = Math.abs(depth - best.depth);
  for (const detent of JACK_DETENTS) {
    const diff = Math.abs(depth - detent.depth);
    if (diff < minDiff) {
      minDiff = diff;
      best = detent;
    }
  }
  return best;
}

export function deriveSimulationFromDepth(
  depth: number,
  connector: ConnectorType,
  wiring: WiringStandard,
): {
  presetHint: FaultPresetId;
  contacts: PoleContacts;
  params: DspMatrixParams;
  label: string;
  shortDesc: string;
} {
  const d = Math.max(0, Math.min(1, depth));
  const isMismatch = connector === 'TRRS' && wiring === 'OMTP';

  if (d < 0.06) {
    if (isMismatch) {
      const p = FAULT_PRESETS.find((x) => x.id === 'trrs_mismatch')!;
      return {
        presetHint: 'trrs_mismatch',
        contacts: p.contacts,
        params: { ...p.params },
        label: p.label,
        shortDesc: p.shortDesc,
      };
    }
    const p = FAULT_PRESETS[0];
    return {
      presetHint: 'seated',
      contacts: {
        tip: 'contact',
        ring1: 'contact',
        ring2: connector === 'TRRS' ? 'contact' : 'open',
        sleeve: 'contact',
      },
      params: { ...p.params },
      label: p.label,
      shortDesc: p.shortDesc,
    };
  }

  if (d < 0.22) {
    const t = (d - 0.06) / 0.16;
    const baseCancel = isMismatch ? 0.78 : t;
    return {
      presetHint: isMismatch ? 'trrs_mismatch' : 'ground_open',
      contacts: {
        tip: 'contact',
        ring1: 'contact',
        ring2: connector === 'TRRS' ? (isMismatch ? 'short' : 'partial') : 'open',
        sleeve: t > 0.35 ? 'open' : 'partial',
      },
      params: {
        a11: Number((1 - 0.24 * baseCancel).toFixed(2)),
        a12: Number((-0.78 * baseCancel).toFixed(2)),
        a21: Number((-0.78 * baseCancel).toFixed(2)),
        a22: Number((1 - 0.24 * baseCancel).toFixed(2)),
        contactResistanceOhm: Math.round(12 + 42 * baseCancel),
        eqFreqHz: Math.round(1800 + 400 * baseCancel),
        eqGainDb: Number((-4 * baseCancel).toFixed(1)),
        phaseDelayMs: Number((0.45 * baseCancel).toFixed(2)),
        crackleLevel: Number((0.08 * t).toFixed(2)),
        dropoutRate: 0,
      },
      label: 'Lỏng mass',
      shortDesc: 'Giọng chính mờ dần khi rút nhẹ',
    };
  }

  if (d < 0.36) {
    const t = (d - 0.22) / 0.14;
    const bridge = t > 0.45;
    return {
      presetHint: bridge ? 'mono_bridge' : 'ground_open',
      contacts: {
        tip: bridge ? 'short' : 'partial',
        ring1: bridge ? 'short' : 'contact',
        ring2: connector === 'TRRS' ? 'partial' : 'open',
        sleeve: 'open',
      },
      params: {
        a11: bridge ? 0.58 : 0.72,
        a12: bridge ? 0.5 : -0.65,
        a21: bridge ? 0.5 : -0.65,
        a22: bridge ? 0.58 : 0.72,
        contactResistanceOhm: Math.round(28 + 30 * (1 - t)),
        eqFreqHz: bridge ? 1050 : 2100,
        eqGainDb: bridge ? -1.8 : -3.5,
        phaseDelayMs: bridge ? 0.1 : 0.4,
        crackleLevel: Number((0.18 + 0.1 * t).toFixed(2)),
        dropoutRate: Number((0.1 * t).toFixed(2)),
      },
      label: bridge ? 'Chập mono' : 'Lỏng mass',
      shortDesc: bridge ? 'Hai bên gộp thành mono' : 'Âm thanh rỗng và chập chờn',
    };
  }

  if (d < 0.56) {
    const t = (d - 0.36) / 0.2;
    return {
      presetHint: 'tip_open',
      contacts: {
        tip: 'open',
        ring1: t > 0.8 ? 'partial' : 'contact',
        ring2: 'open',
        sleeve: 'open',
      },
      params: {
        a11: Number((0.08 * (1 - t)).toFixed(2)),
        a12: 0,
        a21: 0,
        a22: Number((0.92 - 0.18 * t).toFixed(2)),
        contactResistanceOhm: Math.round(18 + 55 * t),
        eqFreqHz: 1400,
        eqGainDb: Number((-2 - 2 * t).toFixed(1)),
        phaseDelayMs: Number((0.2 * t).toFixed(2)),
        crackleLevel: Number((0.14 + 0.14 * t).toFixed(2)),
        dropoutRate: Number((0.12 * t).toFixed(2)),
      },
      label: 'Mất trái',
      shortDesc: 'Chỉ nghe tai bên phải',
    };
  }

  if (d < 0.82) {
    const t = (d - 0.56) / 0.26;
    const gain = Math.max(0.08, 0.72 * (1 - t * 0.85));
    return {
      presetHint: 'intermittent',
      contacts: {
        tip: 'open',
        ring1: 'partial',
        ring2: 'open',
        sleeve: 'open',
      },
      params: {
        a11: 0,
        a12: 0,
        a21: Number((0.18 * (1 - t)).toFixed(2)),
        a22: Number(gain.toFixed(2)),
        contactResistanceOhm: Math.round(75 + 115 * t),
        eqFreqHz: 2600,
        eqGainDb: Number((-4 - 5 * t).toFixed(1)),
        phaseDelayMs: Number((0.8 + 1.2 * t).toFixed(2)),
        crackleLevel: Number((0.35 + 0.2 * (1 - t)).toFixed(2)),
        dropoutRate: Number((0.25 + 0.45 * t).toFixed(2)),
      },
      label: 'Chập chờn',
      shortDesc: 'Sắp tuột hẳn, tiếng bị ngắt quãng',
    };
  }

  return {
    presetHint: 'custom',
    contacts: { tip: 'open', ring1: 'open', ring2: 'open', sleeve: 'open' },
    params: {
      a11: 0,
      a12: 0,
      a21: 0,
      a22: 0,
      contactResistanceOhm: 200,
      eqFreqHz: 3200,
      eqGainDb: -12,
      phaseDelayMs: 0,
      crackleLevel: 0.04,
      dropoutRate: 1,
    },
    label: 'Rút hẳn',
    shortDesc: 'Mất hoàn toàn tín hiệu âm thanh',
  };
}
