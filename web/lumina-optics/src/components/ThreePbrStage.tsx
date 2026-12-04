import React, { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import {
  CAUCHY_PRESETS,
  cauchyIor,
  wavelengthToHex,
  type BvhTreeNode,
  type PbrMaterialState,
} from "../engine/opticsTwin";
import type { Dictionary } from "../i18n/translations";
import {
  clampFrameDelta,
  createFpsWindow,
  recordFpsFrame,
  shouldRunRenderLoop,
} from "../utils/studioMotion";

export type CameraPreset = "studio" | "bvh" | "prism";
export type SpecimenGeometry = "sphere" | "prism" | "torusknot";

interface ThreePbrStageProps {
  material: PbrMaterialState;
  bvhNodes: BvhTreeNode[];
  cameraPreset: CameraPreset;
  geometry: SpecimenGeometry;
  showBvh: boolean;
  showRays: boolean;
  autoOrbit: boolean;
  bvhMaxDepth: number;
  paused?: boolean;
  resetSignal?: number;
  dict: Dictionary["stage"];
}

const CAMERA_TARGETS: Record<CameraPreset, { theta: number; phi: number; radius: number }> = {
  studio: { theta: 0.68, phi: 1.18, radius: 5.5 },
  bvh: { theta: 0.82, phi: 0.92, radius: 6.45 },
  prism: { theta: 0.12, phi: 1.38, radius: 5.05 },
};

const DEPTH_COLORS = [0xf59e0b, 0x22d3ee, 0xa855f7, 0x34d399];
const DEPTH_OPACITIES = [0.92, 0.72, 0.56, 0.42];
const SPECTRAL_WAVELENGTHS = [410, 455, 500, 545, 590, 640, 690];

function buildSpecimenGeometry(kind: SpecimenGeometry): THREE.BufferGeometry {
  if (kind === "prism") {
    const shape = new THREE.Shape();
    const r = 1.18;
    shape.moveTo(0, r);
    shape.lineTo(-r * Math.sin(Math.PI / 3), -r * 0.55);
    shape.lineTo(r * Math.sin(Math.PI / 3), -r * 0.55);
    shape.closePath();
    const geom = new THREE.ExtrudeGeometry(shape, {
      depth: 1.25,
      bevelEnabled: true,
      bevelThickness: 0.05,
      bevelSize: 0.04,
      bevelSegments: 3,
    });
    geom.center();
    return geom;
  }
  if (kind === "torusknot") {
    return new THREE.TorusKnotGeometry(0.66, 0.24, 180, 32);
  }
  return new THREE.SphereGeometry(0.96, 84, 84);
}

function disposeGroup(group: THREE.Group): void {
  while (group.children.length > 0) {
    const child = group.children[0];
    group.remove(child);
    if (child instanceof THREE.Mesh || child instanceof THREE.Line || child instanceof THREE.LineSegments) {
      child.geometry.dispose();
      if (Array.isArray(child.material)) {
        child.material.forEach((m) => m.dispose());
      } else {
        child.material.dispose();
      }
    }
  }
}

const SvgOpticalFallback: React.FC<{
  material: PbrMaterialState;
  showBvh: boolean;
  showRays: boolean;
  dict: Dictionary["stage"];
}> = ({ material, showBvh, showRays, dict }) => {
  const cauchy = CAUCHY_PRESETS[material.opticalMaterial];
  const incRad = (material.incidentDeg * Math.PI) / 180;
  const hitX = 240;
  const hitY = 185;
  const srcX = hitX - Math.cos(incRad) * 165;
  const srcY = hitY - Math.sin(incRad) * 120;

  return (
    <div className="stage-fallback">
      <div className="stage-fallback-banner">{dict.fallbackBanner}</div>
      <svg viewBox="0 0 640 370" className="stage-fallback-svg" role="img" aria-label={dict.viewportTitle}>
        <defs>
          <radialGradient id="luminaOrb" cx="38%" cy="32%" r="65%">
            <stop offset="0%" stopColor="#FFFFFF" stopOpacity={Math.max(0.35, 1 - material.roughness * 0.7)} />
            <stop offset="35%" stopColor={material.albedoHex} stopOpacity={Math.max(0.35, 1 - material.transmission * 0.65)} />
            <stop offset="100%" stopColor="#090A0F" stopOpacity="0.96" />
          </radialGradient>
        </defs>
        <rect width="640" height="370" fill="#090A0F" />
        {[80, 160, 240, 320, 400, 480, 560].map((x) => (
          <line key={x} x1={x} y1={0} x2={x} y2={370} stroke="#1B2033" strokeWidth="1" />
        ))}
        {[60, 120, 180, 240, 300].map((y) => (
          <line key={y} x1={0} y1={y} x2={640} y2={y} stroke="#1B2033" strokeWidth="1" />
        ))}

        {showBvh && (
          <g fill="none">
            <rect x="190" y="55" width="260" height="260" stroke="#F59E0B" strokeWidth="1.6" strokeDasharray="6 4" />
            <rect x="204" y="68" width="114" height="234" stroke="#22D3EE" strokeWidth="1.2" />
            <rect x="322" y="68" width="114" height="234" stroke="#22D3EE" strokeWidth="1.2" />
            <rect x="212" y="80" width="98" height="104" stroke="#A855F7" strokeWidth="1" opacity="0.85" />
            <rect x="330" y="186" width="98" height="104" stroke="#A855F7" strokeWidth="1" opacity="0.85" />
          </g>
        )}

        <circle cx="320" cy="185" r="82" fill="url(#luminaOrb)" stroke="#F59E0B" strokeWidth="1.4" opacity="0.95" />

        {showRays && (
          <g>
            <line x1={srcX} y1={srcY} x2={hitX} y2={hitY} stroke="#F8FAFC" strokeWidth="2.4" />
            <line
              x1={hitX}
              y1={hitY}
              x2={hitX - Math.cos(incRad) * 145}
              y2={hitY + Math.sin(incRad) * 115}
              stroke="#F59E0B"
              strokeWidth="1.8"
              strokeDasharray="5 3"
            />
            {SPECTRAL_WAVELENGTHS.map((wl, idx) => {
              const n = cauchyIor(wl, cauchy.a, cauchy.b, cauchy.c);
              const spread = (idx - 3) * 8.5 + (n - 1.5) * 12;
              return (
                <line
                  key={wl}
                  x1={398}
                  y1={185}
                  x2={590}
                  y2={185 + spread}
                  stroke={wavelengthToHex(wl)}
                  strokeWidth="2.1"
                  opacity="0.9"
                />
              );
            })}
          </g>
        )}

        <text x="20" y="346" fill="#94A3B8" fontFamily="JetBrains Mono, monospace" fontSize="11">
          {`ROUGH ${material.roughness.toFixed(2)} | METAL ${material.metalness.toFixed(2)} | IOR ${material.ior.toFixed(2)} | COAT ${material.clearcoat.toFixed(2)}`}
        </text>
      </svg>
    </div>
  );
};

export const ThreePbrStage: React.FC<ThreePbrStageProps> = ({
  material,
  bvhNodes,
  cameraPreset,
  geometry,
  showBvh,
  showRays,
  autoOrbit,
  bvhMaxDepth,
  paused = false,
  resetSignal = 0,
  dict,
}) => {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const fpsPillRef = useRef<HTMLSpanElement | null>(null);
  const [webglFailed, setWebglFailed] = useState(false);

  // Mutable refs for live updates without rebuilding WebGL context
  const meshRef = useRef<THREE.Mesh | null>(null);
  const matRef = useRef<THREE.MeshPhysicalMaterial | null>(null);
  const bvhGroupRef = useRef<THREE.Group | null>(null);
  const rayGroupRef = useRef<THREE.Group | null>(null);
  const pausedRef = useRef(paused);
  pausedRef.current = paused;
  const labelsRef = useRef({ paused: dict.pausedGpu, reduced: dict.reducedGpu });
  labelsRef.current = { paused: dict.pausedGpu, reduced: dict.reducedGpu };
  const syncLoopRef = useRef<(() => void) | null>(null);
  const renderOnceRef = useRef<(() => void) | null>(null);

  const orbitStateRef = useRef({
    theta: CAMERA_TARGETS.studio.theta,
    phi: CAMERA_TARGETS.studio.phi,
    radius: CAMERA_TARGETS.studio.radius,
    targetTheta: CAMERA_TARGETS.studio.theta,
    targetPhi: CAMERA_TARGETS.studio.phi,
    targetRadius: CAMERA_TARGETS.studio.radius,
    dragging: false,
    lastX: 0,
    lastY: 0,
    autoOrbit: true,
  });

  useEffect(() => {
    orbitStateRef.current.autoOrbit = autoOrbit;
  }, [autoOrbit]);

  useEffect(() => {
    const preset = CAMERA_TARGETS[cameraPreset];
    orbitStateRef.current.targetTheta = preset.theta;
    orbitStateRef.current.targetPhi = preset.phi;
    orbitStateRef.current.targetRadius = preset.radius;
    renderOnceRef.current?.();
  }, [cameraPreset, resetSignal]);

  useEffect(() => {
    syncLoopRef.current?.();
  }, [paused, dict.pausedGpu, dict.reducedGpu]);

  // Mount Three.js scene once
  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: true,
        alpha: false,
        powerPreference: "high-performance",
      });
    } catch {
      setWebglFailed(true);
      return;
    }

    const width = Math.max(container.clientWidth, 320);
    const height = Math.max(container.clientHeight, 340);

    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(width, height);
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.18;
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.domElement.style.width = "100%";
    renderer.domElement.style.height = "100%";
    renderer.domElement.style.display = "block";
    renderer.domElement.style.cursor = "grab";

    // Mount WebGL canvas cleanly via replaceChildren()
    container.replaceChildren(renderer.domElement);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x090a0f);
    scene.fog = new THREE.FogExp2(0x090a0f, 0.042);

    const camera = new THREE.PerspectiveCamera(40, width / height, 0.1, 100);

    // PMREM Darkroom Softbox Environment for physical reflections & refraction
    const pmrem = new THREE.PMREMGenerator(renderer);
    const envScene = new RoomEnvironment();
    const envTarget = pmrem.fromScene(envScene, 0.04);
    scene.environment = envTarget.texture;
    envScene.dispose();

    // Calibrated Cinematography 3-Point Darkroom Lighting
    const keyLight = new THREE.DirectionalLight(0xfff1d6, 2.8);
    keyLight.position.set(-4.5, 5.2, 4.0);
    scene.add(keyLight);

    const rimCyan = new THREE.DirectionalLight(0x22d3ee, 1.55);
    rimCyan.position.set(5.0, 2.2, -3.5);
    scene.add(rimCyan);

    const fillViolet = new THREE.PointLight(0xa855f7, 2.4, 14);
    fillViolet.position.set(-3.2, -1.8, -3.4);
    scene.add(fillViolet);

    const ambient = new THREE.AmbientLight(0x1b2138, 0.45);
    scene.add(ambient);

    // Optical bench calibration grid + precision pedestal ring
    const grid = new THREE.GridHelper(12, 24, 0x262e48, 0x15192a);
    grid.position.y = -1.62;
    scene.add(grid);

    const ringGeom = new THREE.RingGeometry(1.22, 1.28, 72);
    ringGeom.rotateX(-Math.PI / 2);
    const ringMat = new THREE.MeshBasicMaterial({
      color: 0xf59e0b,
      transparent: true,
      opacity: 0.42,
      side: THREE.DoubleSide,
    });
    const calibrationRing = new THREE.Mesh(ringGeom, ringMat);
    calibrationRing.position.y = -1.6;
    scene.add(calibrationRing);

    const outerRingGeom = new THREE.RingGeometry(1.75, 1.78, 72);
    outerRingGeom.rotateX(-Math.PI / 2);
    const outerRingMat = new THREE.MeshBasicMaterial({
      color: 0x22d3ee,
      transparent: true,
      opacity: 0.25,
      side: THREE.DoubleSide,
    });
    const outerRing = new THREE.Mesh(outerRingGeom, outerRingMat);
    outerRing.position.y = -1.6;
    scene.add(outerRing);

    // Centerpiece MeshPhysicalMaterial specimen
    const pbrMat = new THREE.MeshPhysicalMaterial({
      color: new THREE.Color(material.albedoHex),
      roughness: material.roughness,
      metalness: material.metalness,
      ior: material.ior,
      clearcoat: material.clearcoat,
      clearcoatRoughness: 0.08,
      transmission: material.transmission,
      thickness: 1.45,
      attenuationColor: new THREE.Color("#A8E6FF"),
      attenuationDistance: 2.2,
      reflectivity: 0.9,
      envMapIntensity: 1.35,
    });
    matRef.current = pbrMat;

    const specimenMesh = new THREE.Mesh(buildSpecimenGeometry(geometry), pbrMat);
    scene.add(specimenMesh);
    meshRef.current = specimenMesh;

    const bvhGroup = new THREE.Group();
    scene.add(bvhGroup);
    bvhGroupRef.current = bvhGroup;

    const rayGroup = new THREE.Group();
    scene.add(rayGroup);
    rayGroupRef.current = rayGroup;

    // Pointer orbit interaction
    const domEl = renderer.domElement;
    const onPointerDown = (e: PointerEvent) => {
      orbitStateRef.current.dragging = true;
      orbitStateRef.current.lastX = e.clientX;
      orbitStateRef.current.lastY = e.clientY;
      domEl.style.cursor = "grabbing";
    };
    const onPointerMove = (e: PointerEvent) => {
      if (!orbitStateRef.current.dragging) return;
      const dx = e.clientX - orbitStateRef.current.lastX;
      const dy = e.clientY - orbitStateRef.current.lastY;
      orbitStateRef.current.lastX = e.clientX;
      orbitStateRef.current.lastY = e.clientY;
      orbitStateRef.current.targetTheta -= dx * 0.007;
      orbitStateRef.current.targetPhi = Math.max(
        0.35,
        Math.min(Math.PI - 0.35, orbitStateRef.current.targetPhi - dy * 0.007),
      );
      if (rafId === null) renderFrame(0, false);
    };
    const onPointerUp = () => {
      orbitStateRef.current.dragging = false;
      domEl.style.cursor = "grab";
    };
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      orbitStateRef.current.targetRadius = Math.max(
        3.2,
        Math.min(9.5, orbitStateRef.current.targetRadius + e.deltaY * 0.003),
      );
      if (rafId === null) renderFrame(0, false);
    };

    domEl.addEventListener("pointerdown", onPointerDown);
    window.addEventListener("pointermove", onPointerMove);
    window.addEventListener("pointerup", onPointerUp);
    domEl.addEventListener("wheel", onWheel, { passive: false });

    const resizeObserver = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const w = Math.max(entry.contentRect.width, 280);
        const h = Math.max(entry.contentRect.height, 300);
        camera.aspect = w / h;
        camera.updateProjectionMatrix();
        renderer.setSize(w, h);
        if (rafId === null) renderFrame(0, false);
      }
    });
    resizeObserver.observe(container);

    // Wave 9: 60Hz/120Hz rAF lifecycle with visibilitychange + IntersectionObserver + reduced-motion
    const reducedMotionQuery =
      typeof window.matchMedia === "function"
        ? window.matchMedia("(prefers-reduced-motion: reduce)")
        : null;
    let prefersReducedMotion = reducedMotionQuery?.matches ?? false;
    let isDocHidden = typeof document !== "undefined" ? document.hidden : false;
    let isInViewport = true;
    let rafId: number | null = null;
    let lastFrameTs: number | null = null;
    const fpsWindow = createFpsWindow(performance.now());

    const setFpsPillState = (text: string, state: "live" | "paused") => {
      const el = fpsPillRef.current;
      if (!el) return;
      el.textContent = text;
      el.dataset.state = state;
    };

    const renderFrame = (dt: number, advanceAnim: boolean) => {
      const orb = orbitStateRef.current;

      if (advanceAnim && orb.autoOrbit && !orb.dragging && !prefersReducedMotion) {
        orb.targetTheta += dt * 0.24;
      }

      const damping = advanceAnim ? 1.0 - Math.exp(-7.5 * dt) : 1;
      orb.theta += (orb.targetTheta - orb.theta) * damping;
      orb.phi += (orb.targetPhi - orb.phi) * damping;
      orb.radius += (orb.targetRadius - orb.radius) * damping;

      camera.position.set(
        orb.radius * Math.sin(orb.phi) * Math.sin(orb.theta),
        orb.radius * Math.cos(orb.phi),
        orb.radius * Math.sin(orb.phi) * Math.cos(orb.theta),
      );
      camera.lookAt(0, -0.05, 0);

      if (advanceAnim && meshRef.current && !prefersReducedMotion) {
        meshRef.current.rotation.y += dt * 0.14;
      }

      renderer.render(scene, camera);
    };

    const animate = (now: number) => {
      if (
        !shouldRunRenderLoop({
          hidden: isDocHidden,
          inViewport: isInViewport,
          userPaused: pausedRef.current,
          reducedMotion: prefersReducedMotion,
        })
      ) {
        rafId = null;
        lastFrameTs = null;
        return;
      }
      rafId = window.requestAnimationFrame(animate);
      const dt = lastFrameTs === null ? 0 : Math.min(clampFrameDelta(now, lastFrameTs, 0.05), 0.05);
      lastFrameTs = now;

      renderFrame(dt, true);

      const fpsText = recordFpsFrame(fpsWindow, now, 500);
      if (fpsText) {
        setFpsPillState(fpsText, "live");
      }
    };

    const syncLoop = () => {
      const active = shouldRunRenderLoop({
        hidden: isDocHidden,
        inViewport: isInViewport,
        userPaused: pausedRef.current,
        reducedMotion: prefersReducedMotion,
      });
      if (active) {
        if (rafId === null) {
          lastFrameTs = null;
          fpsWindow.frames = 0;
          fpsWindow.windowStartMs = performance.now();
          setFpsPillState(`${fpsWindow.lastFps} FPS | ${fpsWindow.lastFrameMs.toFixed(1)} ms`, "live");
          rafId = window.requestAnimationFrame(animate);
        }
      } else {
        if (rafId !== null) {
          window.cancelAnimationFrame(rafId);
          rafId = null;
        }
        lastFrameTs = null;
        setFpsPillState(prefersReducedMotion ? labelsRef.current.reduced : labelsRef.current.paused, "paused");
        if (!isDocHidden && isInViewport) {
          renderFrame(0, false);
        }
      }
    };

    syncLoopRef.current = syncLoop;
    renderOnceRef.current = () => {
      if (rafId === null && !isDocHidden && isInViewport) {
        renderFrame(0, false);
      }
    };

    const onVisibilityChange = () => {
      isDocHidden = document.hidden;
      syncLoop();
    };
    document.addEventListener("visibilitychange", onVisibilityChange);

    let intersectionObserver: IntersectionObserver | null = null;
    if (typeof IntersectionObserver !== "undefined") {
      intersectionObserver = new IntersectionObserver(
        (entries) => {
          const entry = entries[entries.length - 1];
          if (!entry) return;
          isInViewport = entry.isIntersecting;
          syncLoop();
        },
        { threshold: 0.05 },
      );
      intersectionObserver.observe(container);
    }

    const onReducedMotionChange = (ev: MediaQueryListEvent) => {
      prefersReducedMotion = ev.matches;
      syncLoop();
    };
    reducedMotionQuery?.addEventListener("change", onReducedMotionChange);

    renderFrame(0, false);
    syncLoop();

    return () => {
      syncLoopRef.current = null;
      renderOnceRef.current = null;
      if (rafId !== null) window.cancelAnimationFrame(rafId);
      document.removeEventListener("visibilitychange", onVisibilityChange);
      intersectionObserver?.disconnect();
      reducedMotionQuery?.removeEventListener("change", onReducedMotionChange);
      resizeObserver.disconnect();
      domEl.removeEventListener("pointerdown", onPointerDown);
      window.removeEventListener("pointermove", onPointerMove);
      window.removeEventListener("pointerup", onPointerUp);
      domEl.removeEventListener("wheel", onWheel);

      disposeGroup(bvhGroup);
      disposeGroup(rayGroup);
      grid.geometry.dispose();
      if (Array.isArray(grid.material)) {
        grid.material.forEach((m) => m.dispose());
      } else {
        grid.material.dispose();
      }
      specimenMesh.geometry.dispose();
      pbrMat.dispose();
      ringGeom.dispose();
      ringMat.dispose();
      outerRingGeom.dispose();
      outerRingMat.dispose();
      envTarget.dispose();
      pmrem.dispose();
      renderer.dispose();
      container.replaceChildren();
    };
  }, []);

  // Update physical material uniforms reactively
  useEffect(() => {
    const mat = matRef.current;
    if (!mat) return;
    mat.color.set(material.albedoHex);
    mat.roughness = material.roughness;
    mat.metalness = material.metalness;
    mat.ior = material.ior;
    mat.clearcoat = material.clearcoat;
    mat.transmission = material.transmission;
    mat.needsUpdate = true;
    renderOnceRef.current?.();
  }, [
    material.albedoHex,
    material.roughness,
    material.metalness,
    material.ior,
    material.clearcoat,
    material.transmission,
  ]);

  // Swap specimen geometry reactively
  useEffect(() => {
    const mesh = meshRef.current;
    if (!mesh) return;
    const prev = mesh.geometry;
    mesh.geometry = buildSpecimenGeometry(geometry);
    prev.dispose();
    renderOnceRef.current?.();
  }, [geometry]);

  // Rebuild glowing SAH-BVH nested AABB wireframe hierarchy
  useEffect(() => {
    const group = bvhGroupRef.current;
    if (!group) return;
    disposeGroup(group);
    group.visible = showBvh;
    if (!showBvh) return;

    for (const node of bvhNodes) {
      if (node.depth > bvhMaxDepth) continue;
      const dx = Math.max(0.05, node.maxBound[0] - node.minBound[0]);
      const dy = Math.max(0.05, node.maxBound[1] - node.minBound[1]);
      const dz = Math.max(0.05, node.maxBound[2] - node.minBound[2]);
      const cx = (node.minBound[0] + node.maxBound[0]) * 0.5;
      const cy = (node.minBound[1] + node.maxBound[1]) * 0.5;
      const cz = (node.minBound[2] + node.maxBound[2]) * 0.5;

      const boxGeom = new THREE.BoxGeometry(dx, dy, dz);
      const edges = new THREE.EdgesGeometry(boxGeom);
      boxGeom.dispose();

      const lineMat = new THREE.LineBasicMaterial({
        color: DEPTH_COLORS[node.depth % DEPTH_COLORS.length],
        transparent: true,
        opacity: DEPTH_OPACITIES[node.depth % DEPTH_OPACITIES.length],
      });
      const wire = new THREE.LineSegments(edges, lineMat);
      wire.position.set(cx, cy, cz);
      group.add(wire);
    }
  }, [bvhNodes, showBvh, bvhMaxDepth]);

  // Rebuild 3D Incident, Reflected & Cauchy Dispersed Spectral Light Rays
  useEffect(() => {
    const group = rayGroupRef.current;
    if (!group) return;
    disposeGroup(group);
    group.visible = showRays;
    if (!showRays) return;

    const cauchy = CAUCHY_PRESETS[material.opticalMaterial];
    const theta1 = (material.incidentDeg * Math.PI) / 180;
    const hitPoint = new THREE.Vector3(-0.96, 0.0, 0.0);
    const rayLen = 2.65;

    const addBeam = (start: THREE.Vector3, end: THREE.Vector3, colorHex: string, radius: number, opacity: number) => {
      const curve = new THREE.LineCurve3(start, end);
      const tubeGeom = new THREE.TubeGeometry(curve, 1, radius, 8, false);
      const tubeMat = new THREE.MeshBasicMaterial({
        color: new THREE.Color(colorHex),
        transparent: true,
        opacity,
      });
      group.add(new THREE.Mesh(tubeGeom, tubeMat));
    };

    // Collimated White Incident Beam
    const srcPoint = new THREE.Vector3(
      hitPoint.x - Math.cos(theta1) * rayLen,
      hitPoint.y + Math.sin(theta1) * rayLen * 0.72,
      0.0,
    );
    addBeam(srcPoint, hitPoint, "#F8FAFC", 0.022, 0.96);

    // Specular Gold Reflected Ray
    const reflEnd = new THREE.Vector3(
      hitPoint.x - Math.cos(theta1) * (rayLen * 0.92),
      hitPoint.y - Math.sin(theta1) * (rayLen * 0.72),
      0.0,
    );
    addBeam(hitPoint, reflEnd, "#F59E0B", 0.017, 0.88);

    // Surface Normal reference tick
    const normStart = new THREE.Vector3(hitPoint.x - 0.65, hitPoint.y, 0);
    const normEnd = new THREE.Vector3(hitPoint.x + 0.65, hitPoint.y, 0);
    const normGeom = new THREE.BufferGeometry().setFromPoints([normStart, normEnd]);
    const normMat = new THREE.LineBasicMaterial({ color: 0x64748b, transparent: true, opacity: 0.55 });
    group.add(new THREE.Line(normGeom, normMat));

    // Spectral Refracted Fan (410nm violet -> 690nm red) via Snell + Cauchy
    const exitBase = new THREE.Vector3(0.96, 0.0, 0.0);
    for (let i = 0; i < SPECTRAL_WAVELENGTHS.length; i++) {
      const wl = SPECTRAL_WAVELENGTHS[i];
      const nLam = cauchyIor(wl, cauchy.a, cauchy.b, cauchy.c);
      const sinT2 = Math.min(0.96, Math.sin(theta1) / nLam);
      const theta2 = Math.asin(sinT2);
      const internalEnd = new THREE.Vector3(
        exitBase.x,
        hitPoint.y - Math.sin(theta2) * 0.75 - (i - 3) * 0.032,
        (i - 3) * 0.02,
      );
      const hex = wavelengthToHex(wl);
      addBeam(hitPoint, internalEnd, hex, 0.01, 0.62);

      // Dispersed exit ray fanning cleanly outward
      const spreadY = -Math.sin(theta2) * 1.15 - (nLam - cauchy.a) * 4.2 - (i - 3) * 0.14;
      const exitEnd = new THREE.Vector3(
        internalEnd.x + 2.35,
        internalEnd.y + spreadY,
        (i - 3) * 0.055,
      );
      addBeam(internalEnd, exitEnd, hex, 0.013, 0.9);
    }
  }, [material.incidentDeg, material.opticalMaterial, showRays]);

  if (webglFailed) {
    return (
      <SvgOpticalFallback
        material={material}
        showBvh={showBvh}
        showRays={showRays}
        dict={dict}
      />
    );
  }

  return (
    <div className="three-stage-shell">
      <div ref={mountRef} className="three-stage-canvas" aria-label={dict.viewportTitle} />
      <span
        ref={fpsPillRef}
        className="stage-fps-pill"
        data-testid="stage-fps-pill"
        data-state="live"
        aria-live="off"
      >
        60 FPS | 16.7 ms
      </span>
      <div className="stage-hud-bottom">
        <span className="hud-chip">
          <span className="dot dot-gold" /> {dict.dragHint}
        </span>
        <span className="hud-chip hud-mono">
          {`GGX alpha ${(material.roughness * material.roughness).toFixed(3)} // IOR ${material.ior.toFixed(2)}`}
        </span>
      </div>
    </div>
  );
};

export default ThreePbrStage;
