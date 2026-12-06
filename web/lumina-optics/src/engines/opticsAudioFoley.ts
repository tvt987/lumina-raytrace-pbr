import type { OpticsActivityPhaseId } from './opticsActivityDirector';

export interface PhasePingProfile {
  readonly baseFreqHz: number;
  readonly overtoneRatio: number;
  readonly durationSec: number;
  readonly arpeggioSteps: readonly number[];
}

export interface OpticsAudioTelemetry {
  readonly ior: number;
  readonly dispersionSpread?: number;
  readonly roughness?: number;
}

export type AudioSilenceReason = 'hidden' | 'modal' | 'paused';

export interface OpticsAudioState {
  readonly supported: boolean;
  readonly enabled: boolean;
  readonly silenced: boolean;
  readonly activeSilenceReasons: readonly AudioSilenceReason[];
  readonly currentFundamentalHz: number;
  readonly pingCount: number;
}

/**
 * Minimal structural interface matching the Web Audio API subset we use.
 * Allows clean deterministic unit testing without browser audio hardware.
 */
export interface AudioParamLike {
  value: number;
  setValueAtTime(value: number, startTime: number): unknown;
  linearRampToValueAtTime(value: number, endTime: number): unknown;
  exponentialRampToValueAtTime(value: number, endTime: number): unknown;
  setTargetAtTime(target: number, startTime: number, timeConstant: number): unknown;
  cancelScheduledValues?(cancelTime: number): unknown;
}

export interface AudioNodeLike {
  connect(destination: AudioNodeLike): unknown;
  disconnect(): void;
}

export interface GainNodeLike extends AudioNodeLike {
  readonly gain: AudioParamLike;
}

export interface BiquadFilterNodeLike extends AudioNodeLike {
  type: BiquadFilterType;
  readonly frequency: AudioParamLike;
  readonly Q: AudioParamLike;
}

export interface OscillatorNodeLike extends AudioNodeLike {
  type: OscillatorType;
  readonly frequency: AudioParamLike;
  start(when?: number): void;
  stop(when?: number): void;
}

export interface AudioContextLike {
  readonly currentTime: number;
  readonly state: AudioContextState | string;
  readonly destination: AudioNodeLike;
  createGain(): GainNodeLike;
  createOscillator(): OscillatorNodeLike;
  createBiquadFilter(): BiquadFilterNodeLike;
  resume(): Promise<void>;
  suspend(): Promise<void>;
  close(): Promise<void>;
}

export interface OpticsAudioFoleyOptions {
  readonly audioContextFactory?: () => AudioContextLike | null;
  readonly nowMs?: () => number;
}

const IOR_MIN = 1.05;
const IOR_MAX = 2.45;
const BASE_HARP_MIN_HZ = 440; // A4
const BASE_HARP_MAX_HZ = 880; // A5
const AMBIENT_GAIN_LEVEL = 0.028;
const PING_PEAK_GAIN = 0.068;
const IOR_CHIME_COOLDOWN_MS = 160;
const IOR_CHIME_DELTA_THRESHOLD = 0.035;

export function clampIor(ior: number): number {
  if (!Number.isFinite(ior)) return 1.52;
  return Math.max(IOR_MIN, Math.min(IOR_MAX, ior));
}

/**
 * Maps optical refractive index (1.05..2.45) monotonically to a crystalline
 * glass-harp harmonic fundamental in [440 Hz, 880 Hz].
 */
export function computeIorHarmonicFreqHz(ior: number): number {
  const clamped = clampIor(ior);
  const norm = (clamped - IOR_MIN) / (IOR_MAX - IOR_MIN);
  return BASE_HARP_MIN_HZ * Math.pow(BASE_HARP_MAX_HZ / BASE_HARP_MIN_HZ, norm);
}

export function computePhasePingProfile(phaseId: OpticsActivityPhaseId): PhasePingProfile {
  switch (phaseId) {
    case 'laser_align':
      return {
        baseFreqHz: 740.0, // F#5 laser micrometer calibration ping
        overtoneRatio: 2.0,
        durationSec: 0.19,
        arpeggioSteps: [1.0, 1.5],
      };
    case 'prism_split':
      return {
        baseFreqHz: 587.33, // D5 spectral dispersion crystal arpeggio
        overtoneRatio: 1.5,
        durationSec: 0.28,
        arpeggioSteps: [1.0, 1.25, 1.5, 2.0],
      };
    case 'caustic_focus':
      return {
        baseFreqHz: 523.25, // C5 focused glass-bowl harmonic shimmer
        overtoneRatio: 2.0,
        durationSec: 0.25,
        arpeggioSteps: [1.0, 1.5, 2.0],
      };
    case 'spectral_lock':
      return {
        baseFreqHz: 659.25, // E5 pure coherence lock chord
        overtoneRatio: 1.498,
        durationSec: 0.32,
        arpeggioSteps: [1.0, 1.498, 2.0],
      };
  }
}

function defaultAudioContextFactory(): AudioContextLike | null {
  if (typeof window === 'undefined') return null;
  const win = window as unknown as {
    AudioContext?: new () => AudioContextLike;
    webkitAudioContext?: new () => AudioContextLike;
  };
  const Ctor = win.AudioContext ?? win.webkitAudioContext;
  if (!Ctor) return null;
  try {
    return new Ctor();
  } catch {
    return null;
  }
}

/**
 * Opt-in procedural Web Audio optical laboratory foley synthesizer.
 * Muted by default (zero AudioContext allocation until explicitly toggled ON).
 * Automatically silences on document.hidden, tvt:pause-bg-webgl (Docs modal), or stage pause.
 */
export class OpticsAudioFoleyEngine {
  private readonly contextFactory: () => AudioContextLike | null;
  private readonly nowMs: () => number;

  private ctx: AudioContextLike | null = null;
  private masterGain: GainNodeLike | null = null;
  private padGain: GainNodeLike | null = null;
  private padFilter: BiquadFilterNodeLike | null = null;
  private oscFundamental: OscillatorNodeLike | null = null;
  private oscFifth: OscillatorNodeLike | null = null;

  private enabled = false;
  private supported = true;
  private disposed = false;
  private currentIor = 1.52;
  private currentFundamentalHz = computeIorHarmonicFreqHz(1.52);
  private lastChimeIor = 1.52;
  private lastChimeAtMs = -1000;
  private pingCount = 0;
  private readonly silenceReasons = new Set<AudioSilenceReason>();
  private lifecycleAttached = false;

  public constructor(options: OpticsAudioFoleyOptions = {}) {
    this.contextFactory = options.audioContextFactory ?? defaultAudioContextFactory;
    this.nowMs = options.nowMs ?? (() => (typeof performance !== 'undefined' ? performance.now() : Date.now()));
  }

  public isEnabled(): boolean {
    return this.enabled;
  }

  public isSupported(): boolean {
    return this.supported;
  }

  public isSilenced(): boolean {
    return this.silenceReasons.size > 0;
  }

  public getState(): OpticsAudioState {
    return {
      supported: this.supported,
      enabled: this.enabled,
      silenced: this.isSilenced(),
      activeSilenceReasons: Array.from(this.silenceReasons),
      currentFundamentalHz: this.currentFundamentalHz,
      pingCount: this.pingCount,
    };
  }

  public attachLifecycleGuards(): void {
    if (this.lifecycleAttached || this.disposed) return;
    this.lifecycleAttached = true;

    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', this.handleVisibilityChange);
      if (document.hidden) {
        this.setSilenced('hidden', true);
      }
    }
    if (typeof window !== 'undefined') {
      window.addEventListener('tvt:pause-bg-webgl', this.handleModalPause);
    }
  }

  public setEnabled(next: boolean): boolean {
    if (this.disposed) return false;
    if (!next) {
      this.enabled = false;
      this.applyMasterAudibility();
      return false;
    }

    if (!this.ensureAudioGraph()) {
      this.enabled = false;
      this.supported = false;
      return false;
    }

    this.enabled = true;
    this.applyMasterAudibility();
    if (!this.isSilenced()) {
      this.playPrismRefractionChime(this.currentIor, true);
    }
    return true;
  }

  public toggle(): boolean {
    return this.setEnabled(!this.enabled);
  }

  public setSilenced(reason: AudioSilenceReason, silenced: boolean): void {
    if (this.disposed) return;
    if (silenced) {
      this.silenceReasons.add(reason);
    } else {
      this.silenceReasons.delete(reason);
    }
    this.applyMasterAudibility();
  }

  public updateOpticsTelemetry(telemetry: OpticsAudioTelemetry): void {
    if (this.disposed) return;
    const clampedIor = clampIor(telemetry.ior);
    this.currentIor = clampedIor;
    const nextFreq = computeIorHarmonicFreqHz(clampedIor);
    this.currentFundamentalHz = nextFreq;

    if (!this.ctx || !this.oscFundamental || !this.oscFifth || !this.padFilter) {
      return;
    }

    const t = this.ctx.currentTime;
    try {
      this.oscFundamental.frequency.setTargetAtTime(nextFreq, t, 0.08);
      this.oscFifth.frequency.setTargetAtTime(nextFreq * 1.4983, t, 0.08);

      const rough = Number.isFinite(telemetry.roughness)
        ? Math.max(0.04, Math.min(0.95, telemetry.roughness as number))
        : 0.22;
      const spread = Number.isFinite(telemetry.dispersionSpread)
        ? Math.max(0, Math.min(1, telemetry.dispersionSpread as number))
        : 0.45;
      const cutoffHz = 1400 + (1 - rough) * 1450 + spread * 480;
      this.padFilter.frequency.setTargetAtTime(cutoffHz, t, 0.09);
    } catch {
      // Defensive guard for non-standard audio params
    }

    if (this.enabled && !this.isSilenced()) {
      const now = this.nowMs();
      if (
        Math.abs(clampedIor - this.lastChimeIor) >= IOR_CHIME_DELTA_THRESHOLD &&
        now - this.lastChimeAtMs >= IOR_CHIME_COOLDOWN_MS
      ) {
        this.playPrismRefractionChime(clampedIor, true);
      }
    }
  }

  public playCalibrationPing(phaseId: OpticsActivityPhaseId, ior?: number): boolean {
    if (this.disposed || !this.enabled || this.isSilenced() || !this.ctx || !this.masterGain) {
      return false;
    }

    const profile = computePhasePingProfile(phaseId);
    const iorRatio = computeIorHarmonicFreqHz(ior ?? this.currentIor) / computeIorHarmonicFreqHz(1.52);
    const pitchScale = 0.85 + 0.15 * iorRatio;
    const baseTime = this.ctx.currentTime;

    try {
      profile.arpeggioSteps.forEach((step, idx) => {
        if (!this.ctx || !this.masterGain) return;
        const start = baseTime + idx * 0.042;
        const freq = profile.baseFreqHz * step * pitchScale;
        const osc = this.ctx.createOscillator();
        const env = this.ctx.createGain();
        osc.type = idx === 0 ? 'sine' : 'triangle';
        osc.frequency.setValueAtTime(freq, start);

        const peak = PING_PEAK_GAIN / (1 + idx * 0.35);
        env.gain.setValueAtTime(0.0001, start);
        env.gain.linearRampToValueAtTime(peak, start + 0.008);
        env.gain.exponentialRampToValueAtTime(0.0001, start + profile.durationSec);

        osc.connect(env);
        env.connect(this.masterGain);
        osc.start(start);
        osc.stop(start + profile.durationSec + 0.02);
      });
      this.pingCount += 1;
      return true;
    } catch {
      return false;
    }
  }

  public playPrismRefractionChime(ior = this.currentIor, force = false): boolean {
    if (this.disposed || !this.enabled || this.isSilenced() || !this.ctx || !this.masterGain) {
      return false;
    }
    const now = this.nowMs();
    if (!force && now - this.lastChimeAtMs < 60) {
      return false;
    }
    this.lastChimeAtMs = now;
    this.lastChimeIor = clampIor(ior);

    const fundamental = computeIorHarmonicFreqHz(ior);
    const t = this.ctx.currentTime;
    const harmonics = [1.0, 2.0, 2.997];

    try {
      harmonics.forEach((mult, idx) => {
        if (!this.ctx || !this.masterGain) return;
        const osc = this.ctx.createOscillator();
        const env = this.ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(fundamental * mult, t);

        const peak = (PING_PEAK_GAIN * 0.62) / (idx + 1);
        const decay = 0.22 + idx * 0.04;
        env.gain.setValueAtTime(0.0001, t);
        env.gain.linearRampToValueAtTime(peak, t + 0.01);
        env.gain.exponentialRampToValueAtTime(0.0001, t + decay);

        osc.connect(env);
        env.connect(this.masterGain);
        osc.start(t);
        osc.stop(t + decay + 0.02);
      });
      this.pingCount += 1;
      return true;
    } catch {
      return false;
    }
  }

  public playTourStopCue(stopIndex: number, ior = this.currentIor): boolean {
    const phaseMap: readonly OpticsActivityPhaseId[] = [
      'prism_split',
      'caustic_focus',
      'laser_align',
      'spectral_lock',
    ];
    const phase = phaseMap[((stopIndex % phaseMap.length) + phaseMap.length) % phaseMap.length];
    return this.playCalibrationPing(phase, ior);
  }

  public dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.enabled = false;

    if (this.lifecycleAttached) {
      if (typeof document !== 'undefined') {
        document.removeEventListener('visibilitychange', this.handleVisibilityChange);
      }
      if (typeof window !== 'undefined') {
        window.removeEventListener('tvt:pause-bg-webgl', this.handleModalPause);
      }
      this.lifecycleAttached = false;
    }

    try {
      this.oscFundamental?.stop();
      this.oscFifth?.stop();
      this.oscFundamental?.disconnect();
      this.oscFifth?.disconnect();
      this.padFilter?.disconnect();
      this.padGain?.disconnect();
      this.masterGain?.disconnect();
      void this.ctx?.close();
    } catch {
      // Ignore cleanup errors on already closed AudioContext
    }

    this.oscFundamental = null;
    this.oscFifth = null;
    this.padFilter = null;
    this.padGain = null;
    this.masterGain = null;
    this.ctx = null;
  }

  private ensureAudioGraph(): boolean {
    if (this.ctx) return true;
    const ctx = this.contextFactory();
    if (!ctx) {
      this.supported = false;
      return false;
    }

    try {
      const masterGain = ctx.createGain();
      masterGain.gain.setValueAtTime(0.0, ctx.currentTime);
      masterGain.connect(ctx.destination);

      const padFilter = ctx.createBiquadFilter();
      padFilter.type = 'lowpass';
      padFilter.frequency.setValueAtTime(2200, ctx.currentTime);
      padFilter.Q.setValueAtTime(1.8, ctx.currentTime);

      const padGain = ctx.createGain();
      padGain.gain.setValueAtTime(AMBIENT_GAIN_LEVEL, ctx.currentTime);

      const oscFundamental = ctx.createOscillator();
      oscFundamental.type = 'sine';
      oscFundamental.frequency.setValueAtTime(this.currentFundamentalHz, ctx.currentTime);

      const oscFifth = ctx.createOscillator();
      oscFifth.type = 'sine';
      oscFifth.frequency.setValueAtTime(this.currentFundamentalHz * 1.4983, ctx.currentTime);

      oscFundamental.connect(padFilter);
      oscFifth.connect(padFilter);
      padFilter.connect(padGain);
      padGain.connect(masterGain);

      oscFundamental.start(ctx.currentTime);
      oscFifth.start(ctx.currentTime);

      this.ctx = ctx;
      this.masterGain = masterGain;
      this.padFilter = padFilter;
      this.padGain = padGain;
      this.oscFundamental = oscFundamental;
      this.oscFifth = oscFifth;
      this.supported = true;
      return true;
    } catch {
      this.supported = false;
      return false;
    }
  }

  private applyMasterAudibility(): void {
    if (!this.ctx || !this.masterGain) return;
    const audible = this.enabled && !this.isSilenced();
    const t = this.ctx.currentTime;
    try {
      this.masterGain.gain.setTargetAtTime(audible ? 1.0 : 0.0, t, 0.045);
      if (audible) {
        if (this.ctx.state === 'suspended') {
          void this.ctx.resume();
        }
      } else if (this.ctx.state === 'running') {
        void this.ctx.suspend();
      }
    } catch {
      // Defensive guard against closed contexts
    }
  }

  private readonly handleVisibilityChange = (): void => {
    if (typeof document === 'undefined') return;
    this.setSilenced('hidden', document.hidden);
  };

  private readonly handleModalPause = (ev: Event): void => {
    const paused = Boolean((ev as CustomEvent<{ paused?: boolean }>).detail?.paused);
    this.setSilenced('modal', paused);
  };
}
