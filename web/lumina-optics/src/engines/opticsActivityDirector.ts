export type OpticsActivityPhaseId =
  | 'laser_align'
  | 'prism_split'
  | 'caustic_focus'
  | 'spectral_lock';

export type OpticsPhaseAccent = 'amber' | 'cyan' | 'violet' | 'emerald';

export interface OpticsChoreographyTargets {
  readonly turretAngleRad: number;
  readonly beamIntensity: number;
  readonly rainbowSpread: number;
  readonly rainbowOpacity: number;
  readonly causticFocus: number;
  readonly coherenceLock: number;
  readonly micrometerSpinRate: number;
  readonly tabletInspect: number;
  readonly signOffLift: number;
  readonly pilotBeamOpacity: number;
  readonly headYawRad: number;
  readonly headPitchRad: number;
}

export interface OpticsActivityPhaseSpec {
  readonly id: OpticsActivityPhaseId;
  readonly order: number;
  readonly labelEn: string;
  readonly labelVi: string;
  readonly cueEn: string;
  readonly cueVi: string;
  readonly summaryEn: string;
  readonly summaryVi: string;
  readonly accent: OpticsPhaseAccent;
  readonly accentHex: string;
  readonly durationSec: number;
  readonly targets: OpticsChoreographyTargets;
}

export const OPTICS_ACTIVITY_PHASES: readonly OpticsActivityPhaseSpec[] = [
  {
    id: 'laser_align',
    order: 1,
    labelEn: 'Laser Align',
    labelVi: 'Căn Chỉnh Tia Laser',
    cueEn: 'MICROMETER ZERO',
    cueVi: 'CHỈNH VI CẤP',
    summaryEn: 'Chief physicist tuning brass micrometer mount to collimate coherent beam',
    summaryVi: 'Nhà vật lý chỉnh vi cấp đồng thau hội tụ tia laser đồng pha',
    accent: 'amber',
    accentHex: '#f5a623',
    durationSec: 6.5,
    targets: {
      turretAngleRad: -0.18,
      beamIntensity: 0.96,
      rainbowSpread: 0.05,
      rainbowOpacity: 0.18,
      causticFocus: 0.32,
      coherenceLock: 0.12,
      micrometerSpinRate: 2.2,
      tabletInspect: 0.12,
      signOffLift: 0.0,
      pilotBeamOpacity: 0.96,
      headYawRad: 0.18,
      headPitchRad: 0.14,
    },
  },
  {
    id: 'prism_split',
    order: 2,
    labelEn: 'Prism Split',
    labelVi: 'Tán Sắc Quang Phổ',
    cueEn: '5-BAND RAINBOW',
    cueVi: 'PHỔ 5 DẢI MÀU',
    summaryEn: 'Motorized crystal turret fans ruby beam into 5-band spectral dispersion rays',
    summaryVi: 'Tháp lăng kính quay tách chùm tia thành 5 dải cầu vồng quang phổ',
    accent: 'cyan',
    accentHex: '#38bdf8',
    durationSec: 7.0,
    targets: {
      turretAngleRad: 0.68,
      beamIntensity: 1.0,
      rainbowSpread: 1.0,
      rainbowOpacity: 1.0,
      causticFocus: 0.66,
      coherenceLock: 0.36,
      micrometerSpinRate: 0.45,
      tabletInspect: 0.34,
      signOffLift: 0.0,
      pilotBeamOpacity: 0.36,
      headYawRad: 0.36,
      headPitchRad: 0.10,
    },
  },
  {
    id: 'caustic_focus',
    order: 3,
    labelEn: 'Caustic Focus',
    labelVi: 'Hội Tụ Tụ Quang PBR',
    cueEn: 'REFRACTIVE FOCUS',
    cueVi: 'TỤ QUANG KHÚC XẠ',
    summaryEn: 'Refractive caustic halos concentrate sharply on target bench during tablet audit',
    summaryVi: 'Vòng tụ quang khúc xạ hội tụ sắc nét trên bàn đo khi kiểm chuẩn dữ liệu',
    accent: 'violet',
    accentHex: '#c084fc',
    durationSec: 6.8,
    targets: {
      turretAngleRad: 0.34,
      beamIntensity: 0.96,
      rainbowSpread: 0.68,
      rainbowOpacity: 0.86,
      causticFocus: 1.0,
      coherenceLock: 0.48,
      micrometerSpinRate: 0.25,
      tabletInspect: 0.96,
      signOffLift: 0.0,
      pilotBeamOpacity: 0.32,
      headYawRad: -0.16,
      headPitchRad: 0.24,
    },
  },
  {
    id: 'spectral_lock',
    order: 4,
    labelEn: 'Spectral Lock',
    labelVi: 'Chốt Chuẩn Quang Học',
    cueEn: 'COHERENCE LOCKED',
    cueVi: 'KHÓA ĐỒNG BỘ',
    summaryEn: 'Emerald optical coherence halo crowns spectrometer and bench as physicist signs off',
    summaryVi: 'Vòng đồng bộ ngọc lục bảo tỏa sáng trên máy quang phổ khi chốt chuẩn',
    accent: 'emerald',
    accentHex: '#34d399',
    durationSec: 6.5,
    targets: {
      turretAngleRad: 0.48,
      beamIntensity: 1.0,
      rainbowSpread: 0.88,
      rainbowOpacity: 0.95,
      causticFocus: 0.84,
      coherenceLock: 1.0,
      micrometerSpinRate: 0.08,
      tabletInspect: 0.46,
      signOffLift: 1.0,
      pilotBeamOpacity: 0.58,
      headYawRad: 0.06,
      headPitchRad: 0.04,
    },
  },
] as const;

export const OPTICS_PHASE_ORDER: readonly OpticsActivityPhaseId[] = OPTICS_ACTIVITY_PHASES.map(
  (phase) => phase.id,
);

export interface OpticsDirectorState {
  readonly activePhase: OpticsActivityPhaseId;
  readonly autoCycle: boolean;
  readonly phaseElapsedSec: number;
  readonly totalElapsedSec: number;
  readonly transitionCount: number;
}

export interface OpticsChoreographyFrame {
  readonly phaseId: OpticsActivityPhaseId;
  readonly phaseProgress: number;
  readonly targets: OpticsChoreographyTargets;
  readonly pulseWave: number;
  readonly breathCycle: number;
  readonly photonFlowOffset: number;
}

const PHASE_LOOKUP: Record<OpticsActivityPhaseId, OpticsActivityPhaseSpec> = {
  laser_align: OPTICS_ACTIVITY_PHASES[0],
  prism_split: OPTICS_ACTIVITY_PHASES[1],
  caustic_focus: OPTICS_ACTIVITY_PHASES[2],
  spectral_lock: OPTICS_ACTIVITY_PHASES[3],
};

export function getOpticsPhaseSpec(phaseId: OpticsActivityPhaseId): OpticsActivityPhaseSpec {
  return PHASE_LOOKUP[phaseId];
}

export function getNextOpticsPhaseId(phaseId: OpticsActivityPhaseId): OpticsActivityPhaseId {
  const idx = OPTICS_PHASE_ORDER.indexOf(phaseId);
  const nextIdx = (idx + 1) % OPTICS_PHASE_ORDER.length;
  return OPTICS_PHASE_ORDER[nextIdx];
}

export function createOpticsDirectorState(
  initialPhase: OpticsActivityPhaseId = 'laser_align',
  autoCycle = true,
): OpticsDirectorState {
  return {
    activePhase: initialPhase,
    autoCycle,
    phaseElapsedSec: 0,
    totalElapsedSec: 0,
    transitionCount: 0,
  };
}

export function selectOpticsPhase(
  state: OpticsDirectorState,
  phaseId: OpticsActivityPhaseId,
  keepAutoCycle = false,
): OpticsDirectorState {
  return {
    ...state,
    activePhase: phaseId,
    autoCycle: keepAutoCycle ? state.autoCycle : false,
    phaseElapsedSec: 0,
    transitionCount: state.transitionCount + 1,
  };
}

export function toggleOpticsAutoCycle(state: OpticsDirectorState): OpticsDirectorState {
  return {
    ...state,
    autoCycle: !state.autoCycle,
  };
}

export function stepOpticsDirector(
  state: OpticsDirectorState,
  rawDtSec: number,
): OpticsDirectorState {
  const dt = Number.isFinite(rawDtSec) && rawDtSec > 0 ? Math.min(0.05, rawDtSec) : 0;
  if (dt === 0) return state;

  const spec = getOpticsPhaseSpec(state.activePhase);
  let nextPhase = state.activePhase;
  let nextPhaseElapsed = state.phaseElapsedSec + dt;
  let nextTransitions = state.transitionCount;

  if (state.autoCycle && nextPhaseElapsed >= spec.durationSec) {
    nextPhase = getNextOpticsPhaseId(state.activePhase);
    nextPhaseElapsed = nextPhaseElapsed - spec.durationSec;
    nextTransitions += 1;
  }

  return {
    ...state,
    activePhase: nextPhase,
    phaseElapsedSec: nextPhaseElapsed,
    totalElapsedSec: state.totalElapsedSec + dt,
    transitionCount: nextTransitions,
  };
}

export function evaluateOpticsChoreography(
  phaseId: OpticsActivityPhaseId,
  phaseElapsedSec: number,
  totalElapsedSec = phaseElapsedSec,
): OpticsChoreographyFrame {
  const spec = getOpticsPhaseSpec(phaseId);
  const safePhaseElapsed = Number.isFinite(phaseElapsedSec) ? Math.max(0, phaseElapsedSec) : 0;
  const safeTotal = Number.isFinite(totalElapsedSec) ? Math.max(0, totalElapsedSec) : 0;

  return {
    phaseId,
    phaseProgress: Math.min(1, safePhaseElapsed / Math.max(0.001, spec.durationSec)),
    targets: spec.targets,
    pulseWave: 0.5 + 0.5 * Math.sin(safeTotal * 3.1),
    breathCycle: Math.sin(safeTotal * 1.65),
    photonFlowOffset: (safeTotal * 0.72) % 1,
  };
}
