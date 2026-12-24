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
    nameVi: 'Cắm kín',
    nameEn: 'Seated Nominal',
    shortNoteVi: 'Tip, Ring, Sleeve tiếp xúc tốt; giữ nguyên âm trường stereo và giọng chính.',
    shortNoteEn: 'Full contact on L, R, and GND. Reference stereo image.',
    centerImpact: '100% (0 dB)',
    sideImpact: '100% (0 dB)',
    connector: 'TRS',
    wiring: 'CTIA',
    depth: 0,
    contacts: { tip: 'contact', ring1: 'contact', ring2: 'open', sleeve: 'contact' },
    circuitMode: 'normal',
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
    id: 'tip_open',
    nameVi: 'Mất Tip (L)',
    nameEn: 'Lost Tip · Mono R',
    shortNoteVi: 'Đứt kênh trái (Tip); chỉ nghe kênh phải. Giọng giữa giảm khoảng 3–6 dB.',
    shortNoteEn: 'Left tip open. Right channel only; center drops noticeably.',
    centerImpact: 'Giảm ~3–6 dB',
    sideImpact: 'Chỉ còn R',
    connector: 'TRS',
    wiring: 'CTIA',
    depth: 0.66,
    contacts: { tip: 'open', ring1: 'contact', ring2: 'open', sleeve: 'contact' },
    circuitMode: 'tip_open',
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
    nameVi: 'Mất Ring (R)',
    nameEn: 'Lost Ring · Mono L',
    shortNoteVi: 'Đứt kênh phải (Ring1); chỉ nghe kênh trái. Bè bên phải bị mất hoàn toàn.',
    shortNoteEn: 'Right ring open. Left channel only; stereo width collapses.',
    centerImpact: 'Giảm ~3–6 dB',
    sideImpact: 'Chỉ còn L',
    connector: 'TRS',
    wiring: 'CTIA',
    depth: 0.83,
    contacts: { tip: 'contact', ring1: 'open', ring2: 'open', sleeve: 'contact' },
    circuitMode: 'ring_open',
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
    id: 'ground_open',
    nameVi: 'Mất mass (GND)',
    nameEn: 'Ground Open · L-R',
    shortNoteVi: 'Hai driver mắc nối tiếp, ngược pha qua tín hiệu hiệu L−R; giọng giữa bị triệt mạnh.',
    shortNoteEn: 'Floating sleeve puts drivers in series. Out-of-phase L−R cancels center.',
    centerImpact: 'Triệt tiêu (~ -24 dB)',
    sideImpact: 'Nổi rõ, méo pha',
    connector: 'TRS',
    wiring: 'CTIA',
    depth: 0.48,
    contacts: { tip: 'contact', ring1: 'contact', ring2: 'open', sleeve: 'open' },
    circuitMode: 'gnd_open',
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
    id: 'trrs_mismatch',
    nameVi: 'Sai chuẩn TRRS',
    nameEn: 'CTIA ↔ OMTP Mismatch',
    shortNoteVi: 'Chân mass và mic đổi chỗ khiến dòng qua nối tiếp hai loa + tải trở mic, mất vocal chính.',
    shortNoteEn: 'Swapped Ring2/Sleeve disconnects common ground through mic impedance.',
    centerImpact: 'Mất gần hết',
    sideImpact: 'Rõ bè, rỗng âm',
    connector: 'TRRS',
    wiring: 'OMTP',
    depth: 0.16,
    contacts: { tip: 'contact', ring1: 'contact', ring2: 'short', sleeve: 'partial' },
    circuitMode: 'mismatch',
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
    nameVi: 'Chập Tip–Ring',
    nameEn: 'Mono Bridge (L+R)',
    shortNoteVi: 'Chập hai cực L và R về mono; giữ giọng giữa nhưng mất hoàn toàn độ rộng stereo.',
    shortNoteEn: 'Tip and Ring bridged. Center retained; stereo separation lost.',
    centerImpact: 'Giữ nguyên (mono)',
    sideImpact: 'Mất độ rộng stereo',
    connector: 'TRS',
    wiring: 'CTIA',
    depth: 0.32,
    contacts: { tip: 'short', ring1: 'short', ring2: 'open', sleeve: 'contact' },
    circuitMode: 'mono_short',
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
    id: 'intermittent',
    nameVi: 'Chập chờn oxy hóa',
    nameEn: 'Intermittent Oxidation',
    shortNoteVi: 'Lực kẹp yếu và oxy hóa gây suy hao, rò kênh (crosstalk), lách tách và ngắt quãng.',
    shortNoteEn: 'High variable contact resistance with crackle and momentary dropouts.',
    centerImpact: 'Dao động mạnh',
    sideImpact: 'Rò kênh, nhiễu',
    connector: 'TRRS',
    wiring: 'CTIA',
    depth: 1,
    contacts: { tip: 'partial', ring1: 'partial', ring2: 'partial', sleeve: 'partial' },
    circuitMode: 'intermittent',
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
  shortLabel: string;
}

export const JACK_DETENTS: JackDetent[] = [
  { presetId: 'seated', depth: 0, shortLabel: 'Kín' },
  { presetId: 'trrs_mismatch', depth: 0.16, shortLabel: 'Sai TRRS' },
  { presetId: 'mono_bridge', depth: 0.32, shortLabel: 'Chập L+R' },
  { presetId: 'ground_open', depth: 0.48, shortLabel: 'Mất GND' },
  { presetId: 'tip_open', depth: 0.66, shortLabel: 'Mất Tip' },
  { presetId: 'ring_open', depth: 0.83, shortLabel: 'Mất Ring' },
  { presetId: 'intermittent', depth: 1, shortLabel: 'Chập chờn' },
];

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
  circuitMode: FaultPreset['circuitMode'];
  stageLabelVi: string;
  stageLabelEn: string;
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
        circuitMode: 'mismatch',
        stageLabelVi: 'Cắm kín nhưng lệch chuẩn CTIA↔OMTP',
        stageLabelEn: 'Seated · CTIA/OMTP Mismatch',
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
      circuitMode: 'normal',
      stageLabelVi: 'Cắm kín · Tiếp xúc chuẩn',
      stageLabelEn: 'Fully Seated · Nominal',
    };
  }

  // Slight pull-out: Sleeve (GND) lifts first -> classic vocal cancellation
  if (d < 0.22) {
    const t = (d - 0.06) / 0.16; // 0..1
    const baseCancel = isMismatch ? 0.78 : t;
    const a11 = 1 - 0.24 * baseCancel;
    const a12 = -0.78 * baseCancel;
    const a21 = -0.78 * baseCancel;
    const a22 = 1 - 0.24 * baseCancel;
    return {
      presetHint: isMismatch ? 'trrs_mismatch' : 'ground_open',
      contacts: {
        tip: 'contact',
        ring1: 'contact',
        ring2: connector === 'TRRS' ? (isMismatch ? 'short' : 'partial') : 'open',
        sleeve: t > 0.35 ? 'open' : 'partial',
      },
      params: {
        a11: Number(a11.toFixed(2)),
        a12: Number(a12.toFixed(2)),
        a21: Number(a21.toFixed(2)),
        a22: Number(a22.toFixed(2)),
        contactResistanceOhm: Math.round(12 + 42 * baseCancel),
        eqFreqHz: Math.round(1800 + 400 * baseCancel),
        eqGainDb: Number((-4 * baseCancel).toFixed(1)),
        phaseDelayMs: Number((0.45 * baseCancel).toFixed(2)),
        crackleLevel: Number((0.08 * t).toFixed(2)),
        dropoutRate: 0,
      },
      circuitMode: isMismatch ? 'mismatch' : 'gnd_open',
      stageLabelVi: 'Nhấc hở mass (Sleeve) · Triệt giọng giữa',
      stageLabelEn: 'Sleeve Lifted · Ground Floating',
    };
  }

  // Partial pull: Tip/Ring begin crossing & bridging momentarily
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
        a11: Number((bridge ? 0.58 : 0.72).toFixed(2)),
        a12: Number((bridge ? 0.5 : -0.65).toFixed(2)),
        a21: Number((bridge ? 0.5 : -0.65).toFixed(2)),
        a22: Number((bridge ? 0.58 : 0.72).toFixed(2)),
        contactResistanceOhm: Math.round(28 + 30 * (1 - t)),
        eqFreqHz: bridge ? 1050 : 2100,
        eqGainDb: bridge ? -1.8 : -3.5,
        phaseDelayMs: bridge ? 0.1 : 0.4,
        crackleLevel: Number((0.18 + 0.1 * t).toFixed(2)),
        dropoutRate: Number((0.1 * t).toFixed(2)),
      },
      circuitMode: bridge ? 'mono_short' : 'gnd_open',
      stageLabelVi: bridge ? 'Trượt tiếp điểm · Chập Tip–Ring' : 'Mất mass + tiếp xúc chập chờn',
      stageLabelEn: bridge ? 'Tip–Ring Bridging · Mono Collapse' : 'Floating GND · Unstable',
    };
  }

  // Halfway out: Tip (L) loses contact, R remains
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
      circuitMode: 'tip_open',
      stageLabelVi: 'Rút nửa nấc · Mất Tip (chỉ còn R)',
      stageLabelEn: 'Half-Out · Tip Open (R Only)',
    };
  }

  // Mostly pulled out: intermittent single pole before silence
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
      circuitMode: 'intermittent',
      stageLabelVi: 'Sắp tuột hẳn · Chập chờn, ngắt quãng',
      stageLabelEn: 'Near Disconnect · Intermittent',
    };
  }

  // Fully disconnected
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
    circuitMode: 'tip_open',
    stageLabelVi: 'Hở mạch hoàn toàn · Không có tín hiệu',
    stageLabelEn: 'Disconnected · Open Circuit',
  };
}

export const COMPARISON_METHODS = [
  {
    method: 'Mô phỏng mạch jack 3.5 mm',
    methodEn: 'Circuit-Based DSP (2×2)',
    principle: 'Ma trận dòng điện 2×2 kết hợp EQ trở kháng, micro-delay và nhiễu tiếp xúc.',
    pros: 'Phản ánh đúng cơ chế mất mass, sai chuẩn CTIA↔OMTP và chập chờn vật lý.',
    cons: 'Chưa thể thay thế phép đo phần cứng thực tế trên từng cặp DAC/tai nghe cụ thể.',
    highlight: true,
  },
  {
    method: 'Triệt Mid/Side (L − R)',
    methodEn: 'Mid-Side Cancellation',
    principle: 'Đảo pha một kênh và cộng tuyến tính: y_L = L−R, y_R = R−L.',
    pros: 'Đơn giản, hiệu quả rõ trên bản phối stereo có vocal đặt chính giữa.',
    cons: 'Không mô tả được trở kháng tải, rò kênh hay biến dạng khi mất đất từng phần.',
    highlight: false,
  },
  {
    method: 'EQ / Đảo pha tĩnh',
    methodEn: 'Static EQ / Phase Flip',
    principle: 'Cắt dải trung tần số giọng hát hoặc đảo cực 180° một kênh.',
    pros: 'Cài đặt nhanh, ít tốn tài nguyên xử lý.',
    cons: 'Gây méo nhạc cụ cùng dải tần vocal và không tách được bè stereo.',
    highlight: false,
  },
  {
    method: 'AI Stem Separation',
    methodEn: 'ML Source Separation',
    principle: 'Mô hình học máy dự đoán riêng track vocal và instrumental.',
    pros: 'Tách được giọng hát kể cả khi vocal lệch tâm hoặc có nhiều reverb.',
    cons: 'Không mô phỏng hiện tượng cắm lỏng vật lý; tốn GPU và dễ phát sinh artifact.',
    highlight: false,
  },
  {
    method: 'Cổng số USB-C / Lightning',
    methodEn: 'Digital DAC Connection',
    principle: 'Truyền dữ liệu L/R kỹ thuật số riêng biệt trước khi giải mã ở DAC.',
    pros: 'Không dùng chung mass analog nên không bao giờ bị triệt giọng giữa do cắm lỏng.',
    cons: 'Nếu tiếp xúc lỏng thường mất toàn bộ tín hiệu thay vì giữ lại nhạc nền lệch pha.',
    highlight: false,
  },
];
