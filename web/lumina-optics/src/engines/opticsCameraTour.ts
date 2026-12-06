import type { OpticsActivityPhaseId } from './opticsActivityDirector';
import type { SpecimenId } from '../graphics/opticalBenchScene';

export type OpticsTourStopId =
  | 'prism_caustic'
  | 'physicist_spectrophotometer'
  | 'laser_collimator_rail'
  | 'full_optical_bench';

export interface OpticsTourStop {
  readonly id: OpticsTourStopId;
  readonly order: number;
  readonly theta: number;
  readonly phi: number;
  readonly radius: number;
  readonly lookAt: readonly [number, number, number];
  readonly orbitDriftRad: number;
  readonly durationSec: number;
  readonly transitionSec: number;
  readonly linkedPhase: OpticsActivityPhaseId;
  readonly linkedSpecimen: SpecimenId;
}

export interface OpticsTourState {
  readonly active: boolean;
  readonly stopIndex: number;
  readonly previousStopIndex: number;
  readonly stopElapsedSec: number;
  readonly totalElapsedSec: number;
  readonly transitionsCompleted: number;
}

export interface OpticsTourCameraPose {
  readonly stop: OpticsTourStop;
  readonly stopIndex: number;
  readonly stopCount: number;
  readonly theta: number;
  readonly phi: number;
  readonly radius: number;
  readonly lookAt: readonly [number, number, number];
  readonly stopProgress: number;
  readonly transitionBlend: number;
}

/**
 * 4-Stop Guided Cinematic Camera Tour across the Zeiss Optical Bench:
 * 1. Glass Prism & Caustic Dispersion
 * 2. Senior Optical Physicist & Spectrophotometer
 * 3. Laser Collimator Rail
 * 4. Full Optical Bench
 */
export const OPTICS_TOUR_STOPS: readonly OpticsTourStop[] = [
  {
    id: 'prism_caustic',
    order: 1,
    theta: -0.14,
    phi: 1.16,
    radius: 3.95,
    lookAt: [0.18, 0.76, 0.48],
    orbitDriftRad: 0.18,
    durationSec: 5.4,
    transitionSec: 0.85,
    linkedPhase: 'prism_split',
    linkedSpecimen: 'prism',
  },
  {
    id: 'physicist_spectrophotometer',
    order: 2,
    theta: 0.46,
    phi: 1.22,
    radius: 3.55,
    lookAt: [-2.18, 0.98, -1.82],
    orbitDriftRad: 0.14,
    durationSec: 5.4,
    transitionSec: 0.85,
    linkedPhase: 'caustic_focus',
    linkedSpecimen: 'colorchecker',
  },
  {
    id: 'laser_collimator_rail',
    order: 3,
    theta: -0.30,
    phi: 1.18,
    radius: 4.15,
    lookAt: [0.34, 0.54, 1.28],
    orbitDriftRad: 0.22,
    durationSec: 5.4,
    transitionSec: 0.85,
    linkedPhase: 'laser_align',
    linkedSpecimen: 'prism',
  },
  {
    id: 'full_optical_bench',
    order: 4,
    theta: 0.22,
    phi: 1.13,
    radius: 6.85,
    lookAt: [-0.14, 0.72, -0.14],
    orbitDriftRad: 0.12,
    durationSec: 5.4,
    transitionSec: 0.85,
    linkedPhase: 'spectral_lock',
    linkedSpecimen: 'gold_knot',
  },
] as const;

function normalizeStopIndex(index: number): number {
  const count = OPTICS_TOUR_STOPS.length;
  const rounded = Number.isFinite(index) ? Math.trunc(index) : 0;
  return ((rounded % count) + count) % count;
}

function smootherstep(t: number): number {
  const x = Math.max(0, Math.min(1, t));
  return x * x * x * (x * (x * 6 - 15) + 10);
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

export function createOpticsTourState(active = false): OpticsTourState {
  return {
    active,
    stopIndex: 0,
    previousStopIndex: OPTICS_TOUR_STOPS.length - 1,
    stopElapsedSec: 0,
    totalElapsedSec: 0,
    transitionsCompleted: 0,
  };
}

export function startOpticsTour(state: OpticsTourState, stopIndex = 0): OpticsTourState {
  const nextIndex = normalizeStopIndex(stopIndex);
  return {
    ...state,
    active: true,
    previousStopIndex: state.active ? state.stopIndex : OPTICS_TOUR_STOPS.length - 1,
    stopIndex: nextIndex,
    stopElapsedSec: 0,
  };
}

export function stopOpticsTour(state: OpticsTourState): OpticsTourState {
  if (!state.active) return state;
  return {
    ...state,
    active: false,
  };
}

export function toggleOpticsTour(state: OpticsTourState): OpticsTourState {
  return state.active ? stopOpticsTour(state) : startOpticsTour(state, 0);
}

export function jumpToOpticsTourStop(state: OpticsTourState, stopIndex: number): OpticsTourState {
  const nextIndex = normalizeStopIndex(stopIndex);
  return {
    ...state,
    active: true,
    previousStopIndex: state.stopIndex,
    stopIndex: nextIndex,
    stopElapsedSec: 0,
    transitionsCompleted: state.transitionsCompleted + 1,
  };
}

export function stepOpticsTour(
  state: OpticsTourState,
  rawDtSec: number,
): { readonly state: OpticsTourState; readonly changedStop: boolean } {
  if (!state.active) {
    return { state, changedStop: false };
  }
  const dt = Number.isFinite(rawDtSec) && rawDtSec > 0 ? Math.min(0.05, rawDtSec) : 0;
  if (dt === 0) {
    return { state, changedStop: false };
  }

  const currentStop = OPTICS_TOUR_STOPS[normalizeStopIndex(state.stopIndex)];
  let nextElapsed = state.stopElapsedSec + dt;
  let nextStopIndex = state.stopIndex;
  let prevStopIndex = state.previousStopIndex;
  let nextTransitions = state.transitionsCompleted;
  let changedStop = false;

  if (nextElapsed >= currentStop.durationSec) {
    prevStopIndex = state.stopIndex;
    nextStopIndex = normalizeStopIndex(state.stopIndex + 1);
    nextElapsed = nextElapsed - currentStop.durationSec;
    nextTransitions += 1;
    changedStop = true;
  }

  return {
    state: {
      active: true,
      stopIndex: nextStopIndex,
      previousStopIndex: prevStopIndex,
      stopElapsedSec: nextElapsed,
      totalElapsedSec: state.totalElapsedSec + dt,
      transitionsCompleted: nextTransitions,
    },
    changedStop,
  };
}

export function evaluateOpticsTourPose(state: OpticsTourState): OpticsTourCameraPose {
  const idx = normalizeStopIndex(state.stopIndex);
  const prevIdx = normalizeStopIndex(state.previousStopIndex);
  const cur = OPTICS_TOUR_STOPS[idx];
  const prev = OPTICS_TOUR_STOPS[prevIdx];

  const safeElapsed = Number.isFinite(state.stopElapsedSec) ? Math.max(0, state.stopElapsedSec) : 0;
  const stopProgress = Math.min(1, safeElapsed / Math.max(0.001, cur.durationSec));
  const rawBlend = Math.min(1, safeElapsed / Math.max(0.001, cur.transitionSec));
  const blend = smootherstep(rawBlend);

  const prevEndTheta = prev.theta + prev.orbitDriftRad * 0.5;
  const curStartTheta = cur.theta - cur.orbitDriftRad * 0.5;
  const holdFrac =
    safeElapsed > cur.transitionSec
      ? Math.min(
          1,
          (safeElapsed - cur.transitionSec) /
            Math.max(0.001, cur.durationSec - cur.transitionSec),
        )
      : 0;
  const curDriftTheta = curStartTheta + cur.orbitDriftRad * holdFrac;

  const theta = lerp(prevEndTheta, curDriftTheta, blend);
  const phi = Math.max(0.22, Math.min(1.48, lerp(prev.phi, cur.phi, blend)));
  const radius = Math.max(2.6, Math.min(10.5, lerp(prev.radius, cur.radius, blend)));
  const lookAt: readonly [number, number, number] = [
    lerp(prev.lookAt[0], cur.lookAt[0], blend),
    lerp(prev.lookAt[1], cur.lookAt[1], blend),
    lerp(prev.lookAt[2], cur.lookAt[2], blend),
  ];

  return {
    stop: cur,
    stopIndex: idx,
    stopCount: OPTICS_TOUR_STOPS.length,
    theta,
    phi,
    radius,
    lookAt,
    stopProgress,
    transitionBlend: blend,
  };
}
