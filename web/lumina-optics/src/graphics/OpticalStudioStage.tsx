import React, { useCallback, useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import type { BvhTreeNode, PbrMaterialState } from '../engine/opticsTwin';
import type { Dictionary } from '../i18n/translations';
import {
  OPTICAL_CAMERA_PRESETS,
  ZeissOpticalBenchScene,
  type LightingRigMode,
  type OpticalCameraPreset,
  type OpticalProbeReading,
  type SpecimenId,
} from './opticalBenchScene';
import { HoverCalloutManager } from './spatialToolsOverlay';
import { StudioStageRuntime, dampValue, type RenderTier } from './studioStageRuntime';
import {
  OPTICS_ACTIVITY_PHASES,
  createOpticsDirectorState,
  selectOpticsPhase,
  stepOpticsDirector,
  toggleOpticsAutoCycle,
  type OpticsActivityPhaseId,
  type OpticsDirectorState,
} from '../engines/opticsActivityDirector';
import {
  OPTICS_TOUR_STOPS,
  createOpticsTourState,
  evaluateOpticsTourPose,
  jumpToOpticsTourStop,
  stepOpticsTour,
  stopOpticsTour,
  toggleOpticsTour,
  type OpticsTourState,
} from '../engines/opticsCameraTour';
import type { OpticsAudioFoleyEngine } from '../engines/opticsAudioFoley';

const SoundWaveSvg: React.FC<{ readonly active: boolean }> = ({ active }) => (
  <svg
    width={12}
    height={12}
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="2"
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
  >
    <polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5" />
    {active ? (
      <>
        <path d="M15.5 8.5a5 5 0 0 1 0 7" />
        <path d="M19 5a10 10 0 0 1 0 14" />
      </>
    ) : (
      <>
        <line x1="16" y1="9" x2="22" y2="15" />
        <line x1="22" y1="9" x2="16" y2="15" />
      </>
    )}
  </svg>
);

const TourOrbitSvg: React.FC = () => (
  <svg
    width={12}
    height={12}
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="2"
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
  >
    <circle cx="12" cy="12" r="9" />
    <polygon points="10 8 16 12 10 16 10 8" />
  </svg>
);

export interface OpticalStudioStageProps {
  readonly material: PbrMaterialState;
  readonly bvhNodes: readonly BvhTreeNode[];
  readonly bvhMaxDepth: number;
  readonly cameraPreset: OpticalCameraPreset;
  readonly lightingMode: LightingRigMode;
  readonly selectedSpecimen: SpecimenId;
  readonly showBvh: boolean;
  readonly showRays: boolean;
  readonly bvhHeatmap: boolean;
  readonly wipeEnabled: boolean;
  readonly wipeX: number;
  readonly paused: boolean;
  readonly resetSignal: number;
  readonly onChangeCameraPreset: (preset: OpticalCameraPreset) => void;
  readonly onToggleLightingMode: () => void;
  readonly onSelectSpecimen: (specimen: SpecimenId) => void;
  readonly onChangeWipeX: (x: number) => void;
  readonly onToggleWipe: () => void;
  readonly onToggleBvh: () => void;
  readonly onToggleHeatmap: () => void;
  readonly onToggleRays: () => void;
  readonly onTogglePause: () => void;
  readonly onResetCamera: () => void;
  readonly dict: Dictionary['stage'];
}

export const OpticalStudioStage: React.FC<OpticalStudioStageProps> = ({
  material,
  bvhNodes,
  bvhMaxDepth,
  cameraPreset,
  lightingMode,
  selectedSpecimen,
  showBvh,
  showRays,
  bvhHeatmap,
  wipeEnabled,
  wipeX,
  paused,
  resetSignal,
  onChangeCameraPreset,
  onToggleLightingMode,
  onSelectSpecimen,
  onChangeWipeX,
  onToggleWipe,
  onToggleBvh,
  onToggleHeatmap,
  onToggleRays,
  onTogglePause,
  onResetCamera,
  dict,
}) => {
  const shellRef = useRef<HTMLDivElement | null>(null);
  const mountRef = useRef<HTMLDivElement | null>(null);
  const fpsPillRef = useRef<HTMLSpanElement | null>(null);
  const calloutCardRef = useRef<HTMLDivElement | null>(null);
  const calloutDotRef = useRef<HTMLSpanElement | null>(null);

  const runtimeRef = useRef<StudioStageRuntime | null>(null);
  const benchRef = useRef<ZeissOpticalBenchScene | null>(null);
  const calloutMgrRef = useRef<HoverCalloutManager>(new HoverCalloutManager());

  const [webglFailed, setWebglFailed] = useState(false);
  const [hoveredSpecimen, setHoveredSpecimen] = useState<SpecimenId | null>(null);
  const [probeReading, setProbeReading] = useState<OpticalProbeReading | null>(null);
  const [calloutMeta, setCalloutMeta] = useState<{
    title: string;
    subtitle: string;
    badge: string;
  } | null>(null);
  const [activePhase, setActivePhase] = useState<OpticsActivityPhaseId>('laser_align');
  const [autoCycle, setAutoCycle] = useState<boolean>(true);
  const [tourActive, setTourActive] = useState<boolean>(false);
  const [tourStopIndex, setTourStopIndex] = useState<number>(0);
  const [soundEnabled, setSoundEnabled] = useState<boolean>(false);

  const directorRef = useRef<OpticsDirectorState>(createOpticsDirectorState('laser_align', true));
  const tourRef = useRef<OpticsTourState>(createOpticsTourState(false));
  const audioEngineRef = useRef<OpticsAudioFoleyEngine | null>(null);
  const audioLoadingRef = useRef<boolean>(false);
  const lastOpticsRef = useRef({
    ior: material.ior,
    roughness: material.roughness,
    opticalMaterial: material.opticalMaterial,
  });
  const pausedRef = useRef<boolean>(paused);
  pausedRef.current = paused;

  const hoveredRef = useRef<SpecimenId | null>(null);
  const selectedRef = useRef<SpecimenId>(selectedSpecimen);
  selectedRef.current = selectedSpecimen;
  const calloutPinnedRef = useRef<boolean>(false);

  const onSelectSpecimenRef = useRef(onSelectSpecimen);
  onSelectSpecimenRef.current = onSelectSpecimen;

  const orbitRef = useRef({
    theta: OPTICAL_CAMERA_PRESETS.bench.theta,
    phi: OPTICAL_CAMERA_PRESETS.bench.phi,
    radius: OPTICAL_CAMERA_PRESETS.bench.radius,
    targetTheta: OPTICAL_CAMERA_PRESETS.bench.theta,
    targetPhi: OPTICAL_CAMERA_PRESETS.bench.phi,
    targetRadius: OPTICAL_CAMERA_PRESETS.bench.radius,
    lookAt: new THREE.Vector3(...OPTICAL_CAMERA_PRESETS.bench.lookAt),
    targetLookAt: new THREE.Vector3(...OPTICAL_CAMERA_PRESETS.bench.lookAt),
    dragging: false,
    downX: 0,
    downY: 0,
    lastX: 0,
    lastY: 0,
    movedPx: 0,
  });

  const cancelTourIfActive = useCallback(() => {
    if (!tourRef.current.active) return;
    tourRef.current = stopOpticsTour(tourRef.current);
    setTourActive(false);
  }, []);

  const applyTourPose = useCallback((nextTour: OpticsTourState, snapWhenPaused: boolean) => {
    const pose = evaluateOpticsTourPose(nextTour);
    const stop = pose.stop;
    const targetTheta = stop.theta + (pose.stopProgress - 0.5) * stop.orbitDriftRad;
    orbitRef.current.targetTheta = targetTheta;
    orbitRef.current.targetPhi = stop.phi;
    orbitRef.current.targetRadius = stop.radius;
    orbitRef.current.targetLookAt.set(stop.lookAt[0], stop.lookAt[1], stop.lookAt[2]);
    if (snapWhenPaused) {
      orbitRef.current.theta = targetTheta;
      orbitRef.current.phi = stop.phi;
      orbitRef.current.radius = stop.radius;
      orbitRef.current.lookAt.copy(orbitRef.current.targetLookAt);
    }

    const nextDir = selectOpticsPhase(directorRef.current, stop.linkedPhase, false);
    directorRef.current = nextDir;
    setActivePhase(nextDir.activePhase);
    setAutoCycle(nextDir.autoCycle);
    benchRef.current?.setActivityPhase(nextDir.activePhase, snapWhenPaused);
    audioEngineRef.current?.playTourStopCue(pose.stopIndex, lastOpticsRef.current.ior);
  }, []);

  // Sync camera preset / reset smoothly (cancels guided tour if user switches camera manually)
  useEffect(() => {
    if (tourRef.current.active) {
      tourRef.current = stopOpticsTour(tourRef.current);
      setTourActive(false);
    }
    const spec = OPTICAL_CAMERA_PRESETS[cameraPreset];
    orbitRef.current.targetTheta = spec.theta;
    orbitRef.current.targetPhi = spec.phi;
    orbitRef.current.targetRadius = spec.radius;
    orbitRef.current.targetLookAt.set(spec.lookAt[0], spec.lookAt[1], spec.lookAt[2]);
    // Snap immediately when paused so screenshots & user toggles reflect immediately
    if (paused && runtimeRef.current) {
      orbitRef.current.theta = spec.theta;
      orbitRef.current.phi = spec.phi;
      orbitRef.current.radius = spec.radius;
      orbitRef.current.lookAt.copy(orbitRef.current.targetLookAt);
      runtimeRef.current.renderSingleFrame(0.016);
    }
  }, [cameraPreset, resetSignal, paused]);

  const handleZoomStep = useCallback((delta: number) => {
    cancelTourIfActive();
    orbitRef.current.targetRadius = Math.max(
      2.6,
      Math.min(10.5, orbitRef.current.targetRadius + delta),
    );
    if (runtimeRef.current) {
      runtimeRef.current.renderSingleFrame(0.016);
    }
  }, [cancelTourIfActive]);

  const handleSelectActivityPhase = useCallback((phaseId: OpticsActivityPhaseId) => {
    const next = selectOpticsPhase(directorRef.current, phaseId, false);
    directorRef.current = next;
    setActivePhase(next.activePhase);
    setAutoCycle(next.autoCycle);
    benchRef.current?.setActivityPhase(phaseId, pausedRef.current);
    audioEngineRef.current?.playCalibrationPing(phaseId, lastOpticsRef.current.ior);
    runtimeRef.current?.renderSingleFrame(0.016);
  }, []);

  const handleToggleAutoCycle = useCallback(() => {
    const next = toggleOpticsAutoCycle(directorRef.current);
    directorRef.current = next;
    setAutoCycle(next.autoCycle);
  }, []);

  const handleToggleTour = useCallback(() => {
    const next = toggleOpticsTour(tourRef.current);
    tourRef.current = next;
    setTourActive(next.active);
    setTourStopIndex(next.stopIndex);
    if (next.active) {
      applyTourPose(next, pausedRef.current);
      runtimeRef.current?.renderSingleFrame(0.016);
    }
  }, [applyTourPose]);

  const handleJumpTourStop = useCallback(
    (stopIndex: number) => {
      const next = jumpToOpticsTourStop(tourRef.current, stopIndex);
      tourRef.current = next;
      setTourActive(true);
      setTourStopIndex(next.stopIndex);
      applyTourPose(next, pausedRef.current);
      runtimeRef.current?.renderSingleFrame(0.016);
    },
    [applyTourPose],
  );

  const handleToggleSound = useCallback(() => {
    if (audioEngineRef.current) {
      const next = audioEngineRef.current.toggle();
      setSoundEnabled(next);
      return;
    }
    if (audioLoadingRef.current) return;
    audioLoadingRef.current = true;
    void import('../engines/opticsAudioFoley')
      .then(({ OpticsAudioFoleyEngine }) => {
        const engine = new OpticsAudioFoleyEngine();
        engine.attachLifecycleGuards();
        engine.setSilenced('paused', pausedRef.current);
        engine.updateOpticsTelemetry({
          ior: lastOpticsRef.current.ior,
          roughness: lastOpticsRef.current.roughness,
        });
        audioEngineRef.current = engine;
        const ok = engine.setEnabled(true);
        setSoundEnabled(ok);
      })
      .catch(() => {
        setSoundEnabled(false);
      })
      .finally(() => {
        audioLoadingRef.current = false;
      });
  }, []);

  // Mount persistent WebGL2 StudioStageRuntime ONCE
  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const scenePlaceholder = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(40, 1000 / 620, 0.1, 80);

    let runtime: StudioStageRuntime;
    let bench: ZeissOpticalBenchScene;
    try {
      runtime = new StudioStageRuntime({
        container,
        scene: scenePlaceholder,
        camera,
        hasRaycast: true,
        swiftshaderMinFrameIntervalMs: 145,
        swiftshaderMaxDpr: 0.85,
        onResize: (w, h, dpr) => {
          benchRef.current?.setResolution(w, h, dpr);
        },
        onHudTelemetry: (fpsClamped: number, cpuMs: number, tier: RenderTier) => {
          // Rule 3 + Rule 9: Clamped <= 60 FPS + real CPU ms via direct DOM ref mutation (0 setState in rAF!)
          const el = fpsPillRef.current;
          if (!el) return;
          const tag = tier === 'balanced-swiftshader' ? 'SW' : 'GPU';
          el.textContent = `${fpsClamped} FPS · ${cpuMs.toFixed(1)}ms | ${tag}`;
        },
      });
      bench = new ZeissOpticalBenchScene(runtime.renderer, runtime.renderTier, runtime.registry);
      // Swap scene cleanly into runtime
      (runtime as unknown as { scene: THREE.Scene }).scene = bench.scene;
      benchRef.current = bench;
      runtimeRef.current = runtime;
      const rect = container.getBoundingClientRect();
      bench.setResolution(
        Math.max(1, rect.width || 1000),
        Math.max(1, rect.height || 620),
        runtime.renderer.getPixelRatio(),
      );
    } catch {
      setWebglFailed(true);
      return;
    }

    const domEl = runtime.renderer.domElement;

    const performRaycast = (clientX: number, clientY: number) => {
      const rect = domEl.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return null;
      runtime.scratch.vec2A.set(
        ((clientX - rect.left) / rect.width) * 2 - 1,
        -((clientY - rect.top) / rect.height) * 2 + 1,
      );
      runtime.scratch.raycaster.setFromCamera(runtime.scratch.vec2A, camera);
      const hits = runtime.scratch.raycaster.intersectObjects(bench.pickTargets, false);
      return hits.length > 0 ? hits[0] : null;
    };

    const onPointerDown = (e: PointerEvent) => {
      if (e.button !== 0) return;
      if (tourRef.current.active) {
        tourRef.current = stopOpticsTour(tourRef.current);
        setTourActive(false);
      }
      orbitRef.current.dragging = true;
      orbitRef.current.downX = e.clientX;
      orbitRef.current.downY = e.clientY;
      orbitRef.current.lastX = e.clientX;
      orbitRef.current.lastY = e.clientY;
      orbitRef.current.movedPx = 0;
      domEl.style.cursor = 'grabbing';
    };

    let lastHoverTs = 0;
    const onPointerMove = (e: PointerEvent) => {
      if (orbitRef.current.dragging) {
        const dx = e.clientX - orbitRef.current.lastX;
        const dy = e.clientY - orbitRef.current.lastY;
        orbitRef.current.lastX = e.clientX;
        orbitRef.current.lastY = e.clientY;
        orbitRef.current.movedPx += Math.hypot(dx, dy);
        orbitRef.current.targetTheta -= dx * 0.0065;
        orbitRef.current.targetPhi = Math.max(
          0.22,
          Math.min(1.48, orbitRef.current.targetPhi - dy * 0.006),
        );
        return;
      }

      const now = performance.now();
      if (now - lastHoverTs < 65) return;
      lastHoverTs = now;
      const hit = performRaycast(e.clientX, e.clientY);
      const id = (hit?.object.userData?.specimenId as SpecimenId | undefined) ?? null;
      if (id !== hoveredRef.current) {
        hoveredRef.current = id;
        setHoveredSpecimen(id);
        domEl.style.cursor = id ? 'pointer' : 'grab';
      }
    };

    const onPointerUp = (e: PointerEvent) => {
      if (!orbitRef.current.dragging) return;
      orbitRef.current.dragging = false;
      domEl.style.cursor = hoveredRef.current ? 'pointer' : 'grab';

      // Click-to-mutate + Pixel BRDF Eyedropper Probe when movement < 6px
      if (orbitRef.current.movedPx < 6) {
        const hit = performRaycast(e.clientX, e.clientY);
        if (hit) {
          const reading = bench.evaluateProbeAtHit(hit, camera);
          if (reading) {
            calloutPinnedRef.current = true;
            setProbeReading(reading);
            onSelectSpecimenRef.current(reading.specimenId);
          }
        }
      }
    };

    // Rule 12: NEVER call e.preventDefault() on bare mouse wheel!
    // Only intercept & zoom when Ctrl/Meta/Alt modifier key is held.
    const onWheel = (e: WheelEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) {
        e.preventDefault();
        orbitRef.current.targetRadius = Math.max(
          2.6,
          Math.min(10.5, orbitRef.current.targetRadius + e.deltaY * 0.003),
        );
      }
    };

    domEl.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);
    domEl.addEventListener('wheel', onWheel, { passive: false });

    runtime.start((dt, elapsedSec) => {
      const orb = orbitRef.current;

      if (tourRef.current.active) {
        const stepped = stepOpticsTour(tourRef.current, dt);
        tourRef.current = stepped.state;
        const pose = evaluateOpticsTourPose(stepped.state);
        const stop = pose.stop;
        orb.targetTheta = stop.theta + (pose.stopProgress - 0.5) * stop.orbitDriftRad;
        orb.targetPhi = stop.phi;
        orb.targetRadius = stop.radius;
        orb.targetLookAt.set(stop.lookAt[0], stop.lookAt[1], stop.lookAt[2]);
        if (stepped.changedStop) {
          setTourStopIndex(pose.stopIndex);
          const nextDir = selectOpticsPhase(directorRef.current, stop.linkedPhase, false);
          directorRef.current = nextDir;
          setActivePhase(nextDir.activePhase);
          setAutoCycle(nextDir.autoCycle);
          bench.setActivityPhase(nextDir.activePhase, false);
          audioEngineRef.current?.playTourStopCue(pose.stopIndex, lastOpticsRef.current.ior);
        }
      }

      const dampRate = tourRef.current.active ? 6.2 : 8.5;
      orb.theta = dampValue(orb.theta, orb.targetTheta, dampRate, dt);
      orb.phi = dampValue(orb.phi, orb.targetPhi, dampRate, dt);
      orb.radius = dampValue(orb.radius, orb.targetRadius, dampRate, dt);
      orb.lookAt.x = dampValue(orb.lookAt.x, orb.targetLookAt.x, dampRate, dt);
      orb.lookAt.y = dampValue(orb.lookAt.y, orb.targetLookAt.y, dampRate, dt);
      orb.lookAt.z = dampValue(orb.lookAt.z, orb.targetLookAt.z, dampRate, dt);

      camera.position.set(
        orb.lookAt.x + orb.radius * Math.sin(orb.phi) * Math.sin(orb.theta),
        orb.lookAt.y + orb.radius * Math.cos(orb.phi),
        orb.lookAt.z + orb.radius * Math.sin(orb.phi) * Math.cos(orb.theta),
      );
      camera.lookAt(orb.lookAt);

      const prevPhase = directorRef.current.activePhase;
      const nextDirector = stepOpticsDirector(directorRef.current, dt);
      directorRef.current = nextDirector;
      if (nextDirector.activePhase !== prevPhase) {
        bench.setActivityPhase(nextDirector.activePhase, false);
        setActivePhase(nextDirector.activePhase);
        audioEngineRef.current?.playCalibrationPing(
          nextDirector.activePhase,
          lastOpticsRef.current.ior,
        );
      }

      bench.updateFrame(dt, elapsedSec);

      // Update projected 3D callout pin transform directly via DOM ref (0 setState in rAF!)
      const cardEl = calloutCardRef.current;
      const dotEl = calloutDotRef.current;
      if (cardEl && dotEl) {
        const w = container.clientWidth || 1000;
        const h = container.clientHeight || 620;
        const shouldShow = hoveredRef.current !== null || calloutPinnedRef.current;
        const pins = shouldShow
          ? calloutMgrRef.current.projectVisiblePins(
              bench.calloutAnchors,
              hoveredRef.current,
              selectedRef.current,
              camera,
              w,
              h,
            )
          : [];
        const activePin = pins[0];
        if (activePin) {
          cardEl.style.opacity = '1';
          cardEl.style.transform = `translate3d(${Math.round(activePin.cardX)}px, ${Math.round(activePin.cardY)}px, 0)`;
          dotEl.style.opacity = '1';
          dotEl.style.transform = `translate3d(${Math.round(activePin.anchorX - 5)}px, ${Math.round(activePin.anchorY - 5)}px, 0)`;
        } else {
          cardEl.style.opacity = '0';
          dotEl.style.opacity = '0';
        }
      }
    });

    return () => {
      domEl.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
      domEl.removeEventListener('wheel', onWheel);
      audioEngineRef.current?.dispose();
      audioEngineRef.current = null;
      runtime.dispose();
      runtimeRef.current = null;
      benchRef.current = null;
    };
  }, []);

  // Sync reactive simulation/material state into 3D scene & audio foley (Rule 7)
  useEffect(() => {
    const prevOpticalMaterial = lastOpticsRef.current.opticalMaterial;
    lastOpticsRef.current = {
      ior: material.ior,
      roughness: material.roughness,
      opticalMaterial: material.opticalMaterial,
    };

    const audio = audioEngineRef.current;
    if (audio) {
      audio.updateOpticsTelemetry({
        ior: material.ior,
        roughness: material.roughness,
      });
      if (prevOpticalMaterial !== material.opticalMaterial) {
        audio.playPrismRefractionChime(material.ior, true);
      }
    }

    const bench = benchRef.current;
    const runtime = runtimeRef.current;
    if (!bench || !runtime) return;

    const shadowsDirty = bench.syncStateToScene({
      material,
      bvhNodes,
      bvhMaxDepth,
      showBvh,
      showRays,
      bvhHeatmap,
      wipeEnabled,
      wipeX,
      lightingMode,
      selectedSpecimen,
    });

    const activeId = hoveredSpecimen ?? selectedSpecimen;
    const anchor = bench.calloutAnchors.find((a) => a.id === activeId) ?? bench.calloutAnchors[0];
    if (anchor) {
      setCalloutMeta({
        title: anchor.title,
        subtitle: anchor.subtitle,
        badge: anchor.badge,
      });
    }

    if (shadowsDirty) {
      runtime.invalidateShadows();
    }
    runtime.renderSingleFrame(0.016);
  }, [
    material,
    bvhNodes,
    bvhMaxDepth,
    showBvh,
    showRays,
    bvhHeatmap,
    wipeEnabled,
    wipeX,
    lightingMode,
    selectedSpecimen,
    hoveredSpecimen,
  ]);

  // Sync paused state
  useEffect(() => {
    runtimeRef.current?.setPaused(paused);
    audioEngineRef.current?.setSilenced('paused', paused);
    const el = fpsPillRef.current;
    if (el && paused) {
      el.textContent = dict.pausedGpu;
    }
  }, [paused, dict.pausedGpu]);

  // Draggable Wipe Bar handle pointer drag
  const handleWipePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.stopPropagation();
    const shell = shellRef.current;
    if (!shell) return;
    const updateFromClientX = (clientX: number) => {
      const rect = shell.getBoundingClientRect();
      const next = Math.max(0.12, Math.min(0.88, (clientX - rect.left) / Math.max(rect.width, 1)));
      onChangeWipeX(Number(next.toFixed(3)));
    };
    updateFromClientX(e.clientX);
    const onMove = (ev: PointerEvent) => updateFromClientX(ev.clientX);
    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  if (webglFailed) {
    return (
      <div className="stage-fallback">
        <div className="stage-fallback-banner">{dict.fallbackBanner}</div>
      </div>
    );
  }

  return (
    <div ref={shellRef} className="three-stage-shell" data-testid="optical-stage-shell">
      <div ref={mountRef} className="three-stage-canvas" aria-label={dict.viewportTitle} />

      {/* Top-Left Camera, Lighting Rig, Guided Tour & Procedural Audio Bar */}
      <div className="stage-hud-top-left">
        <div className="hud-btn-group" role="group" aria-label={dict.cameraLabel}>
          {(
            [
              { id: 'bench', label: dict.cameraPresets.bench },
              { id: 'prism', label: dict.cameraPresets.prism },
              { id: 'bvh', label: dict.cameraPresets.bvh },
              { id: 'top', label: dict.cameraPresets.top },
            ] as const
          ).map((cam) => (
            <button
              key={cam.id}
              type="button"
              data-testid={`cam-${cam.id}`}
              className={`hud-btn ${!tourActive && cameraPreset === cam.id ? 'hud-btn-active' : ''}`}
              onClick={() => {
                cancelTourIfActive();
                onChangeCameraPreset(cam.id);
              }}
            >
              {cam.label}
            </button>
          ))}
        </div>

        <button
          type="button"
          data-testid="toggle-lighting"
          className={`hud-btn hud-btn-lighting ${lightingMode === 'obsidian' ? 'hud-btn-cyan' : 'hud-btn-amber'}`}
          onClick={onToggleLightingMode}
        >
          {lightingMode === 'atelier' ? dict.lightingAtelier : dict.lightingObsidian}
        </button>

        <div className="hud-btn-group hud-btn-group-media">
          <button
            type="button"
            data-testid="toggle-tour"
            className={`hud-btn hud-btn-pill ${tourActive ? 'hud-btn-tour-active' : ''}`}
            aria-pressed={tourActive}
            aria-label={dict.tourAria}
            onClick={handleToggleTour}
          >
            <TourOrbitSvg />
            <span>
              {tourActive ? `${dict.tourStop} ${tourStopIndex + 1}/4` : dict.tourStart}
            </span>
          </button>

          <button
            type="button"
            data-testid="toggle-sound"
            className={`hud-btn hud-btn-pill ${soundEnabled ? 'hud-btn-sound-on' : ''}`}
            aria-pressed={soundEnabled}
            aria-label={dict.soundAria}
            onClick={handleToggleSound}
          >
            <SoundWaveSvg active={soundEnabled} />
            <span>{soundEnabled ? dict.soundOn : dict.soundOff}</span>
          </button>
        </div>
      </div>

      {/* Top-Right Telemetry, Zoom (+ / -) & Overlay Quick Toggles */}
      <div className="stage-hud-top-right">
        <div className="hud-btn-group" role="group" aria-label={dict.zoomLabel}>
          <button
            type="button"
            className="hud-btn hud-btn-icon"
            onClick={() => handleZoomStep(-0.85)}
            aria-label={dict.zoomIn}
            title="Ctrl+Scroll"
          >
            +
          </button>
          <button
            type="button"
            className="hud-btn hud-btn-icon"
            onClick={() => handleZoomStep(0.85)}
            aria-label={dict.zoomOut}
            title="Ctrl+Scroll"
          >
            -
          </button>
          <button
            type="button"
            className="hud-btn"
            onClick={() => {
              cancelTourIfActive();
              onResetCamera();
            }}
            title="R"
          >
            {dict.btnResetCam}
          </button>
          <button
            type="button"
            className={`hud-btn ${paused ? 'hud-btn-active' : ''}`}
            onClick={onTogglePause}
            aria-pressed={paused}
            title="Space"
          >
            {paused ? dict.btnPlay : dict.btnPause}
          </button>
        </div>

        <span
          ref={fpsPillRef}
          className="stage-fps-pill"
          data-testid="stage-fps-pill"
          aria-live="off"
        >
          60 FPS · 1.8ms | GPU
        </span>
      </div>

      {/* Draggable Single-Pass Zero-FBO Wipe Handle */}
      {wipeEnabled && (
        <>
          <div
            className="wipe-divider-handle"
            style={{ left: `${(wipeX * 100).toFixed(2)}%` }}
            onPointerDown={handleWipePointerDown}
            role="slider"
            aria-label={dict.wipeLabel}
            aria-valuemin={12}
            aria-valuemax={88}
            aria-valuenow={Math.round(wipeX * 100)}
            tabIndex={0}
            onKeyDown={(e) => {
              if (e.key === 'ArrowLeft') onChangeWipeX(Math.max(0.12, wipeX - 0.05));
              if (e.key === 'ArrowRight') onChangeWipeX(Math.min(0.88, wipeX + 0.05));
            }}
          >
            <span className="wipe-knob" aria-hidden="true">
              {'<>'}
            </span>
          </div>
          <div className="wipe-side-badges" aria-hidden="true">
            <span className="wipe-badge wipe-badge-left">{dict.wipeLeft}</span>
            <span className="wipe-badge wipe-badge-right">{dict.wipeRight}</span>
          </div>
        </>
      )}

      {/* Dynamic 3D Hover/Selected Specimen Callout Pin (positioned via ref, 0 rAF setState!) */}
      <span ref={calloutDotRef} className="callout-anchor-dot" aria-hidden="true" />
      <div ref={calloutCardRef} className="callout-pin-card" data-testid="specimen-callout">
        {calloutMeta && (
          <>
            <div className="callout-pin-head">
              <strong>{calloutMeta.title}</strong>
              <span className="callout-badge">{calloutMeta.badge}</span>
            </div>
            <span className="callout-pin-sub">{calloutMeta.subtitle}</span>
          </>
        )}
      </div>

      {/* Bottom HUD Dock: Guided Tour Strip (when active) + Living Experiment Bar + Overlay Toggles */}
      <div className="stage-hud-bottom">
        {tourActive && (
          <div
            className="tour-caption-bar"
            role="status"
            aria-live="polite"
            data-testid="tour-caption-bar"
          >
            <span className="tour-caption-badge">
              {`${dict.tourBadge} ${tourStopIndex + 1}/${OPTICS_TOUR_STOPS.length}`}
            </span>
            <span className="tour-caption-title">
              {dict.tourStops[OPTICS_TOUR_STOPS[tourStopIndex]?.id ?? 'prism_caustic']}
            </span>
            <div className="tour-stop-dots" role="group" aria-label={dict.tourAria}>
              {OPTICS_TOUR_STOPS.map((stop, idx) => (
                <button
                  key={stop.id}
                  type="button"
                  data-testid={`tour-stop-${idx}`}
                  className={`tour-stop-dot ${tourStopIndex === idx ? 'tour-stop-dot-active' : ''}`}
                  aria-pressed={tourStopIndex === idx}
                  title={dict.tourStops[stop.id]}
                  onClick={() => handleJumpTourStop(idx)}
                >
                  {stop.order}
                </button>
              ))}
            </div>
          </div>
        )}

        <div
          className="living-experiment-bar"
          role="group"
          aria-label={dict.livingLab.barLabel}
          data-testid="living-experiment-bar"
        >
          <span className="living-bar-badge">
            <span
              className={`living-dot living-dot-${activePhase}`}
              aria-hidden="true"
            />
            <span className="living-bar-label">{dict.livingLab.badge}</span>
          </span>

          <div className="living-phase-buttons">
            {OPTICS_ACTIVITY_PHASES.map((phase) => {
              const isActive = activePhase === phase.id;
              return (
                <button
                  key={phase.id}
                  type="button"
                  data-testid={`living-phase-${phase.id}`}
                  className={`living-phase-btn ${isActive ? `living-phase-active living-accent-${phase.accent}` : ''}`}
                  aria-pressed={isActive}
                  onClick={() => handleSelectActivityPhase(phase.id)}
                >
                  <span className="living-step-idx">{phase.order}</span>
                  <span>{dict.livingLab.phases[phase.id]}</span>
                </button>
              );
            })}
          </div>

          <button
            type="button"
            data-testid="living-auto-toggle"
            className={`living-auto-btn ${autoCycle ? 'living-auto-active' : ''}`}
            aria-pressed={autoCycle}
            onClick={handleToggleAutoCycle}
          >
            {autoCycle ? dict.livingLab.autoOn : dict.livingLab.autoOff}
          </button>

          <span className="living-phase-cue" data-testid="living-phase-cue">
            {dict.livingLab.cues[activePhase]}
          </span>
        </div>

        <div className="stage-hud-bottom-row">
          <div className="hud-overlay-toggles">
            <button
              type="button"
              data-testid="toggle-wipe"
              className={`hud-chip-btn ${wipeEnabled ? 'hud-chip-amber' : ''}`}
              onClick={onToggleWipe}
              aria-pressed={wipeEnabled}
            >
              {dict.toggleWipe}
            </button>
            <button
              type="button"
              data-testid="toggle-bvh"
              className={`hud-chip-btn ${showBvh ? 'hud-chip-cyan' : ''}`}
              onClick={onToggleBvh}
              aria-pressed={showBvh}
            >
              {dict.showBvh}
            </button>
            <button
              type="button"
              data-testid="toggle-heatmap"
              className={`hud-chip-btn ${bvhHeatmap ? 'hud-chip-violet' : ''}`}
              onClick={onToggleHeatmap}
              aria-pressed={bvhHeatmap}
            >
              {dict.toggleHeatmap}
            </button>
            <button
              type="button"
              data-testid="toggle-rays"
              className={`hud-chip-btn ${showRays ? 'hud-chip-amber' : ''}`}
              onClick={onToggleRays}
              aria-pressed={showRays}
            >
              {dict.showRays}
            </button>
          </div>

          <div className="hud-status-right">
            {probeReading ? (
              <span className="hud-chip hud-probe-chip" data-testid="brdf-probe-pill">
                {`PROBE ${probeReading.specimenName.split(' ')[0]} | D=${probeReading.dGgx.toFixed(2)} G=${probeReading.gSmith.toFixed(2)} F=${(probeReading.fresnel * 100).toFixed(1)}%`}
              </span>
            ) : (
              <span className="hud-chip hud-mono" data-testid="stage-status-pill">
                {`${lightingMode.toUpperCase()} · ${cameraPreset.toUpperCase()} · ${wipeEnabled ? `WIPE ${Math.round(wipeX * 100)}%` : bvhHeatmap ? 'BVH HEAT' : 'FULL MIS'} · ${dict.zoomHint}`}
              </span>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

export default OpticalStudioStage;
