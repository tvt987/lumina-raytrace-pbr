import { describe, expect, it, vi } from 'vitest';
import viteConfigRaw from '../../vite.config.ts?raw';
import appSourceRaw from '../App.tsx?raw';
import runtimeSourceRaw from '../graphics/studioStageRuntime.ts?raw';
import benchSourceRaw from '../graphics/opticalBenchScene.ts?raw';
import stageSourceRaw from '../graphics/OpticalStudioStage.tsx?raw';
import darkroomCssRaw from '../styles/darkroom.css?raw';
import { TRANSLATIONS } from '../i18n/translations';
import {
  OPTICS_TOUR_STOPS,
  createOpticsTourState,
  evaluateOpticsTourPose,
  jumpToOpticsTourStop,
  startOpticsTour,
  stepOpticsTour,
  stopOpticsTour,
  toggleOpticsTour,
} from './opticsCameraTour';
import {
  OpticsAudioFoleyEngine,
  clampIor,
  computeIorHarmonicFreqHz,
  computePhasePingProfile,
  type AudioContextLike,
  type AudioParamLike,
} from './opticsAudioFoley';

const EMOJI_PATTERN = /[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u;

function createMockAudioParam(initial = 0): AudioParamLike & {
  readonly calls: Array<{ method: string; args: number[] }>;
} {
  const calls: Array<{ method: string; args: number[] }> = [];
  return {
    value: initial,
    calls,
    setValueAtTime(v: number, t: number) {
      this.value = v;
      calls.push({ method: 'setValueAtTime', args: [v, t] });
    },
    linearRampToValueAtTime(v: number, t: number) {
      this.value = v;
      calls.push({ method: 'linearRampToValueAtTime', args: [v, t] });
    },
    exponentialRampToValueAtTime(v: number, t: number) {
      this.value = v;
      calls.push({ method: 'exponentialRampToValueAtTime', args: [v, t] });
    },
    setTargetAtTime(v: number, t: number, tc: number) {
      this.value = v;
      calls.push({ method: 'setTargetAtTime', args: [v, t, tc] });
    },
  };
}

function createMockAudioContext() {
  let state: 'running' | 'suspended' | 'closed' = 'suspended';
  const gains: Array<{ gain: ReturnType<typeof createMockAudioParam>; disconnected: boolean }> = [];
  const oscillators: Array<{
    type: OscillatorType;
    frequency: ReturnType<typeof createMockAudioParam>;
    started: boolean;
    stopped: boolean;
  }> = [];
  const filters: Array<{
    type: BiquadFilterType;
    frequency: ReturnType<typeof createMockAudioParam>;
    Q: ReturnType<typeof createMockAudioParam>;
  }> = [];

  const resume = vi.fn(async () => {
    state = 'running';
  });
  const suspend = vi.fn(async () => {
    state = 'suspended';
  });
  const close = vi.fn(async () => {
    state = 'closed';
  });

  const ctx: AudioContextLike = {
    get currentTime() {
      return 1.25;
    },
    get state() {
      return state;
    },
    destination: {
      connect: vi.fn(),
      disconnect: vi.fn(),
    },
    createGain() {
      const entry = { gain: createMockAudioParam(1), disconnected: false };
      gains.push(entry);
      return {
        gain: entry.gain,
        connect: vi.fn(),
        disconnect: vi.fn(() => {
          entry.disconnected = true;
        }),
      };
    },
    createOscillator() {
      const entry = {
        type: 'sine' as OscillatorType,
        frequency: createMockAudioParam(440),
        started: false,
        stopped: false,
      };
      oscillators.push(entry);
      return {
        get type() {
          return entry.type;
        },
        set type(next: OscillatorType) {
          entry.type = next;
        },
        frequency: entry.frequency,
        connect: vi.fn(),
        disconnect: vi.fn(),
        start: vi.fn(() => {
          entry.started = true;
        }),
        stop: vi.fn(() => {
          entry.stopped = true;
        }),
      };
    },
    createBiquadFilter() {
      const entry = {
        type: 'lowpass' as BiquadFilterType,
        frequency: createMockAudioParam(2000),
        Q: createMockAudioParam(1),
      };
      filters.push(entry);
      return {
        get type() {
          return entry.type;
        },
        set type(next: BiquadFilterType) {
          entry.type = next;
        },
        frequency: entry.frequency,
        Q: entry.Q,
        connect: vi.fn(),
        disconnect: vi.fn(),
      };
    },
    resume,
    suspend,
    close,
  };

  return { ctx, gains, oscillators, filters, resume, suspend, close };
}

describe('Wave 19A Zero-Lag Hardening & Bundle Preload Hygiene', () => {
  it('excludes ProjectDocsDrawer, workbench-deep, and audio-foley from modulePreload', () => {
    expect(viteConfigRaw).toContain('modulePreload');
    expect(viteConfigRaw).toContain('resolveDependencies');
    expect(viteConfigRaw).toContain('ProjectDocsDrawer');
    expect(viteConfigRaw).toContain('workbench-deep');
    expect(viteConfigRaw).toContain('audio-foley');
    expect(viteConfigRaw).toContain('optics-core');
    expect(viteConfigRaw).toContain('chunkSizeWarningLimit');
  });

  it('downscales 2048 shadow maps and uses BasicShadowMap on SwiftShader', () => {
    expect(runtimeSourceRaw).not.toContain('shadowMapSize: 2048');
    expect(runtimeSourceRaw).toContain('shadowMapSize: 1024');
    expect(runtimeSourceRaw).toContain('shadowMapSize: 512');
    expect(runtimeSourceRaw).toContain('THREE.BasicShadowMap');

    expect(benchSourceRaw).not.toContain('2048');
    expect(benchSourceRaw).toContain("tier === 'high-gpu' ? 1024 : 512");
  });

  it('uses startTransition and useDeferredValue in App.tsx and defers ProjectDocsDrawer until clicked', () => {
    expect(appSourceRaw).toContain('useDeferredValue');
    expect(appSourceRaw).toContain('startTransition');
    expect(appSourceRaw).toContain('docsMounted');
    expect(appSourceRaw).toContain('initialOpen');
  });

  it('preserves zero backdrop-filter blur and zero UI emojis across updated stage & CSS', () => {
    expect(darkroomCssRaw).not.toMatch(/backdrop-filter\s*:/i);
    expect(EMOJI_PATTERN.test(stageSourceRaw)).toBe(false);
    expect(EMOJI_PATTERN.test(appSourceRaw)).toBe(false);
    expect(stageSourceRaw).toContain('data-testid="toggle-tour"');
    expect(stageSourceRaw).toContain('data-testid="toggle-sound"');
    expect(stageSourceRaw).toContain("import('../engines/opticsAudioFoley')");
  });
});

describe('Wave 19D 4-Stop Guided Cinematic Camera Tour Kinematics', () => {
  it('defines the exact 4 ordered stops with valid orbital bounds and bilingual labels', () => {
    expect(OPTICS_TOUR_STOPS).toHaveLength(4);
    expect(OPTICS_TOUR_STOPS.map((s) => s.id)).toEqual([
      'prism_caustic',
      'goniometer_detector_carriage',
      'laser_collimator_rail',
      'full_optical_bench',
    ]);

    const linkedPhases = new Set(OPTICS_TOUR_STOPS.map((s) => s.linkedPhase));
    expect(linkedPhases.size).toBe(4);

    for (const stop of OPTICS_TOUR_STOPS) {
      expect(stop.radius).toBeGreaterThanOrEqual(2.6);
      expect(stop.radius).toBeLessThanOrEqual(10.5);
      expect(stop.phi).toBeGreaterThanOrEqual(0.22);
      expect(stop.phi).toBeLessThanOrEqual(1.48);
      expect(stop.durationSec).toBeGreaterThan(stop.transitionSec);
    }

    for (const locale of ['en', 'vi'] as const) {
      const stage = TRANSLATIONS[locale].stage;
      expect(EMOJI_PATTERN.test(stage.soundOff)).toBe(false);
      expect(EMOJI_PATTERN.test(stage.soundOn)).toBe(false);
      expect(EMOJI_PATTERN.test(stage.tourStart)).toBe(false);
      expect(EMOJI_PATTERN.test(stage.tourStop)).toBe(false);
      for (const stop of OPTICS_TOUR_STOPS) {
        const label = stage.tourStops[stop.id];
        expect(label.length).toBeGreaterThan(6);
        expect(EMOJI_PATTERN.test(label)).toBe(false);
      }
    }
  });

  it('clamps delta time, glides smoothly across all 4 stops, and wraps cleanly', () => {
    const idle = createOpticsTourState(false);
    expect(stepOpticsTour(idle, 0.05).state).toBe(idle);

    let state = toggleOpticsTour(idle);
    expect(state.active).toBe(true);
    expect(state.stopIndex).toBe(0);

    // Oversized dt is clamped strictly to 0.05s
    const clampedStep = stepOpticsTour(state, 9.5);
    expect(clampedStep.state.stopElapsedSec).toBeCloseTo(0.05, 6);
    expect(stepOpticsTour(state, -1).state).toBe(state);
    expect(stepOpticsTour(state, Number.NaN).state).toBe(state);

    const visitedStops = new Set<number>([state.stopIndex]);
    for (let i = 0; i < 460; i++) {
      const stepped = stepOpticsTour(state, 0.05);
      state = stepped.state;
      visitedStops.add(state.stopIndex);

      const pose = evaluateOpticsTourPose(state);
      expect(Number.isFinite(pose.theta)).toBe(true);
      expect(pose.phi).toBeGreaterThanOrEqual(0.22);
      expect(pose.phi).toBeLessThanOrEqual(1.48);
      expect(pose.radius).toBeGreaterThanOrEqual(2.6);
      expect(pose.radius).toBeLessThanOrEqual(10.5);
      expect(pose.stopProgress).toBeGreaterThanOrEqual(0);
      expect(pose.stopProgress).toBeLessThanOrEqual(1);
    }

    expect(visitedStops.size).toBe(4);
    expect(state.transitionsCompleted).toBeGreaterThanOrEqual(4);

    // Jump directly to stop 2 and then stop cleanly
    const jumped = jumpToOpticsTourStop(state, 2);
    expect(jumped.active).toBe(true);
    expect(jumped.stopIndex).toBe(2);

    const stopped = stopOpticsTour(jumped);
    expect(stopped.active).toBe(false);
    expect(startOpticsTour(stopped, 1).stopIndex).toBe(1);
  });
});

describe('Wave 19D Opt-In Procedural Web Audio Optical Lab Foley', () => {
  it('maps refractive index IOR monotonically to crystalline glass-harp frequencies', () => {
    expect(clampIor(Number.NaN)).toBe(1.52);
    expect(clampIor(0.5)).toBe(1.05);
    expect(clampIor(4.2)).toBe(2.45);

    const fLow = computeIorHarmonicFreqHz(1.05);
    const fBk7 = computeIorHarmonicFreqHz(1.52);
    const fSf11 = computeIorHarmonicFreqHz(1.78);
    const fDiamond = computeIorHarmonicFreqHz(2.45);

    expect(fLow).toBeCloseTo(440, 4);
    expect(fDiamond).toBeCloseTo(880, 4);
    expect(fBk7).toBeGreaterThan(fLow);
    expect(fSf11).toBeGreaterThan(fBk7);
    expect(fDiamond).toBeGreaterThan(fSf11);

    const freqs = new Set([
      computePhasePingProfile('laser_align').baseFreqHz,
      computePhasePingProfile('prism_split').baseFreqHz,
      computePhasePingProfile('caustic_focus').baseFreqHz,
      computePhasePingProfile('spectral_lock').baseFreqHz,
    ]);
    expect(freqs.size).toBe(4);
  });

  it('starts muted by default and degrades safely when Web Audio is unavailable', () => {
    const factory = vi.fn(() => null);
    const engine = new OpticsAudioFoleyEngine({ audioContextFactory: factory });

    expect(engine.isEnabled()).toBe(false);
    expect(factory).not.toHaveBeenCalled();

    // Turning ON with null AudioContext fails gracefully without throwing
    expect(engine.setEnabled(true)).toBe(false);
    expect(factory).toHaveBeenCalledTimes(1);
    expect(engine.isSupported()).toBe(false);
    expect(engine.isEnabled()).toBe(false);
    expect(engine.playCalibrationPing('prism_split')).toBe(false);

    engine.dispose();
  });

  it('synthesizes IOR harmonics, laser pings, auto-silences on modal/hidden/paused, and disposes cleanly', () => {
    let fakeNow = 1000;
    const mock = createMockAudioContext();
    const factory = vi.fn(() => mock.ctx);
    const engine = new OpticsAudioFoleyEngine({
      audioContextFactory: factory,
      nowMs: () => fakeNow,
    });

    // Zero AudioContext allocations while muted
    engine.updateOpticsTelemetry({ ior: 1.78, roughness: 0.14 });
    expect(factory).not.toHaveBeenCalled();
    expect(engine.playCalibrationPing('laser_align')).toBe(false);

    // Enable -> constructs glass-harp graph, resumes AudioContext, plays welcome shimmer
    expect(engine.setEnabled(true)).toBe(true);
    expect(factory).toHaveBeenCalledTimes(1);
    expect(mock.resume).toHaveBeenCalled();
    expect(mock.oscillators.length).toBeGreaterThanOrEqual(2);
    expect(mock.filters.length).toBe(1);
    expect(engine.getState().pingCount).toBe(1);

    // Updating IOR retunes glass-harp oscillators & triggers refraction chime after cooldown
    fakeNow += 250;
    engine.updateOpticsTelemetry({ ior: 2.42, roughness: 0.08, dispersionSpread: 0.92 });
    expect(engine.getState().currentFundamentalHz).toBeCloseTo(computeIorHarmonicFreqHz(2.42), 3);
    expect(engine.getState().pingCount).toBe(2);

    // Phase calibration ping & tour stop cue fire cleanly while audible
    expect(engine.playCalibrationPing('spectral_lock', 2.42)).toBe(true);
    expect(engine.playTourStopCue(1, 1.52)).toBe(true);
    expect(engine.getState().pingCount).toBe(4);

    // Modal pause (Docs open / tvt:pause-bg-webgl) immediately silences & suspends
    engine.setSilenced('modal', true);
    expect(engine.isSilenced()).toBe(true);
    expect(mock.suspend).toHaveBeenCalled();
    expect(engine.playCalibrationPing('laser_align')).toBe(false);

    // Hidden tab stacks cleanly with modal pause; clearing only modal stays silenced
    engine.setSilenced('hidden', true);
    engine.setSilenced('modal', false);
    expect(engine.isSilenced()).toBe(true);

    // Clearing hidden restores audibility
    engine.setSilenced('hidden', false);
    expect(engine.isSilenced()).toBe(false);
    expect(engine.playCalibrationPing('caustic_focus')).toBe(true);

    // Full disposal stops oscillators & closes context
    engine.dispose();
    expect(mock.close).toHaveBeenCalledTimes(1);
    expect(engine.isEnabled()).toBe(false);
    expect(engine.setEnabled(true)).toBe(false);
  });
});
