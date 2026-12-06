import { describe, expect, it } from 'vitest';
import {
  OPTICS_ACTIVITY_PHASES,
  OPTICS_PHASE_ORDER,
  createOpticsDirectorState,
  evaluateOpticsChoreography,
  getNextOpticsPhaseId,
  getOpticsPhaseSpec,
  selectOpticsPhase,
  stepOpticsDirector,
  toggleOpticsAutoCycle,
} from './opticsActivityDirector';
import { TRANSLATIONS } from '../i18n/translations';

const EMOJI_PATTERN = /[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u;

describe('Optics Activity Director — Wave 18 Living World Choreography', () => {
  it('defines 4 ordered bilingual experiment phases with distinct physical targets', () => {
    expect(OPTICS_ACTIVITY_PHASES).toHaveLength(4);
    expect(OPTICS_PHASE_ORDER).toEqual([
      'laser_align',
      'prism_split',
      'caustic_focus',
      'spectral_lock',
    ]);

    for (const phase of OPTICS_ACTIVITY_PHASES) {
      expect(phase.durationSec).toBeGreaterThan(2);
      expect(phase.labelEn.length).toBeGreaterThan(4);
      expect(phase.labelVi.length).toBeGreaterThan(4);
      expect(EMOJI_PATTERN.test(phase.labelEn)).toBe(false);
      expect(EMOJI_PATTERN.test(phase.labelVi)).toBe(false);
      expect(EMOJI_PATTERN.test(phase.summaryEn)).toBe(false);
      expect(EMOJI_PATTERN.test(phase.summaryVi)).toBe(false);
    }

    const align = getOpticsPhaseSpec('laser_align').targets;
    const split = getOpticsPhaseSpec('prism_split').targets;
    const caustic = getOpticsPhaseSpec('caustic_focus').targets;
    const lock = getOpticsPhaseSpec('spectral_lock').targets;

    expect(align.micrometerSpinRate).toBeGreaterThan(split.micrometerSpinRate);
    expect(align.pilotBeamOpacity).toBeGreaterThan(caustic.pilotBeamOpacity);
    expect(split.rainbowSpread).toBeGreaterThan(align.rainbowSpread);
    expect(split.turretAngleRad).toBeGreaterThan(align.turretAngleRad);
    expect(caustic.causticFocus).toBeGreaterThan(split.causticFocus);
    expect(caustic.tabletInspect).toBeGreaterThan(align.tabletInspect);
    expect(lock.coherenceLock).toBe(1.0);
    expect(lock.signOffLift).toBe(1.0);
  });

  it('cycles deterministically through all 4 phases when autoCycle is enabled', () => {
    expect(getNextOpticsPhaseId('laser_align')).toBe('prism_split');
    expect(getNextOpticsPhaseId('prism_split')).toBe('caustic_focus');
    expect(getNextOpticsPhaseId('caustic_focus')).toBe('spectral_lock');
    expect(getNextOpticsPhaseId('spectral_lock')).toBe('laser_align');

    let state = createOpticsDirectorState('laser_align', true);
    const seen = new Set([state.activePhase]);

    // Step in clamped 0.05s increments across ~30s simulated time
    for (let i = 0; i < 620; i++) {
      state = stepOpticsDirector(state, 0.05);
      seen.add(state.activePhase);
    }

    expect(seen.size).toBe(4);
    expect(state.transitionCount).toBeGreaterThanOrEqual(4);
    expect(state.totalElapsedSec).toBeCloseTo(31.0, 4);
  });

  it('clamps non-finite, negative, and oversized delta times strictly to [0, 0.05]', () => {
    const initial = createOpticsDirectorState('laser_align', true);
    expect(stepOpticsDirector(initial, -1)).toBe(initial);
    expect(stepOpticsDirector(initial, 0)).toBe(initial);
    expect(stepOpticsDirector(initial, Number.NaN)).toBe(initial);

    const stepped = stepOpticsDirector(initial, 2.5);
    expect(stepped.phaseElapsedSec).toBeCloseTo(0.05, 6);
    expect(stepped.totalElapsedSec).toBeCloseTo(0.05, 6);
  });

  it('supports manual phase selection, pinning autoCycle off, and toggling autoCycle back on', () => {
    const s0 = createOpticsDirectorState('laser_align', true);
    const s1 = selectOpticsPhase(s0, 'prism_split');
    expect(s1.activePhase).toBe('prism_split');
    expect(s1.autoCycle).toBe(false);
    expect(s1.phaseElapsedSec).toBe(0);
    expect(s1.transitionCount).toBe(1);

    // Stepping for >10s while autoCycle=false stays pinned on prism_split
    let pinned = s1;
    for (let i = 0; i < 240; i++) {
      pinned = stepOpticsDirector(pinned, 0.05);
    }
    expect(pinned.activePhase).toBe('prism_split');
    expect(pinned.transitionCount).toBe(1);

    // Re-enabling autoCycle allows progression again
    const resumed = toggleOpticsAutoCycle(pinned);
    expect(resumed.autoCycle).toBe(true);
    const next = stepOpticsDirector(resumed, 0.05);
    expect(next.activePhase).toBe('caustic_focus');
  });

  it('evaluates bounded choreography wave frames cleanly', () => {
    for (const id of OPTICS_PHASE_ORDER) {
      const frame = evaluateOpticsChoreography(id, 2.25, 9.4);
      expect(frame.phaseId).toBe(id);
      expect(frame.phaseProgress).toBeGreaterThanOrEqual(0);
      expect(frame.phaseProgress).toBeLessThanOrEqual(1);
      expect(frame.pulseWave).toBeGreaterThanOrEqual(0);
      expect(frame.pulseWave).toBeLessThanOrEqual(1);
      expect(frame.breathCycle).toBeGreaterThanOrEqual(-1);
      expect(frame.breathCycle).toBeLessThanOrEqual(1);
      expect(frame.photonFlowOffset).toBeGreaterThanOrEqual(0);
      expect(frame.photonFlowOffset).toBeLessThan(1);
    }
  });

  it('keeps EN and VI Living Experiment Bar dictionary labels clean and emoji-free', () => {
    for (const locale of ['en', 'vi'] as const) {
      const lab = TRANSLATIONS[locale].stage.livingLab;
      expect(lab.barLabel.length).toBeGreaterThan(5);
      expect(EMOJI_PATTERN.test(lab.badge)).toBe(false);
      for (const id of OPTICS_PHASE_ORDER) {
        expect(lab.phases[id].length).toBeGreaterThan(4);
        expect(lab.cues[id].length).toBeGreaterThan(4);
        expect(EMOJI_PATTERN.test(lab.phases[id])).toBe(false);
        expect(EMOJI_PATTERN.test(lab.cues[id])).toBe(false);
      }
    }
  });
});
