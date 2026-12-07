export type OpticsActivityPhaseId =
  | 'laser_align'
  | 'prism_split'
  | 'caustic_focus'
  | 'spectral_lock';

export type OpticsPhaseAccent = 'amber' | 'cyan' | 'violet' | 'emerald';

export interface OpticsChoreographyTargets {
  readonly turretAngleRad: number;
  readonly goniometerIndexRad: number;
  readonly armYawOffsetRad: number;
  readonly armPitchOffsetRad: number;
  readonly carriageScanPos: number;
  readonly carriageScanSpeed: number;
  readonly beamIntensity: number;
  readonly rainbowSpread: number;
  readonly rainbowOpacity: number;
  readonly causticFocus: number;
  readonly coherenceLock: number;
  readonly micrometerSpinRate: number;
  readonly pilotBeamOpacity: number;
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
    summaryEn:
      'Motorized brass micrometer arm zeroes rotary goniometer to collimate coherent beam',
    summaryVi:
      'Cánh tay vi cấp đồng thau cơ giới quy chuẩn goniometer hội tụ tia laser đồng pha',
    accent: 'amber',
    accentHex: '#f5a623',
    durationSec: 6.5,
    targets: {
      turretAngleRad: -0.22,
      goniometerIndexRad: -0.24,
      armYawOffsetRad: -0.14,
      armPitchOffsetRad: -0.10,
      carriageScanPos: -0.68,
      carriageScanSpeed: 0.35,
      beamIntensity: 0.96,
      rainbowSpread: 0.08,
      rainbowOpacity: 0.22,
      causticFocus: 0.34,
      coherenceLock: 0.12,
      micrometerSpinRate: 2.6,
      pilotBeamOpacity: 0.96,
    },
  },
  {
    id: 'prism_split',
    order: 2,
    labelEn: 'Prism Split',
    labelVi: 'Tán Sắc Quang Phổ',
    cueEn: '5-BAND RAINBOW',
    cueVi: 'PHỔ 5 DẢI MÀU',
    summaryEn:
      'Rotary goniometer and motorized beam splitter fan spectrum across linear-rail photometer',
    summaryVi:
      'Goniometer xoay và bộ tách tia cơ giới trải quang phổ cầu vồng lên ray cảm biến',
    accent: 'cyan',
    accentHex: '#38bdf8',
    durationSec: 7.0,
    targets: {
      turretAngleRad: 0.68,
      goniometerIndexRad: 0.56,
      armYawOffsetRad: 0.18,
      armPitchOffsetRad: 0.08,
      carriageScanPos: 0.0,
      carriageScanSpeed: 1.45,
      beamIntensity: 1.0,
      rainbowSpread: 1.0,
      rainbowOpacity: 1.0,
      causticFocus: 0.66,
      coherenceLock: 0.36,
      micrometerSpinRate: 0.65,
      pilotBeamOpacity: 0.42,
    },
  },
  {
    id: 'caustic_focus',
    order: 3,
    labelEn: 'Caustic Focus',
    labelVi: 'Hội Tụ Tụ Quang PBR',
    cueEn: 'SPECTRAL SCAN',
    cueVi: 'QUÉT ĐẦU DÒ PHỔ',
    summaryEn:
      'Rail-mounted photometer carriage sweeps exit plane logging refractive caustic peak',
    summaryVi:
      'Xe trượt quang phổ quét dọc ray tuyến tính đo đỉnh hội tụ tụ quang khúc xạ',
    accent: 'violet',
    accentHex: '#c084fc',
    durationSec: 6.8,
    targets: {
      turretAngleRad: 0.36,
      goniometerIndexRad: 0.24,
      armYawOffsetRad: 0.08,
      armPitchOffsetRad: 0.14,
      carriageScanPos: 0.12,
      carriageScanSpeed: 2.15,
      beamIntensity: 0.96,
      rainbowSpread: 0.74,
      rainbowOpacity: 0.88,
      causticFocus: 1.0,
      coherenceLock: 0.52,
      micrometerSpinRate: 0.38,
      pilotBeamOpacity: 0.36,
    },
  },
  {
    id: 'spectral_lock',
    order: 4,
    labelEn: 'Spectral Lock',
    labelVi: 'Chốt Chuẩn Quang Học',
    cueEn: 'COHERENCE LOCKED',
    cueVi: 'KHÓA ĐỒNG BỘ',
    summaryEn:
      'Emerald wavelength-lock LEDs and coherence halo stabilize across motorized optical bench',
    summaryVi:
      'Đèn LED khóa bước sóng lục bảo và vòng đồng bộ ổn định trên toàn hệ đo cơ giới',
    accent: 'emerald',
    accentHex: '#34d399',
    durationSec: 6.5,
    targets: {
      turretAngleRad: 0.48,
      goniometerIndexRad: 0.38,
      armYawOffsetRad: 0.0,
      armPitchOffsetRad: 0.02,
      carriageScanPos: 0.0,
      carriageScanSpeed: 0.22,
      beamIntensity: 1.0,
      rainbowSpread: 0.90,
      rainbowOpacity: 0.96,
      causticFocus: 0.84,
      coherenceLock: 1.0,
      micrometerSpinRate: 0.12,
      pilotBeamOpacity: 0.62,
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
  readonly scanSweepWave: number;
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
    scanSweepWave: Math.sin(safeTotal * 1.45),
    photonFlowOffset: (safeTotal * 0.72) % 1,
  };
}
