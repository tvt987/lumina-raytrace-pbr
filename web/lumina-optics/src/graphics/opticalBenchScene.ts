import * as THREE from 'three';
import {
  CAUCHY_PRESETS,
  cauchyIor,
  dielectricF0FromIor,
  evaluateAbsorptionSpectrum,
  evaluateDispersion,
  exactDielectricFresnel,
  ggxNdf,
  schlickFresnelScalar,
  smithGeometryGgx,
  wavelengthToHex,
  type BvhTreeNode,
  type PbrMaterialState,
} from '../engine/opticsTwin';
import {
  createBrushedMetalPbr,
  createCarbonTwillPbr,
  createColorCheckerPbr,
  createFrostedTargetPbr,
  createOpticalBreadboardPbr,
  type DisposableRegistry,
} from './proceduralPbrFoundry';
import { AtelierSoftboxPMREM, ObsidianLabPMREM, type StudioPmremRig } from './proceduralPmrem';
import {
  createDarkroomVolumetricBeamMaterial,
  createOpticalBrdfWipeMaterial,
  createOpticalWipeBackdropMaterial,
  createPrismDispersionMaterial,
  createSpectralCausticFloorMaterial,
} from './opticalShaders';
import type { CalloutAnchor } from './spatialToolsOverlay';
import type { RenderTier } from './studioStageRuntime';
import { LivingOpticsWorld } from './livingOpticsActors';
import type { OpticsActivityPhaseId } from '../engines/opticsActivityDirector';

export type OpticalCameraPreset = 'bench' | 'prism' | 'bvh' | 'top';
export type LightingRigMode = 'atelier' | 'obsidian';
export type SpecimenId = 'prism' | 'gold_knot' | 'titanium_ring' | 'colorchecker';

export interface OpticalSceneSyncState {
  readonly material: PbrMaterialState;
  readonly bvhNodes: readonly BvhTreeNode[];
  readonly bvhMaxDepth: number;
  readonly showBvh: boolean;
  readonly showRays: boolean;
  readonly bvhHeatmap: boolean;
  readonly wipeEnabled: boolean;
  readonly wipeX: number;
  readonly lightingMode: LightingRigMode;
  readonly selectedSpecimen: SpecimenId;
}

export interface OpticalProbeReading {
  readonly specimenId: SpecimenId;
  readonly specimenName: string;
  readonly modeLabel: string;
  readonly ndotv: number;
  readonly ndoth: number;
  readonly dGgx: number;
  readonly gSmith: number;
  readonly fresnel: number;
  readonly iorOrAlpha: string;
  readonly beerT550: number;
}

export interface CameraTargetSpec {
  readonly theta: number;
  readonly phi: number;
  readonly radius: number;
  readonly lookAt: readonly [number, number, number];
}

export const OPTICAL_CAMERA_PRESETS: Record<OpticalCameraPreset, CameraTargetSpec> = {
  bench: { theta: 0.22, phi: 1.13, radius: 6.85, lookAt: [-0.14, 0.72, -0.14] },
  prism: { theta: -0.06, phi: 1.24, radius: 3.65, lookAt: [0.12, 0.86, 0.48] },
  bvh: { theta: 0.64, phi: 0.94, radius: 7.45, lookAt: [-0.12, 0.78, -0.08] },
  top: { theta: 0.02, phi: 0.28, radius: 6.95, lookAt: [-0.08, 0.52, -0.05] },
};

const PRISM_CENTER = new THREE.Vector3(-0.38, 0.88, 0.42);
const SPECTRAL_BANDS = [415, 455, 495, 535, 580, 625, 675];
const DEPTH_COLORS = [
  new THREE.Color(0xf5a623),
  new THREE.Color(0x38bdf8),
  new THREE.Color(0xa855f7),
  new THREE.Color(0x10b981),
];

function createPrismGeometry(apexDeg: number): THREE.BufferGeometry {
  const halfApex = ((Math.max(25, Math.min(75, apexDeg)) * Math.PI) / 180) * 0.5;
  const sideLen = 1.04;
  const apexZ = -0.52;
  const baseZ = apexZ + Math.cos(halfApex) * sideLen;
  const halfBaseX = Math.sin(halfApex) * sideLen;

  // Shape defined in XY then rotated onto XZ horizontal optical plane
  const shape = new THREE.Shape();
  shape.moveTo(0, -apexZ);
  shape.lineTo(-halfBaseX, -baseZ);
  shape.lineTo(halfBaseX, -baseZ);
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: 0.88,
    bevelEnabled: true,
    bevelThickness: 0.022,
    bevelSize: 0.02,
    bevelSegments: 2,
  });
  geo.rotateX(-Math.PI / 2);
  geo.translate(0, -0.44, 0);
  geo.computeVertexNormals();
  return geo;
}

function buildMergedOpticalBeams(
  material: PbrMaterialState,
  beerRgb: [number, number, number],
): THREE.BufferGeometry {
  const disp = evaluateDispersion({
    material: material.opticalMaterial,
    incidentDeg: material.incidentDeg,
    prismApexDeg: material.prismApexDeg,
    samples: 31,
  });

  const halfApex = ((material.prismApexDeg * Math.PI) / 180) * 0.5;
  const sideLen = 1.04;
  const apex = new THREE.Vector2(PRISM_CENTER.x, PRISM_CENTER.z - 0.52);
  const leftBase = new THREE.Vector2(
    apex.x - Math.sin(halfApex) * sideLen,
    apex.y + Math.cos(halfApex) * sideLen,
  );
  const rightBase = new THREE.Vector2(
    apex.x + Math.sin(halfApex) * sideLen,
    apex.y + Math.cos(halfApex) * sideLen,
  );

  // Entry hit point on left prism face
  const hit2 = new THREE.Vector2().lerpVectors(apex, leftBase, 0.54);
  const hit3 = new THREE.Vector3(hit2.x, PRISM_CENTER.y, hit2.y);

  // Outward normal of left face in XZ plane
  const n1x = -Math.cos(halfApex);
  const n1z = -Math.sin(halfApex);

  // Incoming ray direction from emitter to hit point
  const theta1 = (material.incidentDeg * Math.PI) / 180;
  // Direction pointing back toward xenon emitter (rotate n1 toward +Z base by -theta1)
  const srcDirX = n1x * Math.cos(-theta1) - n1z * Math.sin(-theta1);
  const srcDirZ = n1x * Math.sin(-theta1) + n1z * Math.cos(-theta1);
  const beamLen = 2.05;
  const src3 = new THREE.Vector3(
    hit3.x + srcDirX * beamLen,
    PRISM_CENTER.y,
    hit3.z + srcDirZ * beamLen,
  );

  // Specular Fresnel reflected ray at entry face (rotate n1 by +theta1)
  const reflDirX = n1x * Math.cos(theta1) - n1z * Math.sin(theta1);
  const reflDirZ = n1x * Math.sin(theta1) + n1z * Math.cos(theta1);
  const refl3 = new THREE.Vector3(
    hit3.x + reflDirX * 1.45,
    PRISM_CENTER.y,
    hit3.z + reflDirZ * 1.45,
  );

  interface BeamSpec {
    start: THREE.Vector3;
    end: THREE.Vector3;
    radius: number;
    color: THREE.Color;
  }

  const beams: BeamSpec[] = [
    // Collimated White Xenon Beam strictly striking Dielectric Prism left face
    { start: src3, end: hit3, radius: 0.024, color: new THREE.Color(1.45, 1.42, 1.36) },
    // Dielectric Entry Fresnel Specular Reflection Ray
    {
      start: hit3,
      end: refl3,
      radius: 0.011,
      color: new THREE.Color(0.95, 0.72, 0.28).multiplyScalar(
        0.55 + exactDielectricFresnel(Math.cos(theta1), 1.00029, disp.nD587nm) * 1.8,
      ),
    },
  ];

  const cauchy = CAUCHY_PRESETS[material.opticalMaterial];
  const nOuter = 1.00029;
  const inX = -n1x;
  const inZ = -n1z;
  const n2x = Math.cos(halfApex);
  const n2z = -Math.sin(halfApex);

  const fx = rightBase.x - apex.x;
  const fz = rightBase.y - apex.y;

  for (let i = 0; i < SPECTRAL_BANDS.length; i++) {
    const wl = SPECTRAL_BANDS[i];
    const nLam = cauchyIor(wl, cauchy.a, cauchy.b, cauchy.c);
    const sinT2 = (nOuter / nLam) * Math.sin(theta1);
    if (Math.abs(sinT2) >= 1.0) continue;
    const t2 = Math.asin(sinT2);

    // Internal refracted direction bends toward inward normal (-n1)
    const rdx = inX * Math.cos(-t2) - inZ * Math.sin(-t2);
    const rdz = inX * Math.sin(-t2) + inZ * Math.cos(-t2);

    // Intersect internal ray with right prism face
    const det = rdx * -fz - rdz * -fx;
    let tHit = 0.56;
    if (Math.abs(det) > 1e-5) {
      const cand = ((apex.x - hit2.x) * -fz - (apex.y - hit2.y) * -fx) / det;
      if (cand > 0.08 && cand < 1.8) tHit = cand;
    }

    const exitY = PRISM_CENTER.y + (i - 3) * 0.014;
    const exit3 = new THREE.Vector3(hit2.x + rdx * tHit, exitY, hit2.y + rdz * tHit);

    const baseCol = new THREE.Color(wavelengthToHex(wl));
    // Modulate by Beer-Lambert RGB transmittance
    const beerScale =
      wl < 490 ? beerRgb[2] : wl < 590 ? beerRgb[1] : beerRgb[0];
    const colInternal = baseCol.clone().multiplyScalar(0.85 * Math.max(0.35, beerScale));
    const colExit = baseCol.clone().multiplyScalar(1.38 * Math.max(0.4, beerScale));

    beams.push({ start: hit3, end: exit3, radius: 0.010, color: colInternal });

    const t3 = ((material.prismApexDeg * Math.PI) / 180) - t2;
    const sinT4 = (nLam / nOuter) * Math.sin(t3);
    if (Math.abs(sinT4) >= 1.0) {
      // Total Internal Reflection off exit face -> deflect toward prism base!
      const dotN = rdx * n2x + rdz * n2z;
      const refX = rdx - 2 * dotN * n2x;
      const refZ = rdz - 2 * dotN * n2z;
      const tirEnd = new THREE.Vector3(
        exit3.x + refX * 0.92,
        exit3.y - 0.14,
        exit3.z + refZ * 0.92,
      );
      beams.push({
        start: exit3,
        end: tirEnd,
        radius: 0.013,
        color: new THREE.Color(1.25, 0.72, 0.18).lerp(colExit, 0.35),
      });
    } else {
      // Exaggerate visual fan angle slightly (~1.8x) while keeping exact physical ordering
      // so the 7-band Cauchy rainbow spans crisply across the frosted calibration screen
      const t4 = Math.asin(sinT4);
      const t4Center = Math.asin(Math.min(0.99, (disp.nD587nm / nOuter) * Math.sin(t3)));
      const visualT4 = t4Center + (t4 - t4Center) * 2.4;
      const outX = n2x * Math.cos(visualT4) - n2z * Math.sin(visualT4);
      const outZ = n2x * Math.sin(visualT4) + n2z * Math.cos(visualT4);

      // Clip cleanly onto target screen plane around x = 2.02
      const distToScreen = outX > 0.1 ? Math.min(2.65, Math.max(1.2, (2.02 - exit3.x) / outX)) : 2.1;
      const exitEnd = new THREE.Vector3(
        exit3.x + outX * distToScreen,
        exitY + (i - 3) * 0.025,
        exit3.z + outZ * distToScreen,
      );
      beams.push({ start: exit3, end: exitEnd, radius: 0.014, color: colExit });
    }
  }

  // Merge all beam tubes into ONE BufferGeometry (1 draw call!)
  const radialSegs = 6;
  const tubularSegs = 4;
  const positions: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];
  const colors: number[] = [];
  const indices: number[] = [];
  let vertexOffset = 0;

  for (const beam of beams) {
    const curve = new THREE.LineCurve3(beam.start, beam.end);
    const tube = new THREE.TubeGeometry(curve, tubularSegs, beam.radius, radialSegs, false);
    const posAttr = tube.getAttribute('position');
    const normAttr = tube.getAttribute('normal');
    const uvAttr = tube.getAttribute('uv');
    const idxAttr = tube.getIndex();

    for (let v = 0; v < posAttr.count; v++) {
      positions.push(posAttr.getX(v), posAttr.getY(v), posAttr.getZ(v));
      normals.push(normAttr.getX(v), normAttr.getY(v), normAttr.getZ(v));
      uvs.push(uvAttr.getX(v), uvAttr.getY(v));
      colors.push(beam.color.r, beam.color.g, beam.color.b);
    }
    if (idxAttr) {
      for (let k = 0; k < idxAttr.count; k++) {
        indices.push(idxAttr.getX(k) + vertexOffset);
      }
    }
    vertexOffset += posAttr.count;
    tube.dispose();
  }

  const merged = new THREE.BufferGeometry();
  merged.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  merged.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  merged.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  merged.setAttribute('aBeamColor', new THREE.Float32BufferAttribute(colors, 3));
  merged.setIndex(indices);
  return merged;
}

function buildMergedBvhLineGeometry(
  bvhNodes: readonly BvhTreeNode[],
  maxDepth: number,
): THREE.BufferGeometry {
  const positions: number[] = [];
  const colors: number[] = [];

  // Map normalized [-1.55, 1.55] BVH coordinates onto the optical bench specimen volume
  const mapX = (v: number) => -0.25 + (v / 1.55) * 2.65;
  const mapY = (v: number) => 0.92 + (v / 1.55) * 0.88;
  const mapZ = (v: number) => -0.15 + (v / 1.55) * 1.45;

  const edgesIdx: ReadonlyArray<readonly [number, number]> = [
    [0, 1], [1, 2], [2, 3], [3, 0],
    [4, 5], [5, 6], [6, 7], [7, 4],
    [0, 4], [1, 5], [2, 6], [3, 7],
  ];

  for (const node of bvhNodes) {
    if (node.depth > maxDepth) continue;
    const x0 = mapX(node.minBound[0]);
    const y0 = Math.max(0.03, mapY(node.minBound[1]));
    const z0 = mapZ(node.minBound[2]);
    const x1 = mapX(node.maxBound[0]);
    const y1 = mapY(node.maxBound[1]);
    const z1 = mapZ(node.maxBound[2]);

    const corners: ReadonlyArray<readonly [number, number, number]> = [
      [x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1],
      [x0, y1, z0], [x1, y1, z0], [x1, y1, z1], [x0, y1, z1],
    ];
    const col = DEPTH_COLORS[node.depth % DEPTH_COLORS.length];

    for (const [a, b] of edgesIdx) {
      const ca = corners[a];
      const cb = corners[b];
      positions.push(ca[0], ca[1], ca[2], cb[0], cb[1], cb[2]);
      colors.push(col.r, col.g, col.b, col.r, col.g, col.b);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  return geo;
}

export class ZeissOpticalBenchScene {
  public readonly scene: THREE.Scene;
  public readonly pickTargets: THREE.Object3D[] = [];
  public readonly calloutAnchors: CalloutAnchor[] = [];

  private readonly pmremAtelier: StudioPmremRig;
  private readonly pmremObsidian: StudioPmremRig;
  private readonly keyLight: THREE.DirectionalLight;
  private readonly rimLight: THREE.DirectionalLight;
  private readonly hemiLight: THREE.HemisphereLight;

  private readonly backdropMat: THREE.ShaderMaterial;
  private readonly prismMat: THREE.ShaderMaterial;
  private readonly goldKnotMat: THREE.ShaderMaterial;
  private readonly titaniumRingMat: THREE.ShaderMaterial;
  private readonly sssOrbMat: THREE.ShaderMaterial;
  private readonly causticFloorMat: THREE.ShaderMaterial;
  private readonly causticTargetMat: THREE.ShaderMaterial;
  private readonly beamMat: THREE.ShaderMaterial;

  private readonly prismMesh: THREE.Mesh;
  private readonly goldKnotMesh: THREE.Mesh;
  private readonly titaniumRingMesh: THREE.Mesh;
  private readonly sssOrbMesh: THREE.Mesh;
  private readonly emitterGroup: THREE.Group;
  private readonly targetScreenGroup: THREE.Group;
  private readonly beamsMesh: THREE.Mesh;
  private readonly bvhLines: THREE.LineSegments;
  private readonly selectionRing: THREE.Mesh;
  private readonly selectionRingMat: THREE.MeshBasicMaterial;
  private readonly livingWorld: LivingOpticsWorld;
  private readonly selColorAmber = new THREE.Color('#f5a623');
  private readonly selColorEmerald = new THREE.Color('#34d399');
  private readonly bgColorAtelier = new THREE.Color('#14161e');
  private readonly bgColorObsidian = new THREE.Color('#060912');

  private lastApexDeg = -1;
  private lastBeamSignature = '';
  private lastBvhSignature = '';
  private lastLightingMode: LightingRigMode | null = null;
  private lastSyncState: OpticalSceneSyncState | null = null;

  public constructor(
    renderer: THREE.WebGLRenderer,
    tier: RenderTier,
    registry: DisposableRegistry,
  ) {
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color('#0c0e14');

    // Bake both Zeiss studio PMREM rigs ONCE on init (zero runtime rebuilds)
    this.pmremAtelier = new AtelierSoftboxPMREM(renderer);
    this.pmremObsidian = new ObsidianLabPMREM(renderer);
    registry.trackMany([this.pmremAtelier, this.pmremObsidian]);
    this.pmremAtelier.applyToScene(this.scene, 1.18);

    // Zero PointLights! Directional key + rim + HemisphereLight only (Rule 10)
    this.keyLight = new THREE.DirectionalLight('#fff2de', 2.85);
    this.keyLight.position.set(-4.2, 6.4, 3.8);
    this.keyLight.castShadow = true;
    const shadowRes = tier === 'high-gpu' ? 1024 : 512;
    this.keyLight.shadow.mapSize.set(shadowRes, shadowRes);
    this.keyLight.shadow.camera.near = 1.0;
    this.keyLight.shadow.camera.far = 16.0;
    this.keyLight.shadow.camera.left = -4.5;
    this.keyLight.shadow.camera.right = 4.5;
    this.keyLight.shadow.camera.top = 3.5;
    this.keyLight.shadow.camera.bottom = -3.5;
    this.keyLight.shadow.bias = -0.0005;
    this.scene.add(this.keyLight);

    this.rimLight = new THREE.DirectionalLight('#6dd5fa', 1.45);
    this.rimLight.position.set(5.2, 3.2, -4.4);
    this.scene.add(this.rimLight);

    this.hemiLight = new THREE.HemisphereLight('#c8d4e8', '#1c1a18', 0.65);
    this.scene.add(this.hemiLight);

    // Procedural PBR Texture Foundry (26 unique DataTextures + 1 PMREM = 27 PBR textures!)
    const isHighGpu = tier === 'high-gpu';
    const breadboardPbr = createOpticalBreadboardPbr({
      size: isHighGpu ? 512 : 256,
      repeatX: 5,
      repeatY: 3,
      normalStrength: 0.6,
      registry,
    });
    const obsidianPbr = createBrushedMetalPbr({
      size: 256,
      preset: 'anodized-obsidian',
      normalStrength: 0.48,
      registry,
    });
    const brassPbr = createBrushedMetalPbr({
      size: 256,
      preset: 'champagne-gold',
      normalStrength: 0.45,
      registry,
    });
    const titaniumPbr = createBrushedMetalPbr({
      size: 256,
      preset: 'brushed-titanium',
      normalStrength: 0.46,
      registry,
    });
    const carbonPbr = createCarbonTwillPbr({
      size: 256,
      repeatX: 6,
      repeatY: 1,
      normalStrength: 0.45,
      registry,
    });
    const colorCheckerPbr = createColorCheckerPbr({ size: 256, normalStrength: 0.32, registry });
    const frostedTargetPbr = createFrostedTargetPbr({ size: 256, normalStrength: 0.35, registry });

    // 1. Zeiss Darkroom Studio Cyclorama Enclosure (Custom Shader #5)
    this.backdropMat = createOpticalWipeBackdropMaterial();
    const cyclorama = new THREE.Mesh(
      new THREE.SphereGeometry(16.5, isHighGpu ? 32 : 24, isHighGpu ? 20 : 16),
      this.backdropMat,
    );
    cyclorama.position.y = 1.2;
    this.scene.add(cyclorama);

    // 2. Precision M6-Threaded Optical Breadboard Table (Top flush at y = 0.0)
    const breadboardMat = new THREE.MeshStandardMaterial({
      map: breadboardPbr.map,
      normalMap: breadboardPbr.normalMap,
      normalScale: new THREE.Vector2(0.24, 0.24),
      roughnessMap: breadboardPbr.roughnessMap,
      metalnessMap: breadboardPbr.metalnessMap,
      roughness: 0.9,
      metalness: 0.85,
    });
    const breadboard = new THREE.Mesh(new THREE.BoxGeometry(7.2, 0.24, 4.4), breadboardMat);
    breadboard.position.set(0, -0.12, -0.12);
    breadboard.receiveShadow = true;
    this.scene.add(breadboard);

    const carbonMat = new THREE.MeshStandardMaterial({
      map: carbonPbr.map,
      normalMap: carbonPbr.normalMap,
      normalScale: new THREE.Vector2(0.22, 0.22),
      roughnessMap: carbonPbr.roughnessMap,
      metalnessMap: carbonPbr.metalnessMap,
      roughness: 0.85,
      metalness: 0.72,
    });
    const benchApron = new THREE.Mesh(new THREE.BoxGeometry(7.32, 0.18, 4.52), carbonMat);
    benchApron.position.set(0, -0.26, -0.12);
    this.scene.add(benchApron);

    const obsidianMat = new THREE.MeshStandardMaterial({
      map: obsidianPbr.map,
      normalMap: obsidianPbr.normalMap,
      normalScale: new THREE.Vector2(0.22, 0.22),
      roughnessMap: obsidianPbr.roughnessMap,
      metalnessMap: obsidianPbr.metalnessMap,
      roughness: 0.78,
      metalness: 0.86,
    });
    const brassMat = new THREE.MeshStandardMaterial({
      map: brassPbr.map,
      normalMap: brassPbr.normalMap,
      normalScale: new THREE.Vector2(0.2, 0.2),
      roughnessMap: brassPbr.roughnessMap,
      metalnessMap: brassPbr.metalnessMap,
      roughness: 0.65,
      metalness: 0.94,
    });
    const titaniumMat = new THREE.MeshStandardMaterial({
      map: titaniumPbr.map,
      normalMap: titaniumPbr.normalMap,
      normalScale: new THREE.Vector2(0.22, 0.22),
      roughnessMap: titaniumPbr.roughnessMap,
      metalnessMap: titaniumPbr.metalnessMap,
      roughness: 0.68,
      metalness: 0.92,
    });

    // Corner pneumatic optical isolation legs (InstancedMesh: 1 draw call)
    const legGeo = new THREE.CylinderGeometry(0.19, 0.22, 1.4, 24);
    const legs = new THREE.InstancedMesh(legGeo, titaniumMat, 4);
    const legOffsets: ReadonlyArray<readonly [number, number]> = [
      [-3.1, -1.9], [3.1, -1.9], [-3.1, 1.65], [3.1, 1.65],
    ];
    const tmpM = new THREE.Matrix4();
    legOffsets.forEach(([lx, lz], i) => {
      tmpM.makeTranslation(lx, -1.04, lz);
      legs.setMatrixAt(i, tmpM);
    });
    legs.instanceMatrix.needsUpdate = true;
    this.scene.add(legs);

    // 3. Machined Dovetail Optical Rail + 16 Instanced M6 Cap Screws (2 draw calls)
    const rail = new THREE.Mesh(new THREE.BoxGeometry(5.6, 0.08, 0.42), obsidianMat);
    rail.position.set(-0.22, 0.04, PRISM_CENTER.z);
    rail.receiveShadow = true;
    rail.castShadow = true;
    this.scene.add(rail);

    const railTrimFront = new THREE.Mesh(new THREE.BoxGeometry(5.6, 0.02, 0.04), brassMat);
    railTrimFront.position.set(-0.22, 0.082, PRISM_CENTER.z + 0.18);
    this.scene.add(railTrimFront);

    const boltGeo = new THREE.CylinderGeometry(0.032, 0.032, 0.035, 12);
    const bolts = new THREE.InstancedMesh(boltGeo, titaniumMat, 16);
    for (let i = 0; i < 8; i++) {
      const bx = -2.7 + i * 0.72;
      tmpM.makeTranslation(bx, 0.092, PRISM_CENTER.z - 0.14);
      bolts.setMatrixAt(i * 2, tmpM);
      tmpM.makeTranslation(bx, 0.092, PRISM_CENTER.z + 0.14);
      bolts.setMatrixAt(i * 2 + 1, tmpM);
    }
    bolts.instanceMatrix.needsUpdate = true;
    this.scene.add(bolts);

    // 4. Collimated White Xenon Emitter Lantern (bolted to rail, orbits cleanly with incidentDeg)
    this.emitterGroup = new THREE.Group();
    const emitterSaddle = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.1, 0.48), obsidianMat);
    emitterSaddle.position.set(0, 0.13, 0);
    emitterSaddle.castShadow = true;
    this.emitterGroup.add(emitterSaddle);

    const emitterPost = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.08, 0.68, 24), titaniumMat);
    emitterPost.position.set(0, 0.49, 0);
    emitterPost.castShadow = true;
    this.emitterGroup.add(emitterPost);

    // Sculpted LatheGeometry Xenon Optical Housing Barrel
    const barrelPts = [
      new THREE.Vector2(0.0, -0.34),
      new THREE.Vector2(0.21, -0.34),
      new THREE.Vector2(0.24, -0.26),
      new THREE.Vector2(0.24, -0.14),
      new THREE.Vector2(0.28, -0.12),
      new THREE.Vector2(0.28, -0.04),
      new THREE.Vector2(0.23, -0.02),
      new THREE.Vector2(0.23, 0.16),
      new THREE.Vector2(0.26, 0.18),
      new THREE.Vector2(0.26, 0.25),
      new THREE.Vector2(0.19, 0.30),
      new THREE.Vector2(0.14, 0.30),
      new THREE.Vector2(0.14, 0.24),
    ];
    const barrelGeo = new THREE.LatheGeometry(barrelPts, 36);
    barrelGeo.rotateZ(-Math.PI / 2);
    const barrel = new THREE.Mesh(barrelGeo, obsidianMat);
    barrel.position.set(0, PRISM_CENTER.y, 0);
    barrel.castShadow = true;
    this.emitterGroup.add(barrel);

    const focusRing = new THREE.Mesh(new THREE.CylinderGeometry(0.268, 0.268, 0.06, 32), brassMat);
    focusRing.rotation.z = Math.PI / 2;
    focusRing.position.set(0.18, PRISM_CENTER.y, 0);
    this.emitterGroup.add(focusRing);

    const emitterLens = new THREE.Mesh(
      new THREE.CircleGeometry(0.132, 28),
      new THREE.MeshBasicMaterial({ color: '#fff8ea' }),
    );
    emitterLens.rotation.y = Math.PI / 2;
    emitterLens.position.set(0.285, PRISM_CENTER.y, 0);
    this.emitterGroup.add(emitterLens);
    this.scene.add(this.emitterGroup);

    // 5. Dielectric Triangular Prism on Machined Rotary Goniometer Stage (Custom Shader #2)
    const gonioPts = [
      new THREE.Vector2(0.0, 0.0),
      new THREE.Vector2(0.68, 0.0),
      new THREE.Vector2(0.68, 0.07),
      new THREE.Vector2(0.58, 0.10),
      new THREE.Vector2(0.58, 0.22),
      new THREE.Vector2(0.52, 0.25),
      new THREE.Vector2(0.52, 0.34),
      new THREE.Vector2(0.0, 0.34),
    ];
    const gonioBase = new THREE.Mesh(new THREE.LatheGeometry(gonioPts, 48), obsidianMat);
    gonioBase.position.set(PRISM_CENTER.x, 0.08, PRISM_CENTER.z);
    gonioBase.castShadow = true;
    gonioBase.receiveShadow = true;
    this.scene.add(gonioBase);

    const gonioDial = new THREE.Mesh(new THREE.CylinderGeometry(0.60, 0.60, 0.045, 48), brassMat);
    gonioDial.position.set(PRISM_CENTER.x, 0.25, PRISM_CENTER.z);
    this.scene.add(gonioDial);

    this.prismMat = createPrismDispersionMaterial();
    this.prismMesh = new THREE.Mesh(createPrismGeometry(60), this.prismMat);
    this.prismMesh.position.copy(PRISM_CENTER);
    this.prismMesh.castShadow = true;
    this.prismMesh.userData.specimenId = 'prism';
    this.scene.add(this.prismMesh);
    this.pickTargets.push(this.prismMesh);

    // 6. Frosted Glass Calibration Target Screen (catches 7-band Cauchy rainbow fan)
    this.targetScreenGroup = new THREE.Group();
    this.targetScreenGroup.position.set(2.08, 0, 0.72);
    this.targetScreenGroup.rotation.y = -0.34;

    const targetFoot = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.1, 0.72), obsidianMat);
    targetFoot.position.set(0, 0.05, 0);
    targetFoot.castShadow = true;
    this.targetScreenGroup.add(targetFoot);

    const targetPost = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.06, 0.56, 20), titaniumMat);
    targetPost.position.set(0, 0.34, 0);
    this.targetScreenGroup.add(targetPost);

    const targetFrame = new THREE.Mesh(new THREE.BoxGeometry(0.07, 1.12, 1.38), obsidianMat);
    targetFrame.position.set(0.04, 0.94, 0);
    targetFrame.castShadow = true;
    this.targetScreenGroup.add(targetFrame);

    const targetFaceMat = new THREE.MeshStandardMaterial({
      map: frostedTargetPbr.map,
      normalMap: frostedTargetPbr.normalMap,
      normalScale: new THREE.Vector2(0.18, 0.18),
      roughnessMap: frostedTargetPbr.roughnessMap,
      roughness: 0.84,
      metalness: 0.08,
    });
    const targetPlate = new THREE.Mesh(new THREE.PlaneGeometry(1.26, 1.0), targetFaceMat);
    targetPlate.rotation.y = -Math.PI / 2;
    targetPlate.position.set(-0.002, 0.94, 0);
    targetPlate.receiveShadow = true;
    this.targetScreenGroup.add(targetPlate);

    // Live Spectral Caustic Spectrum Patch on Frosted Screen (Custom Shader #3)
    this.causticTargetMat = createSpectralCausticFloorMaterial(1.35);
    const targetCaustic = new THREE.Mesh(new THREE.PlaneGeometry(1.12, 0.76), this.causticTargetMat);
    targetCaustic.rotation.y = -Math.PI / 2;
    targetCaustic.position.set(-0.014, 0.92, 0);
    this.targetScreenGroup.add(targetCaustic);
    this.scene.add(this.targetScreenGroup);

    // Bench Caustic Projection Decal beside Prism -> Target Screen
    this.causticFloorMat = createSpectralCausticFloorMaterial(0.95);
    const benchCaustic = new THREE.Mesh(new THREE.PlaneGeometry(2.55, 1.38), this.causticFloorMat);
    benchCaustic.rotation.x = -Math.PI / 2;
    benchCaustic.rotation.z = -0.14;
    benchCaustic.position.set(0.92, 0.012, 0.56);
    this.scene.add(benchCaustic);

    // 7. Sculpted Cook-Torrance Brushed-Gold Torus-Knot on Stepped Pedestal (Custom Shader #1)
    const goldPlinth = new THREE.Mesh(new THREE.CylinderGeometry(0.64, 0.72, 0.22, 48), titaniumMat);
    goldPlinth.position.set(1.56, 0.11, -0.96);
    goldPlinth.castShadow = true;
    goldPlinth.receiveShadow = true;
    this.scene.add(goldPlinth);

    const goldPin = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.11, 0.34, 24), brassMat);
    goldPin.position.set(1.56, 0.36, -0.96);
    this.scene.add(goldPin);

    this.goldKnotMat = createOpticalBrdfWipeMaterial({
      baseColor: '#f5b942',
      roughness: 0.22,
      metalness: 0.96,
      ior: 1.52,
      anisotropy: 0.78,
    });
    this.goldKnotMesh = new THREE.Mesh(
      new THREE.TorusKnotGeometry(0.45, 0.155, isHighGpu ? 160 : 96, isHighGpu ? 28 : 20),
      this.goldKnotMat,
    );
    this.goldKnotMesh.position.set(1.56, 0.98, -0.96);
    this.goldKnotMesh.castShadow = true;
    this.goldKnotMesh.userData.specimenId = 'gold_knot';
    this.scene.add(this.goldKnotMesh);
    this.pickTargets.push(this.goldKnotMesh);

    // 8. Anisotropic Brushed-Titanium Ring + Subsurface Quartz Orb (Back-Left-Center Pedestal)
    const tiPlinth = new THREE.Mesh(new THREE.CylinderGeometry(0.62, 0.68, 0.2, 48), obsidianMat);
    tiPlinth.position.set(-1.12, 0.1, -1.04);
    tiPlinth.castShadow = true;
    tiPlinth.receiveShadow = true;
    this.scene.add(tiPlinth);

    const tiCradle = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.14, 0.22), titaniumMat);
    tiCradle.position.set(-1.12, 0.24, -1.04);
    this.scene.add(tiCradle);

    this.titaniumRingMat = createOpticalBrdfWipeMaterial({
      baseColor: '#b7c7d8',
      roughness: 0.28,
      metalness: 0.92,
      ior: 1.77,
      anisotropy: 0.92,
    });
    this.titaniumRingMesh = new THREE.Mesh(
      new THREE.TorusGeometry(0.41, 0.125, isHighGpu ? 32 : 20, isHighGpu ? 84 : 52),
      this.titaniumRingMat,
    );
    this.titaniumRingMesh.position.set(-1.12, 0.74, -1.04);
    this.titaniumRingMesh.rotation.y = 0.35;
    this.titaniumRingMesh.castShadow = true;
    this.titaniumRingMesh.userData.specimenId = 'titanium_ring';
    this.scene.add(this.titaniumRingMesh);
    this.pickTargets.push(this.titaniumRingMesh);

    // Subsurface Amber-Quartz Calibration Orb beside Titanium Ring
    const orbCup = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.29, 0.14, 32), brassMat);
    orbCup.position.set(0.14, 0.07, -1.18);
    this.scene.add(orbCup);

    this.sssOrbMat = createOpticalBrdfWipeMaterial({
      baseColor: '#e99848',
      roughness: 0.16,
      metalness: 0.05,
      ior: 1.54,
      anisotropy: 0.15,
      subsurface: 0.88,
    });
    this.sssOrbMesh = new THREE.Mesh(new THREE.SphereGeometry(0.29, 44, 32), this.sssOrbMat);
    this.sssOrbMesh.position.set(0.14, 0.41, -1.18);
    this.sssOrbMesh.castShadow = true;
    this.sssOrbMesh.userData.specimenId = 'titanium_ring';
    this.scene.add(this.sssOrbMesh);
    this.pickTargets.push(this.sssOrbMesh);

    // 9. Matte Lambertian 24-Patch ColorChecker Card on Machined Easel
    const cardGroup = new THREE.Group();
    cardGroup.position.set(-2.52, 0, -1.02);
    cardGroup.rotation.y = 0.42;

    const easelBase = new THREE.Mesh(new THREE.BoxGeometry(0.88, 0.08, 0.36), obsidianMat);
    easelBase.position.set(0, 0.04, 0);
    cardGroup.add(easelBase);

    const cardBacking = new THREE.Mesh(new THREE.BoxGeometry(0.98, 0.72, 0.04), obsidianMat);
    cardBacking.position.set(0, 0.44, -0.02);
    cardBacking.rotation.x = -0.22;
    cardBacking.castShadow = true;
    cardGroup.add(cardBacking);

    const checkerMat = new THREE.MeshStandardMaterial({
      map: colorCheckerPbr.map,
      normalMap: colorCheckerPbr.normalMap,
      normalScale: new THREE.Vector2(0.14, 0.14),
      roughnessMap: colorCheckerPbr.roughnessMap,
      roughness: 0.92,
      metalness: 0.0,
    });
    const checkerFace = new THREE.Mesh(new THREE.PlaneGeometry(0.92, 0.66), checkerMat);
    checkerFace.position.set(0, 0.445, 0.004);
    checkerFace.rotation.x = -0.22;
    checkerFace.userData.specimenId = 'colorchecker';
    cardGroup.add(checkerFace);
    this.pickTargets.push(checkerFace);
    this.scene.add(cardGroup);

    // 10. Volumetric Xenon & 7-Band Cauchy Optical Ray Beams (Custom Shader #4, 1 Draw Call)
    this.beamMat = createDarkroomVolumetricBeamMaterial();
    this.beamsMesh = new THREE.Mesh(new THREE.BufferGeometry(), this.beamMat);
    this.beamsMesh.renderOrder = 4;
    this.scene.add(this.beamsMesh);

    // 11. Single-DrawCall Merged SAH-BVH Wireframe Hierarchy
    const bvhMat = new THREE.LineBasicMaterial({
      vertexColors: true,
      transparent: true,
      opacity: 0.72,
    });
    this.bvhLines = new THREE.LineSegments(new THREE.BufferGeometry(), bvhMat);
    this.scene.add(this.bvhLines);

    // Subtle glowing selection reticle ring flush on bench under selected specimen
    const selGeo = new THREE.RingGeometry(0.68, 0.74, 48);
    selGeo.rotateX(-Math.PI / 2);
    this.selectionRingMat = new THREE.MeshBasicMaterial({
      color: '#f5a623',
      transparent: true,
      opacity: 0.85,
      side: THREE.DoubleSide,
    });
    this.selectionRing = new THREE.Mesh(selGeo, this.selectionRingMat);
    this.selectionRing.position.set(PRISM_CENTER.x, 0.018, PRISM_CENTER.z);
    this.scene.add(this.selectionRing);

    // 12. Wave 21A Zeiss Darkroom Motorized Optics Robotics (ZERO PointLights, ZERO human figures!)
    this.livingWorld = new LivingOpticsWorld({
      obsidianMat,
      brassMat,
      titaniumMat,
    });
    registry.track(this.livingWorld);
    this.scene.add(this.livingWorld.root);
  }

  public setActivityPhase(phaseId: OpticsActivityPhaseId, snapImmediately = false): void {
    this.livingWorld.setPhase(phaseId, snapImmediately);
  }

  public setResolution(width: number, height: number, dpr: number): void {
    const pxW = Math.max(1, width * dpr);
    const pxH = Math.max(1, height * dpr);
    const mats = [
      this.backdropMat,
      this.prismMat,
      this.goldKnotMat,
      this.titaniumRingMat,
      this.sssOrbMat,
      this.causticFloorMat,
      this.causticTargetMat,
      this.beamMat,
    ];
    for (const m of mats) {
      if (m.uniforms.uResolution) {
        m.uniforms.uResolution.value.set(pxW, pxH);
      }
    }
  }

  public syncStateToScene(state: OpticalSceneSyncState): boolean {
    this.lastSyncState = state;
    let shadowsDirty = false;

    const { material } = state;
    const pathLengthMm = material.pathLengthMm ?? 35;

    const disp = evaluateDispersion({
      material: material.opticalMaterial,
      incidentDeg: material.incidentDeg,
      prismApexDeg: material.prismApexDeg,
      samples: 31,
    });
    const absorption = evaluateAbsorptionSpectrum({
      material: material.opticalMaterial,
      pathLengthMm,
      samples: 31,
    });

    // 1. Lighting Rig & PMREM (Rule 10: dirty-checked!)
    const labModeVal = state.lightingMode === 'obsidian' ? 1.0 : 0.0;
    if (this.lastLightingMode !== state.lightingMode) {
      this.lastLightingMode = state.lightingMode;
      if (state.lightingMode === 'atelier') {
        this.pmremAtelier.applyToScene(this.scene, 1.18);
        this.scene.background = this.bgColorAtelier;
        this.keyLight.color.set('#fff1db');
        this.keyLight.intensity = 2.9;
        this.rimLight.color.set('#7dd3fc');
        this.rimLight.intensity = 1.45;
        this.hemiLight.color.set('#d2dbe8');
        this.hemiLight.groundColor.set('#231f1b');
        this.hemiLight.intensity = 0.72;
      } else {
        this.pmremObsidian.applyToScene(this.scene, 1.05);
        this.scene.background = this.bgColorObsidian;
        this.keyLight.color.set('#d8f3ff');
        this.keyLight.intensity = 2.45;
        this.rimLight.color.set('#f5a623');
        this.rimLight.intensity = 2.15;
        this.hemiLight.color.set('#3a5f8f');
        this.hemiLight.groundColor.set('#0a0e18');
        this.hemiLight.intensity = 0.48;
      }
      shadowsDirty = true;
    }

    // 2. Rebuild Prism geometry ONLY if apex angle changed
    if (Math.abs(this.lastApexDeg - material.prismApexDeg) > 0.05) {
      this.lastApexDeg = material.prismApexDeg;
      const oldGeo = this.prismMesh.geometry;
      this.prismMesh.geometry = createPrismGeometry(material.prismApexDeg);
      oldGeo.dispose();
      shadowsDirty = true;
    }

    // 3. Position Xenon Emitter Lantern accurately along incident ray vector
    const halfApex = ((material.prismApexDeg * Math.PI) / 180) * 0.5;
    const hitX = PRISM_CENTER.x - Math.sin(halfApex) * 1.04 * 0.54;
    const hitZ = PRISM_CENTER.z - 0.52 + Math.cos(halfApex) * 1.04 * 0.54;
    const n1x = -Math.cos(halfApex);
    const n1z = -Math.sin(halfApex);
    const theta1 = (material.incidentDeg * Math.PI) / 180;
    const srcDirX = n1x * Math.cos(-theta1) - n1z * Math.sin(-theta1);
    const srcDirZ = n1x * Math.sin(-theta1) + n1z * Math.cos(-theta1);
    this.emitterGroup.position.set(hitX + srcDirX * 2.18, 0, hitZ + srcDirZ * 2.18);
    this.emitterGroup.rotation.y = Math.atan2(-srcDirZ, -srcDirX);

    // 4. Rebuild Merged Optical Ray Beams ONLY on optical parameter change
    const beamSig = `${material.opticalMaterial}|${material.incidentDeg.toFixed(1)}|${material.prismApexDeg.toFixed(1)}|${pathLengthMm.toFixed(1)}`;
    if (beamSig !== this.lastBeamSignature) {
      this.lastBeamSignature = beamSig;
      const prevBeamGeo = this.beamsMesh.geometry;
      this.beamsMesh.geometry = buildMergedOpticalBeams(material, absorption.rgbTransmittance);
      prevBeamGeo.dispose();
    }
    this.beamsMesh.visible = state.showRays;

    // 5. Rebuild Merged SAH-BVH Wireframe ONLY on tree/depth change
    const bvhSig = `${state.bvhNodes.length}|${state.bvhMaxDepth}|${state.bvhNodes[1]?.maxBound[0] ?? 0}`;
    if (bvhSig !== this.lastBvhSignature) {
      this.lastBvhSignature = bvhSig;
      const prevBvhGeo = this.bvhLines.geometry;
      this.bvhLines.geometry = buildMergedBvhLineGeometry(state.bvhNodes, state.bvhMaxDepth);
      prevBvhGeo.dispose();
    }
    this.bvhLines.visible = state.showBvh;

    // 6. Sync all 5 custom GLSL shaders (zero-FBO single-pass wipe, heatmap, Beer-Lambert, Cauchy)
    const wipeVal = state.wipeEnabled ? 1.0 : 0.0;
    const heatVal = state.bvhHeatmap ? 1.0 : 0.0;
    const tirRatio = disp.tirCount / Math.max(1, disp.spectralSamples.length);
    const dispStrength = Math.min(2.2, Math.max(0.2, 65 / Math.max(disp.abbeNumber, 15)));
    const spreadNorm = Math.min(1.0, disp.angularSpreadDeg / 10.5);

    this.livingWorld.syncOpticsParams({
      incidentDeg: material.incidentDeg,
      prismApexDeg: material.prismApexDeg,
      dispersionSpreadNorm: spreadNorm,
      tirRatio,
    });

    this.backdropMat.uniforms.uLabMode.value = labModeVal;
    this.backdropMat.uniforms.uWipeX.value = state.wipeX;
    this.backdropMat.uniforms.uWipeEnabled.value = wipeVal;

    this.prismMat.uniforms.uIor.value = disp.nD587nm;
    this.prismMat.uniforms.uDispersionStrength.value = dispStrength;
    this.prismMat.uniforms.uTirRatio.value = tirRatio;
    this.prismMat.uniforms.uBeerRgb.value.set(
      absorption.rgbTransmittance[0],
      absorption.rgbTransmittance[1],
      absorption.rgbTransmittance[2],
    );
    this.prismMat.uniforms.uWipeX.value = state.wipeX;
    this.prismMat.uniforms.uWipeEnabled.value = wipeVal;
    this.prismMat.uniforms.uHeatmapMix.value = heatVal;
    this.prismMat.uniforms.uLabMode.value = labModeVal;

    for (const cMat of [this.causticFloorMat, this.causticTargetMat]) {
      cMat.uniforms.uSpreadNorm.value = spreadNorm;
      cMat.uniforms.uTirRatio.value = tirRatio;
      cMat.uniforms.uBeerRgb.value.set(
        absorption.rgbTransmittance[0],
        absorption.rgbTransmittance[1],
        absorption.rgbTransmittance[2],
      );
      cMat.uniforms.uWipeX.value = state.wipeX;
      cMat.uniforms.uWipeEnabled.value = wipeVal;
    }

    this.beamMat.uniforms.uWipeX.value = state.wipeX;
    this.beamMat.uniforms.uWipeEnabled.value = wipeVal;

    // Gold Knot reflects active material calibration controls directly when selected or tweaked
    this.goldKnotMat.uniforms.uBaseColor.value.set(
      state.selectedSpecimen === 'gold_knot' ? material.albedoHex : '#f5b942',
    );
    this.goldKnotMat.uniforms.uRoughness.value = material.roughness;
    this.goldKnotMat.uniforms.uMetalness.value =
      state.selectedSpecimen === 'gold_knot' ? material.metalness : Math.max(0.86, material.metalness);
    this.goldKnotMat.uniforms.uIor.value = material.ior;
    this.goldKnotMat.uniforms.uWipeX.value = state.wipeX;
    this.goldKnotMat.uniforms.uWipeEnabled.value = wipeVal;
    this.goldKnotMat.uniforms.uHeatmapMix.value = heatVal;
    this.goldKnotMat.uniforms.uLabMode.value = labModeVal;

    this.titaniumRingMat.uniforms.uBaseColor.value.set(
      state.selectedSpecimen === 'titanium_ring' ? material.albedoHex : '#b7c7d8',
    );
    this.titaniumRingMat.uniforms.uRoughness.value = Math.min(0.95, material.roughness + 0.06);
    this.titaniumRingMat.uniforms.uMetalness.value =
      state.selectedSpecimen === 'titanium_ring' ? material.metalness : 0.92;
    this.titaniumRingMat.uniforms.uIor.value = material.ior;
    this.titaniumRingMat.uniforms.uWipeX.value = state.wipeX;
    this.titaniumRingMat.uniforms.uWipeEnabled.value = wipeVal;
    this.titaniumRingMat.uniforms.uHeatmapMix.value = heatVal;
    this.titaniumRingMat.uniforms.uLabMode.value = labModeVal;

    this.sssOrbMat.uniforms.uWipeX.value = state.wipeX;
    this.sssOrbMat.uniforms.uWipeEnabled.value = wipeVal;
    this.sssOrbMat.uniforms.uHeatmapMix.value = heatVal;
    this.sssOrbMat.uniforms.uLabMode.value = labModeVal;

    // Position selection reticle ring cleanly beneath selected specimen
    const selCoords: Record<SpecimenId, readonly [number, number, number]> = {
      prism: [PRISM_CENTER.x, 0.018, PRISM_CENTER.z],
      gold_knot: [1.56, 0.018, -0.96],
      titanium_ring: [-1.12, 0.018, -1.04],
      colorchecker: [-2.52, 0.018, -1.02],
    };
    const [sx, sy, sz] = selCoords[state.selectedSpecimen];
    this.selectionRing.position.set(sx, sy, sz);

    // Rule 7: Refresh ALL 3D callout subtitles dynamically inside syncStateToScene()!
    this.calloutAnchors.length = 0;
    this.calloutAnchors.push(
      {
        id: 'prism',
        worldPos: [PRISM_CENTER.x, 1.48, PRISM_CENTER.z],
        title: CAUCHY_PRESETS[material.opticalMaterial].label.split(' ')[0] + ' Optical Prism',
        subtitle: `nD=${disp.nD587nm.toFixed(3)} | Vd=${disp.abbeNumber.toFixed(1)} | ${disp.tirCount > 0 ? `TIR ${disp.tirCount}/31` : `Spread ${disp.angularSpreadDeg.toFixed(2)}°`}`,
        badge: disp.tirCount > 0 ? 'TIR' : `T=${(absorption.transmittance550nm * 100).toFixed(0)}%`,
      },
      {
        id: 'gold_knot',
        worldPos: [1.56, 1.62, -0.96],
        title: 'Cook-Torrance Gold Knot',
        subtitle: `r=${material.roughness.toFixed(2)} | α=${(material.roughness * material.roughness).toFixed(3)} | F0=${dielectricF0FromIor(material.ior).toFixed(3)}`,
        badge: state.bvhHeatmap ? 'SAH HEAT' : 'GGX/MIS',
      },
      {
        id: 'titanium_ring',
        worldPos: [-1.12, 1.32, -1.04],
        title: 'Anisotropic Titanium Ring',
        subtitle: `r=${Math.min(0.95, material.roughness + 0.06).toFixed(2)} | M=${material.metalness.toFixed(2)} | IOR=${material.ior.toFixed(2)}`,
        badge: 'ANISO',
      },
      {
        id: 'colorchecker',
        worldPos: [-2.52, 0.96, -1.02],
        title: 'Macbeth 24-Patch Reference',
        subtitle: `Lambertian Matte | r=0.92 | D65 Neutral`,
        badge: 'LAMBERT',
      },
    );

    return shadowsDirty;
  }

  public updateFrame(dt: number, elapsedSec: number): void {
    // Subtle continuous optical bench turntable rotation on Gold Knot & shader wavefronts
    this.goldKnotMesh.rotation.y += dt * 0.24;
    this.titaniumRingMesh.rotation.y = 0.35 + Math.sin(elapsedSec * 0.45) * 0.14;

    this.livingWorld.update(dt, elapsedSec);

    // Synchronize BK7 glass prism micro-indexing cleanly with the motorized rotary goniometer
    this.prismMesh.rotation.y = this.livingWorld.getGoniometerMicroIndexRad();

    const causticBoost = this.livingWorld.getCausticBoostFactor();
    this.causticFloorMat.uniforms.uIntensity.value = 0.95 * causticBoost;
    this.causticTargetMat.uniforms.uIntensity.value = 1.35 * causticBoost;
    this.selectionRingMat.color
      .copy(this.selColorAmber)
      .lerp(this.selColorEmerald, this.livingWorld.getCoherenceLockFactor());

    this.prismMat.uniforms.uTime.value = elapsedSec;
    this.goldKnotMat.uniforms.uTime.value = elapsedSec;
    this.titaniumRingMat.uniforms.uTime.value = elapsedSec;
    this.sssOrbMat.uniforms.uTime.value = elapsedSec;
    this.causticFloorMat.uniforms.uTime.value = elapsedSec;
    this.causticTargetMat.uniforms.uTime.value = elapsedSec;
    this.beamMat.uniforms.uTime.value = elapsedSec;
  }

  public evaluateProbeAtHit(
    hit: THREE.Intersection,
    camera: THREE.Camera,
  ): OpticalProbeReading | null {
    const specimenId = (hit.object.userData?.specimenId as SpecimenId | undefined) ?? null;
    if (!specimenId || !this.lastSyncState) return null;

    const { material } = this.lastSyncState;
    const normal = hit.face ? hit.face.normal.clone().transformDirection(hit.object.matrixWorld).normalize() : new THREE.Vector3(0, 1, 0);
    const viewDir = camera.position.clone().sub(hit.point).normalize();
    const lightDir = this.keyLight.position.clone().normalize();
    const halfVec = viewDir.clone().add(lightDir).normalize();

    const ndotv = Math.max(0.01, Math.abs(normal.dot(viewDir)));
    const ndotl = Math.max(0.01, Math.abs(normal.dot(lightDir)));
    const ndoth = Math.max(0.0, Math.abs(normal.dot(halfVec)));
    const vdoth = Math.max(0.0, Math.abs(viewDir.dot(halfVec)));

    const alpha = Math.max(0.02, material.roughness) ** 2;
    const f0 =
      specimenId === 'gold_knot'
        ? 0.92
        : specimenId === 'titanium_ring'
          ? 0.72
          : specimenId === 'colorchecker'
            ? 0.04
            : dielectricF0FromIor(material.ior);

    const absorption = evaluateAbsorptionSpectrum({
      material: material.opticalMaterial,
      pathLengthMm: material.pathLengthMm ?? 35,
      samples: 15,
    });

    const names: Record<SpecimenId, string> = {
      prism: CAUCHY_PRESETS[material.opticalMaterial].label,
      gold_knot: 'Cook-Torrance Brushed Gold Knot',
      titanium_ring: 'Anisotropic Titanium Ring',
      colorchecker: '24-Patch Lambertian ColorChecker',
    };

    return {
      specimenId,
      specimenName: names[specimenId],
      modeLabel:
        specimenId === 'prism'
          ? 'Cauchy + Beer-Lambert'
          : specimenId === 'colorchecker'
            ? 'Lambertian Diffuse'
            : 'Cook-Torrance GGX',
      ndotv,
      ndoth,
      dGgx: ggxNdf(ndoth, alpha),
      gSmith: smithGeometryGgx(ndotv, ndotl, alpha),
      fresnel: schlickFresnelScalar(vdoth, f0),
      iorOrAlpha:
        specimenId === 'prism'
          ? `nD ${cauchyIor(587.56, CAUCHY_PRESETS[material.opticalMaterial].a, CAUCHY_PRESETS[material.opticalMaterial].b, CAUCHY_PRESETS[material.opticalMaterial].c).toFixed(4)}`
          : `α ${alpha.toFixed(4)}`,
      beerT550: absorption.transmittance550nm,
    };
  }
}
