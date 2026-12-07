import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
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
import { LivingOpticsWorld } from '../graphics/livingOpticsActors';
import livingActorsRaw from '../graphics/livingOpticsActors.ts?raw';
import directorRaw from './opticsActivityDirector.ts?raw';
import tourRaw from './opticsCameraTour.ts?raw';
import translationsRaw from '../i18n/translations.ts?raw';
import benchRaw from '../graphics/opticalBenchScene.ts?raw';

const EMOJI_PATTERN = /[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u;
const FORBIDDEN_HUMAN_PATTERN =
  /physicist|Nhà Vật Lý|\blabCoatMat\b|\bskinMat\b|\bheadGroup\b|\bphysicistRoot\b|\btabletScreenMat\b/i;

describe('Optics Activity Director — Wave 21A Zeiss Motorized Optical Robotics', () => {
  it('defines 4 ordered bilingual experiment phases with distinct motorized optomechanical targets', () => {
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
      expect(FORBIDDEN_HUMAN_PATTERN.test(phase.summaryEn)).toBe(false);
      expect(FORBIDDEN_HUMAN_PATTERN.test(phase.summaryVi)).toBe(false);
    }

    const align = getOpticsPhaseSpec('laser_align').targets;
    const split = getOpticsPhaseSpec('prism_split').targets;
    const caustic = getOpticsPhaseSpec('caustic_focus').targets;
    const lock = getOpticsPhaseSpec('spectral_lock').targets;

    expect(align.micrometerSpinRate).toBeGreaterThan(split.micrometerSpinRate);
    expect(align.pilotBeamOpacity).toBeGreaterThan(caustic.pilotBeamOpacity);
    expect(split.rainbowSpread).toBeGreaterThan(align.rainbowSpread);
    expect(split.turretAngleRad).toBeGreaterThan(align.turretAngleRad);
    expect(split.goniometerIndexRad).toBeGreaterThan(align.goniometerIndexRad);
    expect(caustic.causticFocus).toBeGreaterThan(split.causticFocus);
    expect(caustic.carriageScanSpeed).toBeGreaterThan(align.carriageScanSpeed);
    expect(lock.coherenceLock).toBe(1.0);
    expect(lock.carriageScanSpeed).toBeLessThan(caustic.carriageScanSpeed);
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

    let pinned = s1;
    for (let i = 0; i < 240; i++) {
      pinned = stepOpticsDirector(pinned, 0.05);
    }
    expect(pinned.activePhase).toBe('prism_split');
    expect(pinned.transitionCount).toBe(1);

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
      expect(frame.scanSweepWave).toBeGreaterThanOrEqual(-1);
      expect(frame.scanSweepWave).toBeLessThanOrEqual(1);
      expect(frame.photonFlowOffset).toBeGreaterThanOrEqual(0);
      expect(frame.photonFlowOffset).toBeLessThan(1);
    }
  });

  it('keeps EN and VI Living Experiment Bar dictionary labels clean, non-human, and emoji-free', () => {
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

  it('enforces Wave 21A zero-human-actor and zero-PointLight guarantees across living optics modules', () => {
    expect(FORBIDDEN_HUMAN_PATTERN.test(livingActorsRaw)).toBe(false);
    expect(FORBIDDEN_HUMAN_PATTERN.test(directorRaw)).toBe(false);
    expect(FORBIDDEN_HUMAN_PATTERN.test(tourRaw)).toBe(false);
    expect(FORBIDDEN_HUMAN_PATTERN.test(translationsRaw)).toBe(false);

    expect(livingActorsRaw).not.toMatch(/new\s+THREE\.PointLight/);
    expect(benchRaw).not.toMatch(/new\s+THREE\.PointLight/);
  });

  it('synchronizes motorized goniometer & linear-rail spectral photometer carriage cleanly and disposes', () => {
    const obsidianMat = new THREE.MeshStandardMaterial({ color: '#1a1e28' });
    const brassMat = new THREE.MeshStandardMaterial({ color: '#d4a84f' });
    const titaniumMat = new THREE.MeshStandardMaterial({ color: '#b7c7d8' });

    const world = new LivingOpticsWorld({ obsidianMat, brassMat, titaniumMat });
    expect(world.root.getObjectByName('MotorizedPrismGoniometer')).toBeDefined();
    expect(world.root.getObjectByName('MicrometerAlignmentArm')).toBeDefined();
    expect(world.root.getObjectByName('SpectralPhotometerRail')).toBeDefined();
    expect(world.root.getObjectByName('SpectralPhotometerCarriage')).toBeDefined();

    world.syncOpticsParams({
      incidentDeg: 32,
      prismApexDeg: 60,
      dispersionSpreadNorm: 0.4,
      tirRatio: 0,
    });
    world.setPhase('laser_align', true);
    const lowAngleIdx = world.getGoniometerMicroIndexRad();

    world.syncOpticsParams({
      incidentDeg: 68,
      prismApexDeg: 65,
      dispersionSpreadNorm: 0.9,
      tirRatio: 0,
    });
    world.setPhase('prism_split', true);
    const highAngleIdx = world.getGoniometerMicroIndexRad();
    expect(highAngleIdx).toBeGreaterThan(lowAngleIdx);

    // Advance photometer carriage scan across caustic_focus and confirm bounded motion
    world.setPhase('caustic_focus', false);
    const positions = new Set<number>();
    for (let i = 0; i < 40; i++) {
      world.update(0.05, i * 0.05);
      const pos = world.getCarriageNormalizedPos();
      expect(pos).toBeGreaterThanOrEqual(-1);
      expect(pos).toBeLessThanOrEqual(1);
      positions.add(Math.round(pos * 100));
    }
    expect(positions.size).toBeGreaterThan(8);

    world.setPhase('spectral_lock', true);
    expect(world.getCoherenceLockFactor()).toBeCloseTo(1.0, 4);

    world.dispose();
    obsidianMat.dispose();
    brassMat.dispose();
    titaniumMat.dispose();
  });
});
