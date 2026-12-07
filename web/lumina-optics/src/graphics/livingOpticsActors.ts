import * as THREE from 'three';
import {
  evaluateOpticsChoreography,
  getOpticsPhaseSpec,
  type OpticsActivityPhaseId,
  type OpticsChoreographyTargets,
} from '../engines/opticsActivityDirector';
import { dampValue } from './studioStageRuntime';

export interface LivingOpticsSharedMaterials {
  readonly obsidianMat: THREE.MeshStandardMaterial;
  readonly brassMat: THREE.MeshStandardMaterial;
  readonly titaniumMat: THREE.MeshStandardMaterial;
}

export interface LivingOpticsSyncParams {
  readonly incidentDeg: number;
  readonly prismApexDeg: number;
  readonly dispersionSpreadNorm: number;
  readonly tirRatio: number;
}

interface SpectralRayRig {
  readonly bandIndex: number;
  readonly spreadNorm: number; // -1..+1
  readonly pivot: THREE.Group;
  readonly coreMat: THREE.MeshBasicMaterial;
  readonly sheathMat: THREE.MeshBasicMaterial;
  readonly pulseMesh: THREE.Mesh;
  readonly pulseMat: THREE.MeshBasicMaterial;
  readonly detectorBarMat: THREE.MeshBasicMaterial;
  readonly foreLedMat: THREE.MeshBasicMaterial;
  readonly consoleBarMesh: THREE.Mesh;
  readonly consoleBarMat: THREE.MeshBasicMaterial;
  readonly baseColor: THREE.Color;
  readonly baseHex: number;
}

interface MainWavelengthLed {
  readonly bandPos: number; // -1..+1 along exit plane
  readonly color: THREE.Color;
  readonly mat: THREE.MeshBasicMaterial;
}

const SPECTRAL_BANDS_5: ReadonlyArray<{ readonly hex: number; readonly spreadNorm: number }> = [
  { hex: 0xff3b5c, spreadNorm: -1.0 }, // 660nm Red
  { hex: 0xf5a623, spreadNorm: -0.5 }, // 595nm Amber
  { hex: 0x34d399, spreadNorm: 0.0 },  // 530nm Emerald
  { hex: 0x38bdf8, spreadNorm: 0.5 },  // 480nm Cyan
  { hex: 0xa855f7, spreadNorm: 1.0 },  // 425nm Violet
];

// 7-band Cauchy exit wavelengths matched to opticalBenchScene.ts [415..675nm]
const SPECTRAL_BANDS_7: ReadonlyArray<{ readonly hex: number; readonly bandPos: number }> = [
  { hex: 0xff3b5c, bandPos: -1.0 },   // 675nm Red
  { hex: 0xff7a2f, bandPos: -0.667 }, // 625nm Orange
  { hex: 0xf5c423, bandPos: -0.333 }, // 580nm Amber
  { hex: 0x34d399, bandPos: 0.0 },    // 535nm Emerald
  { hex: 0x22d3ee, bandPos: 0.333 },  // 495nm Cyan
  { hex: 0x3b82f6, bandPos: 0.667 },  // 455nm Blue
  { hex: 0xa855f7, bandPos: 1.0 },    // 415nm Violet
];

const PRISM_STAGE_X = -0.38;
const PRISM_STAGE_Z = 0.42;

const BEAM_ORIGIN_X = 0.20;
const BEAM_Y = 0.46;
const BEAM_Z = 1.46;
const DETECTOR_X = 2.12;
const BEAM_SPAN_X = DETECTOR_X - BEAM_ORIGIN_X;

const ARM_BASE_X = 0.48;
const ARM_BASE_Z = -0.38;
// Vector from arm pedestal (0.48, -0.38) -> prism (-0.38, 0.42) is (-0.86, +0.80)
const ARM_BASE_YAW_RAD = Math.atan2(-0.80, -0.86);

export class LivingOpticsWorld {
  public readonly root: THREE.Group;

  // Actor 1A: Motorized Rotary Goniometer Stage & Worm-Gear Stepper Drive
  private readonly goniometerRotaryGroup: THREE.Group;
  private readonly goniometerRingMat: THREE.MeshBasicMaterial;
  private readonly wormDriveGroup: THREE.Group;
  private readonly wormLedMat: THREE.MeshBasicMaterial;

  // Actor 1B: Articulated 3-Axis Brass/Black-Anodized Micrometer Alignment Arm
  private readonly armYawGroup: THREE.Group;
  private readonly armLowerGroup: THREE.Group;
  private readonly armElbowGroup: THREE.Group;
  private readonly armWristGroup: THREE.Group;
  private readonly armLeadScrew: THREE.Mesh;
  private readonly micrometerDrum: THREE.Group;
  private readonly armStatusLedMat: THREE.MeshBasicMaterial;
  private readonly armBaseHaloMat: THREE.MeshBasicMaterial;
  private readonly pilotBeamMat: THREE.MeshBasicMaterial;
  private readonly pilotBeamCoreMat: THREE.MeshBasicMaterial;

  // Actor 2A: Main 7-Band Exit-Plane Linear-Rail Spectral Photometer Detector Carriage
  private readonly mainCarriageGroup: THREE.Group;
  private readonly mainLeadScrew: THREE.Group;
  private readonly mainStepperLedMat: THREE.MeshBasicMaterial;
  private readonly mainApertureMat: THREE.MeshBasicMaterial;
  private readonly mainCursorBeamMat: THREE.MeshBasicMaterial;
  private readonly mainLeds: MainWavelengthLed[] = [];

  // Actor 2B: Foreground Multi-Wavelength Dispersion Laser, Motorized Beam Splitter & Linear-Rail Spectrometer Carriage
  private readonly turretHeadGroup: THREE.Group;
  private readonly turretCrystalMesh: THREE.Mesh;
  private readonly turretRingMat: THREE.MeshBasicMaterial;
  private readonly inputBeamCoreMat: THREE.MeshBasicMaterial;
  private readonly inputBeamSheathMat: THREE.MeshBasicMaterial;
  private readonly inputPulseMeshes: THREE.Mesh[] = [];
  private readonly inputPulseMat: THREE.MeshBasicMaterial;
  private readonly spectralRays: SpectralRayRig[] = [];
  private readonly foreCarriageGroup: THREE.Group;
  private readonly foreLeadScrew: THREE.Group;
  private readonly foreApertureMat: THREE.MeshBasicMaterial;
  private readonly detectorCrownGroup: THREE.Group;
  private readonly detectorCrownMat: THREE.MeshBasicMaterial;
  private readonly detectorApertureGlowMat: THREE.MeshBasicMaterial;

  // Assembly 3: Rear-Left Compact Benchtop Spectral Telemetry Console (Non-Human)
  private readonly consoleStatusMat: THREE.MeshBasicMaterial;

  // Assembly 4: Caustic Focal Halo & Coherence Calibration Rings
  private readonly causticFocalGroup: THREE.Group;
  private readonly causticOuterRingMat: THREE.MeshBasicMaterial;
  private readonly causticInnerRingMat: THREE.MeshBasicMaterial;
  private readonly causticVernierRing: THREE.Mesh;
  private readonly causticVernierMat: THREE.MeshBasicMaterial;
  private readonly benchCoherenceRing: THREE.Mesh;
  private readonly benchCoherenceMat: THREE.MeshBasicMaterial;

  // Owned disposable resources
  private readonly ownedGeometries: THREE.BufferGeometry[] = [];
  private readonly ownedMaterials: THREE.Material[] = [];

  // Smooth damped animation state (zero per-frame allocations!)
  private activePhase: OpticsActivityPhaseId = 'laser_align';
  private phaseElapsedSec = 0;
  private smoothed: {
    turretAngleRad: number;
    goniometerIndexRad: number;
    armYawOffsetRad: number;
    armPitchOffsetRad: number;
    carriageScanPos: number;
    carriageScanSpeed: number;
    beamIntensity: number;
    rainbowSpread: number;
    rainbowOpacity: number;
    causticFocus: number;
    coherenceLock: number;
    micrometerSpinRate: number;
    pilotBeamOpacity: number;
  };
  private micrometerAngle = 0;
  private carriageSweepPhase = 0;
  private currentCarriageNorm = 0;
  private leadScrewAngle = 0;

  // Synchronized live optical parameters from ZeissOpticalBenchScene
  private incidentDeg = 48;
  private prismApexDeg = 60;
  private dispersionSpreadNorm = 0.48;
  private tirRatio = 0;

  // Pre-allocated scratch colors (zero allocations inside update!)
  private readonly colorAmber = new THREE.Color(0xf5a623);
  private readonly colorCyan = new THREE.Color(0x38bdf8);
  private readonly colorViolet = new THREE.Color(0xc084fc);
  private readonly colorEmerald = new THREE.Color(0x34d399);
  private readonly colorDarkLed = new THREE.Color(0x162230);
  private readonly scratchColorA = new THREE.Color();
  private readonly scratchColorB = new THREE.Color();
  private readonly scratchColorC = new THREE.Color();

  public constructor(shared: LivingOpticsSharedMaterials) {
    this.root = new THREE.Group();
    this.root.name = 'LivingOpticsWorld';

    const initTargets = getOpticsPhaseSpec('laser_align').targets;
    this.smoothed = { ...initTargets };

    // Sleek precision optics metals & sapphire crystal (ZERO PointLights!)
    const aluminumMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: '#c8d4e3',
        roughness: 0.28,
        metalness: 0.88,
      }),
    );
    const darkAnodizedMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: '#141923',
        roughness: 0.38,
        metalness: 0.82,
      }),
    );
    const crystalMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: '#d8f4ff',
        emissive: '#38bdf8',
        emissiveIntensity: 0.45,
        roughness: 0.08,
        metalness: 0.14,
        transparent: true,
        opacity: 0.78,
      }),
    );

    // =========================================================================
    // 1A. MOTORIZED PRECISION BRASS/ANODIZED ROTARY GONIOMETER STAGE
    // Concentric motorized vernier gear ring + worm-gear stepper drive around
    // the main BK7 glass prism at (-0.38, 0, 0.42).
    // =========================================================================
    this.goniometerRotaryGroup = new THREE.Group();
    this.goniometerRotaryGroup.name = 'MotorizedPrismGoniometer';
    this.goniometerRotaryGroup.position.set(PRISM_STAGE_X, 0.25, PRISM_STAGE_Z);
    this.root.add(this.goniometerRotaryGroup);

    // Knurled champagne-brass precision gear drum collar
    const gonioGearDrum = new THREE.Mesh(
      this.trackGeo(new THREE.CylinderGeometry(0.628, 0.628, 0.056, 48)),
      shared.brassMat,
    );
    this.goniometerRotaryGroup.add(gonioGearDrum);

    // 24 Instanced Peripheral Brass Vernier Gear Teeth (1 draw call!)
    const toothCount = 24;
    const toothGeo = this.trackGeo(new THREE.BoxGeometry(0.044, 0.046, 0.024));
    const teethInstanced = new THREE.InstancedMesh(toothGeo, shared.brassMat, toothCount);
    const tmpM = new THREE.Matrix4();
    const tmpRot = new THREE.Matrix4();
    const tmpTrans = new THREE.Matrix4();
    for (let i = 0; i < toothCount; i++) {
      const angle = (i / toothCount) * Math.PI * 2;
      tmpRot.makeRotationY(-angle);
      tmpTrans.makeTranslation(Math.cos(angle) * 0.648, 0, Math.sin(angle) * 0.648);
      tmpM.multiplyMatrices(tmpTrans, tmpRot);
      teethInstanced.setMatrixAt(i, tmpM);
    }
    teethInstanced.instanceMatrix.needsUpdate = true;
    this.goniometerRotaryGroup.add(teethInstanced);

    // Stepped anodized-obsidian vernier index ring + 3 precision brass clamp jaws
    const vernierCollar = new THREE.Mesh(
      this.trackGeo(new THREE.TorusGeometry(0.556, 0.022, 10, 48)),
      darkAnodizedMat,
    );
    vernierCollar.rotation.x = Math.PI / 2;
    vernierCollar.position.y = 0.115;
    this.goniometerRotaryGroup.add(vernierCollar);

    const clampGeo = this.trackGeo(new THREE.BoxGeometry(0.078, 0.058, 0.042));
    const clampCapGeo = this.trackGeo(new THREE.CylinderGeometry(0.016, 0.016, 0.024, 10));
    for (let c = 0; c < 3; c++) {
      const a = (c / 3) * Math.PI * 2 + Math.PI / 6;
      const clampGroup = new THREE.Group();
      clampGroup.position.set(Math.cos(a) * 0.535, 0.165, Math.sin(a) * 0.535);
      clampGroup.rotation.y = -a;
      const jaw = new THREE.Mesh(clampGeo, shared.brassMat);
      jaw.castShadow = true;
      clampGroup.add(jaw);
      const screw = new THREE.Mesh(clampCapGeo, shared.titaniumMat);
      screw.position.set(0.014, 0.036, 0);
      clampGroup.add(screw);
      this.goniometerRotaryGroup.add(clampGroup);
    }

    // Flush additive zero-index optical calibration ring under the goniometer
    this.goniometerRingMat = this.trackMat(
      new THREE.MeshBasicMaterial({
        color: '#f5a623',
        transparent: true,
        opacity: 0.62,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
      }),
    );
    const gonioZeroHalo = new THREE.Mesh(
      this.trackGeo(new THREE.RingGeometry(0.70, 0.745, 48)),
      this.goniometerRingMat,
    );
    gonioZeroHalo.rotation.x = -Math.PI / 2;
    gonioZeroHalo.position.set(PRISM_STAGE_X, 0.088, PRISM_STAGE_Z);
    this.root.add(gonioZeroHalo);

    // Tangent NEMA-23 Worm-Gear Stepper Drive Pod at (-0.96, 0, -0.02)
    const wormPod = new THREE.Group();
    wormPod.position.set(-0.96, 0, -0.02);
    wormPod.rotation.y = -0.66;
    this.root.add(wormPod);

    const wormSaddle = new THREE.Mesh(
      this.trackGeo(new THREE.BoxGeometry(0.32, 0.10, 0.28)),
      shared.obsidianMat,
    );
    wormSaddle.position.set(0, 0.05, 0);
    wormSaddle.castShadow = true;
    wormPod.add(wormSaddle);

    const wormMotorBody = new THREE.Mesh(
      this.trackGeo(new THREE.BoxGeometry(0.24, 0.21, 0.22)),
      darkAnodizedMat,
    );
    wormMotorBody.position.set(-0.04, 0.205, 0);
    wormMotorBody.castShadow = true;
    wormPod.add(wormMotorBody);

    for (let f = 0; f < 3; f++) {
      const fin = new THREE.Mesh(
        this.trackGeo(new THREE.BoxGeometry(0.022, 0.225, 0.24)),
        shared.titaniumMat,
      );
      fin.position.set(-0.11 + f * 0.055, 0.205, 0);
      wormPod.add(fin);
    }

    const wormEndCap = new THREE.Mesh(
      this.trackGeo(new THREE.CylinderGeometry(0.072, 0.072, 0.04, 20)),
      shared.brassMat,
    );
    wormEndCap.rotation.z = Math.PI / 2;
    wormEndCap.position.set(-0.175, 0.22, 0);
    wormPod.add(wormEndCap);

    this.wormLedMat = this.trackMat(new THREE.MeshBasicMaterial({ color: '#f5a623' }));
    const wormLedBar = new THREE.Mesh(
      this.trackGeo(new THREE.BoxGeometry(0.14, 0.016, 0.026)),
      this.wormLedMat,
    );
    wormLedBar.position.set(-0.04, 0.318, 0.075);
    wormPod.add(wormLedBar);

    // Spinning brass worm-gear shaft engaging the goniometer outer teeth
    this.wormDriveGroup = new THREE.Group();
    this.wormDriveGroup.position.set(0.08, 0.25, 0);
    wormPod.add(this.wormDriveGroup);

    const wormShaft = new THREE.Mesh(
      this.trackGeo(new THREE.CylinderGeometry(0.024, 0.024, 0.24, 14)),
      shared.titaniumMat,
    );
    wormShaft.rotation.z = Math.PI / 2;
    wormShaft.position.set(0.10, 0, 0);
    this.wormDriveGroup.add(wormShaft);

    const wormPinion = new THREE.Mesh(
      this.trackGeo(new THREE.CylinderGeometry(0.052, 0.052, 0.085, 16)),
      shared.brassMat,
    );
    wormPinion.rotation.z = Math.PI / 2;
    wormPinion.position.set(0.19, 0, 0);
    this.wormDriveGroup.add(wormPinion);

    const wormIndexRib = new THREE.Mesh(
      this.trackGeo(new THREE.BoxGeometry(0.092, 0.112, 0.018)),
      darkAnodizedMat,
    );
    wormIndexRib.position.set(0.19, 0, 0);
    this.wormDriveGroup.add(wormIndexRib);

    // =========================================================================
    // 1B. ARTICULATED 3-AXIS BRASS/BLACK-ANODIZED MICROMETER ALIGNMENT ARM
    // Anchored at (0.48, 0, -0.38) reaching cleanly toward the BK7 prism apex
    // & rotary goniometer without obstructing any dispersion beam or specimen!
    // =========================================================================
    const armPedestalGroup = new THREE.Group();
    armPedestalGroup.name = 'MicrometerAlignmentArm';
    armPedestalGroup.position.set(ARM_BASE_X, 0, ARM_BASE_Z);
    this.root.add(armPedestalGroup);

    const pedPts = [
      new THREE.Vector2(0.0, 0.0),
      new THREE.Vector2(0.24, 0.0),
      new THREE.Vector2(0.24, 0.045),
      new THREE.Vector2(0.195, 0.065),
      new THREE.Vector2(0.195, 0.165),
      new THREE.Vector2(0.168, 0.185),
      new THREE.Vector2(0.168, 0.24),
      new THREE.Vector2(0.0, 0.24),
    ];
    const armPedestal = new THREE.Mesh(
      this.trackGeo(new THREE.LatheGeometry(pedPts, 36)),
      shared.obsidianMat,
    );
    armPedestal.castShadow = true;
    armPedestal.receiveShadow = true;
    armPedestalGroup.add(armPedestal);

    const pedBrassBand = new THREE.Mesh(
      this.trackGeo(new THREE.CylinderGeometry(0.204, 0.204, 0.036, 36)),
      shared.brassMat,
    );
    pedBrassBand.position.y = 0.178;
    armPedestalGroup.add(pedBrassBand);

    this.armBaseHaloMat = this.trackMat(
      new THREE.MeshBasicMaterial({
        color: '#f5a623',
        transparent: true,
        opacity: 0.65,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
      }),
    );
    const armBaseHalo = new THREE.Mesh(
      this.trackGeo(new THREE.RingGeometry(0.255, 0.285, 36)),
      this.armBaseHaloMat,
    );
    armBaseHalo.rotation.x = -Math.PI / 2;
    armBaseHalo.position.y = 0.015;
    armPedestalGroup.add(armBaseHalo);

    // 4 Instanced Brass M6 Flange Cap Bolts around pedestal
    const m6BoltGeo = this.trackGeo(new THREE.CylinderGeometry(0.018, 0.018, 0.022, 10));
    const pedBolts = new THREE.InstancedMesh(m6BoltGeo, shared.brassMat, 4);
    for (let b = 0; b < 4; b++) {
      const a = (b / 4) * Math.PI * 2 + Math.PI / 4;
      tmpM.makeTranslation(Math.cos(a) * 0.212, 0.052, Math.sin(a) * 0.212);
      pedBolts.setMatrixAt(b, tmpM);
    }
    pedBolts.instanceMatrix.needsUpdate = true;
    armPedestalGroup.add(pedBolts);

    // Shoulder Azimuth Turret (pivots smoothly in Y)
    this.armYawGroup = new THREE.Group();
    this.armYawGroup.position.set(0, 0.24, 0);
    armPedestalGroup.add(this.armYawGroup);

    const yokeBase = new THREE.Mesh(
      this.trackGeo(new THREE.BoxGeometry(0.20, 0.05, 0.20)),
      darkAnodizedMat,
    );
    yokeBase.position.y = 0.025;
    this.armYawGroup.add(yokeBase);

    for (const side of [-1, 1]) {
      const cheek = new THREE.Mesh(
        this.trackGeo(new THREE.BoxGeometry(0.16, 0.20, 0.036)),
        shared.obsidianMat,
      );
      cheek.position.set(0, 0.125, side * 0.088);
      cheek.castShadow = true;
      this.armYawGroup.add(cheek);

      const shoulderCap = new THREE.Mesh(
        this.trackGeo(new THREE.CylinderGeometry(0.054, 0.054, 0.032, 20)),
        shared.brassMat,
      );
      shoulderCap.rotation.x = Math.PI / 2;
      shoulderCap.position.set(0, 0.16, side * 0.114);
      this.armYawGroup.add(shoulderCap);
    }

    // Lower Twin-Spar Articulated Boom (hinged at shoulder local y = 0.16 -> world y = 0.40)
    this.armLowerGroup = new THREE.Group();
    this.armLowerGroup.position.set(0, 0.16, 0);
    this.armYawGroup.add(this.armLowerGroup);

    for (const side of [-1, 1]) {
      const spar = new THREE.Mesh(
        this.trackGeo(new THREE.BoxGeometry(0.58, 0.052, 0.026)),
        shared.obsidianMat,
      );
      spar.position.set(0.28, 0, side * 0.056);
      spar.castShadow = true;
      this.armLowerGroup.add(spar);
    }

    // Brushed-titanium truss crossbars + rear harmonic servo counterbalance
    for (const bx of [0.16, 0.40]) {
      const brace = new THREE.Mesh(
        this.trackGeo(new THREE.BoxGeometry(0.044, 0.044, 0.11)),
        shared.titaniumMat,
      );
      brace.position.set(bx, 0, 0);
      this.armLowerGroup.add(brace);
    }

    const shoulderServo = new THREE.Mesh(
      this.trackGeo(new THREE.CylinderGeometry(0.056, 0.056, 0.12, 20)),
      darkAnodizedMat,
    );
    shoulderServo.rotation.z = Math.PI / 2;
    shoulderServo.position.set(-0.08, 0, 0);
    this.armLowerGroup.add(shoulderServo);

    // Parallel champagne-brass linear micrometer lead-screw along lower boom spine
    this.armLeadScrew = new THREE.Mesh(
      this.trackGeo(new THREE.CylinderGeometry(0.015, 0.015, 0.48, 12)),
      shared.brassMat,
    );
    this.armLeadScrew.rotation.z = Math.PI / 2;
    this.armLeadScrew.position.set(0.27, 0.044, 0);
    this.armLowerGroup.add(this.armLeadScrew);

    const screwCollar = new THREE.Mesh(
      this.trackGeo(new THREE.CylinderGeometry(0.028, 0.028, 0.065, 16)),
      aluminumMat,
    );
    screwCollar.rotation.z = Math.PI / 2;
    screwCollar.position.set(0.28, 0.044, 0);
    this.armLowerGroup.add(screwCollar);

    // Elbow Rotary Harmonic-Drive Joint at local (0.56, 0, 0)
    this.armElbowGroup = new THREE.Group();
    this.armElbowGroup.position.set(0.56, 0, 0);
    this.armLowerGroup.add(this.armElbowGroup);

    const elbowHousing = new THREE.Mesh(
      this.trackGeo(new THREE.CylinderGeometry(0.068, 0.068, 0.155, 24)),
      darkAnodizedMat,
    );
    elbowHousing.rotation.x = Math.PI / 2;
    elbowHousing.castShadow = true;
    this.armElbowGroup.add(elbowHousing);

    this.armStatusLedMat = this.trackMat(new THREE.MeshBasicMaterial({ color: '#f5a623' }));
    for (const side of [-1, 1]) {
      const encoderCap = new THREE.Mesh(
        this.trackGeo(new THREE.CylinderGeometry(0.046, 0.046, 0.022, 20)),
        shared.brassMat,
      );
      encoderCap.rotation.x = Math.PI / 2;
      encoderCap.position.set(0, 0, side * 0.084);
      this.armElbowGroup.add(encoderCap);

      const ledRing = new THREE.Mesh(
        this.trackGeo(new THREE.TorusGeometry(0.058, 0.008, 8, 24)),
        this.armStatusLedMat,
      );
      ledRing.position.set(0, 0, side * 0.079);
      this.armElbowGroup.add(ledRing);
    }

    // Tapered Brushed-Titanium & Obsidian Upper Optical Boom (length 0.44)
    const upperBoom = new THREE.Mesh(
      this.trackGeo(new THREE.BoxGeometry(0.44, 0.048, 0.062)),
      shared.titaniumMat,
    );
    upperBoom.position.set(0.22, 0, 0);
    upperBoom.castShadow = true;
    this.armElbowGroup.add(upperBoom);

    for (const cx of [0.13, 0.32]) {
      const collar = new THREE.Mesh(
        this.trackGeo(new THREE.BoxGeometry(0.032, 0.060, 0.074)),
        shared.brassMat,
      );
      collar.position.set(cx, 0, 0);
      this.armElbowGroup.add(collar);
    }

    // Wrist 2-Axis Micrometer Alignment Head & Collimator Objective at local (0.44, 0, 0)
    this.armWristGroup = new THREE.Group();
    this.armWristGroup.position.set(0.44, 0, 0);
    this.armElbowGroup.add(this.armWristGroup);

    const wristChassis = new THREE.Mesh(
      this.trackGeo(new THREE.BoxGeometry(0.15, 0.125, 0.145)),
      shared.obsidianMat,
    );
    wristChassis.position.set(0.04, 0, 0);
    wristChassis.castShadow = true;
    this.armWristGroup.add(wristChassis);

    const wristLed = new THREE.Mesh(
      this.trackGeo(new THREE.BoxGeometry(0.09, 0.016, 0.022)),
      this.armStatusLedMat,
    );
    wristLed.position.set(0.04, 0.070, 0);
    this.armWristGroup.add(wristLed);

    // Precision Optical Alignment Collimator Barrel protruding along +X toward BK7 Prism
    const colBarrel = new THREE.Mesh(
      this.trackGeo(new THREE.CylinderGeometry(0.044, 0.052, 0.14, 24)),
      darkAnodizedMat,
    );
    colBarrel.rotation.z = Math.PI / 2;
    colBarrel.position.set(0.15, -0.008, 0);
    this.armWristGroup.add(colBarrel);

    const colBrassRing = new THREE.Mesh(
      this.trackGeo(new THREE.CylinderGeometry(0.056, 0.056, 0.032, 24)),
      shared.brassMat,
    );
    colBrassRing.rotation.z = Math.PI / 2;
    colBrassRing.position.set(0.175, -0.008, 0);
    this.armWristGroup.add(colBrassRing);

    const colLens = new THREE.Mesh(
      this.trackGeo(new THREE.CylinderGeometry(0.036, 0.036, 0.018, 20)),
      crystalMat,
    );
    colLens.rotation.z = Math.PI / 2;
    colLens.position.set(0.222, -0.008, 0);
    this.armWristGroup.add(colLens);

    // Spinning Knurled Champagne-Brass Micrometer Vernier Drum on Side of Wrist Head
    this.micrometerDrum = new THREE.Group();
    this.micrometerDrum.position.set(0.04, 0, 0.095);
    this.armWristGroup.add(this.micrometerDrum);

    const drumShaft = new THREE.Mesh(
      this.trackGeo(new THREE.CylinderGeometry(0.018, 0.018, 0.08, 12)),
      shared.titaniumMat,
    );
    drumShaft.rotation.x = Math.PI / 2;
    this.micrometerDrum.add(drumShaft);

    const drumKnob = new THREE.Mesh(
      this.trackGeo(new THREE.CylinderGeometry(0.044, 0.044, 0.078, 20)),
      shared.brassMat,
    );
    drumKnob.rotation.x = Math.PI / 2;
    drumKnob.position.set(0, 0, 0.048);
    this.micrometerDrum.add(drumKnob);

    const drumIndexVane = new THREE.Mesh(
      this.trackGeo(new THREE.BoxGeometry(0.016, 0.094, 0.018)),
      darkAnodizedMat,
    );
    drumIndexVane.position.set(0, 0, 0.052);
    this.micrometerDrum.add(drumIndexVane);

    // Delicate Calibration Alignment Pilot Laser Beam shooting from Objective Lens to BK7 Prism
    this.pilotBeamMat = this.trackMat(
      new THREE.MeshBasicMaterial({
        color: '#f5a623',
        transparent: true,
        opacity: 0.36,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
    );
    this.pilotBeamCoreMat = this.trackMat(
      new THREE.MeshBasicMaterial({
        color: '#fff4d6',
        transparent: true,
        opacity: 0.80,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
    );
    const pilotLength = 0.44;
    const pilotSheath = new THREE.Mesh(
      this.trackGeo(new THREE.CylinderGeometry(0.016, 0.016, pilotLength, 10, 1, true)),
      this.pilotBeamMat,
    );
    pilotSheath.rotation.z = Math.PI / 2;
    pilotSheath.position.set(0.22 + pilotLength * 0.5, -0.008, 0);
    this.armWristGroup.add(pilotSheath);

    const pilotCore = new THREE.Mesh(
      this.trackGeo(new THREE.CylinderGeometry(0.0055, 0.0055, pilotLength, 8, 1, true)),
      this.pilotBeamCoreMat,
    );
    pilotCore.rotation.z = Math.PI / 2;
    pilotCore.position.set(0.22 + pilotLength * 0.5, -0.008, 0);
    this.armWristGroup.add(pilotCore);

    // =========================================================================
    // 2A. RAIL-MOUNTED 7-BAND SPECTRAL PHOTOMETER DETECTOR CARRIAGE
    // Precision dual-rod linear actuator rail mounted directly in front of the
    // Frosted Calibration Target Screen (2.08, 0, 0.72), rotation.y = -0.34,
    // gliding automatically across the 7-band Cauchy rainbow dispersion fan!
    // =========================================================================
    const mainRailFrame = new THREE.Group();
    mainRailFrame.name = 'SpectralPhotometerRail';
    mainRailFrame.position.set(2.08, 0, 0.72);
    mainRailFrame.rotation.y = -0.34;
    this.root.add(mainRailFrame);

    const railOffsetX = -0.26;
    const railBase = new THREE.Mesh(
      this.trackGeo(new THREE.BoxGeometry(0.16, 0.062, 1.14)),
      shared.obsidianMat,
    );
    railBase.position.set(railOffsetX, 0.031, -0.04);
    railBase.castShadow = true;
    railBase.receiveShadow = true;
    mainRailFrame.add(railBase);

    const railScaleTrim = new THREE.Mesh(
      this.trackGeo(new THREE.BoxGeometry(0.022, 0.014, 1.08)),
      shared.brassMat,
    );
    railScaleTrim.position.set(railOffsetX - 0.072, 0.065, -0.04);
    mainRailFrame.add(railScaleTrim);

    // Twin Precision Ground Brushed-Titanium Linear Guide Rods
    const rodGeo = this.trackGeo(new THREE.CylinderGeometry(0.014, 0.014, 1.06, 14));
    rodGeo.rotateX(Math.PI / 2);
    for (const dx of [-0.046, 0.046]) {
      const rod = new THREE.Mesh(rodGeo, aluminumMat);
      rod.position.set(railOffsetX + dx, 0.096, -0.04);
      mainRailFrame.add(rod);
    }

    // Actively Rotating Champagne-Brass ACME Lead-Screw
    this.mainLeadScrew = new THREE.Group();
    this.mainLeadScrew.position.set(railOffsetX, 0.088, -0.04);
    mainRailFrame.add(this.mainLeadScrew);

    const screwShaft = new THREE.Mesh(
      this.trackGeo(new THREE.CylinderGeometry(0.012, 0.012, 1.06, 12)),
      shared.brassMat,
    );
    screwShaft.rotation.x = Math.PI / 2;
    this.mainLeadScrew.add(screwShaft);

    for (const sz of [-0.34, 0.0, 0.34]) {
      const indexTab = new THREE.Mesh(
        this.trackGeo(new THREE.BoxGeometry(0.034, 0.010, 0.018)),
        darkAnodizedMat,
      );
      indexTab.position.set(0, 0, sz);
      this.mainLeadScrew.add(indexTab);
    }

    // Front & Rear End-Block Pillows + Rear Stepper Drive Motor
    const endBlockGeo = this.trackGeo(new THREE.BoxGeometry(0.18, 0.135, 0.075));
    for (const ez of [-0.57, 0.49]) {
      const block = new THREE.Mesh(endBlockGeo, shared.obsidianMat);
      block.position.set(railOffsetX, 0.068, ez);
      block.castShadow = true;
      mainRailFrame.add(block);
    }

    const railStepper = new THREE.Mesh(
      this.trackGeo(new THREE.BoxGeometry(0.15, 0.15, 0.13)),
      darkAnodizedMat,
    );
    railStepper.position.set(railOffsetX, 0.082, -0.665);
    railStepper.castShadow = true;
    mainRailFrame.add(railStepper);

    const railStepperCap = new THREE.Mesh(
      this.trackGeo(new THREE.CylinderGeometry(0.048, 0.048, 0.024, 16)),
      shared.brassMat,
    );
    railStepperCap.rotation.x = Math.PI / 2;
    railStepperCap.position.set(railOffsetX, 0.088, -0.735);
    mainRailFrame.add(railStepperCap);

    this.mainStepperLedMat = this.trackMat(new THREE.MeshBasicMaterial({ color: '#38bdf8' }));
    const railStepperLed = new THREE.Mesh(
      this.trackGeo(new THREE.BoxGeometry(0.07, 0.014, 0.02)),
      this.mainStepperLedMat,
    );
    railStepperLed.position.set(railOffsetX, 0.162, -0.665);
    mainRailFrame.add(railStepperLed);

    // Gliding Motorized Photometer Detector Carriage
    this.mainCarriageGroup = new THREE.Group();
    this.mainCarriageGroup.name = 'SpectralPhotometerCarriage';
    this.mainCarriageGroup.position.set(railOffsetX, 0, -0.04);
    mainRailFrame.add(this.mainCarriageGroup);

    const carriageSaddle = new THREE.Mesh(
      this.trackGeo(new THREE.BoxGeometry(0.175, 0.068, 0.185)),
      shared.obsidianMat,
    );
    carriageSaddle.position.set(0, 0.104, 0);
    carriageSaddle.castShadow = true;
    this.mainCarriageGroup.add(carriageSaddle);

    // Twin Brass Linear Bearing Bushings wrapping the Titanium Guide Rods
    const bushingGeo = this.trackGeo(new THREE.CylinderGeometry(0.024, 0.024, 0.205, 14));
    bushingGeo.rotateX(Math.PI / 2);
    for (const dx of [-0.046, 0.046]) {
      const bushing = new THREE.Mesh(bushingGeo, shared.brassMat);
      bushing.position.set(dx, 0.096, 0);
      this.mainCarriageGroup.add(bushing);
    }

    // Slender Brushed-Titanium & Obsidian Optical Sensor Mast (preserves clear view of frosted target!)
    const sensorMast = new THREE.Mesh(
      this.trackGeo(new THREE.BoxGeometry(0.076, 0.68, 0.082)),
      shared.titaniumMat,
    );
    sensorMast.position.set(0.01, 0.47, 0);
    sensorMast.castShadow = true;
    this.mainCarriageGroup.add(sensorMast);

    const mastSpine = new THREE.Mesh(
      this.trackGeo(new THREE.BoxGeometry(0.090, 0.62, 0.032)),
      darkAnodizedMat,
    );
    mastSpine.position.set(0.01, 0.47, 0);
    this.mainCarriageGroup.add(mastSpine);

    // Photodiode Entrance Slit & Collimating Sensor Head at y = 0.88 (aligned with Cauchy fan!)
    const sensorHead = new THREE.Mesh(
      this.trackGeo(new THREE.BoxGeometry(0.145, 0.21, 0.135)),
      shared.obsidianMat,
    );
    sensorHead.position.set(0.0, 0.88, 0);
    sensorHead.castShadow = true;
    this.mainCarriageGroup.add(sensorHead);

    const apertureBezel = new THREE.Mesh(
      this.trackGeo(new THREE.CylinderGeometry(0.056, 0.064, 0.055, 24)),
      shared.brassMat,
    );
    apertureBezel.rotation.z = Math.PI / 2;
    apertureBezel.position.set(-0.088, 0.88, 0);
    this.mainCarriageGroup.add(apertureBezel);

    this.mainApertureMat = this.trackMat(new THREE.MeshBasicMaterial({ color: '#34d399' }));
    const apertureSlit = new THREE.Mesh(
      this.trackGeo(new THREE.PlaneGeometry(0.022, 0.082)),
      this.mainApertureMat,
    );
    apertureSlit.rotation.y = -Math.PI / 2;
    apertureSlit.position.set(-0.118, 0.88, 0);
    this.mainCarriageGroup.add(apertureSlit);

    // Delicate Laser Cursor Readout Beam projecting backward onto the Frosted Target Plate
    this.mainCursorBeamMat = this.trackMat(
      new THREE.MeshBasicMaterial({
        color: '#34d399',
        transparent: true,
        opacity: 0.68,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
    );
    const cursorBeam = new THREE.Mesh(
      this.trackGeo(new THREE.CylinderGeometry(0.006, 0.006, 0.22, 8, 1, true)),
      this.mainCursorBeamMat,
    );
    cursorBeam.rotation.z = Math.PI / 2;
    cursorBeam.position.set(0.15, 0.88, 0);
    this.mainCarriageGroup.add(cursorBeam);

    // 7-Band Live Glowing Wavelength Lock LED Hood atop the Photometer Carriage
    const ledHood = new THREE.Mesh(
      this.trackGeo(new THREE.BoxGeometry(0.105, 0.056, 0.36)),
      darkAnodizedMat,
    );
    ledHood.position.set(-0.005, 1.022, 0);
    this.mainCarriageGroup.add(ledHood);

    const ledHoodTrim = new THREE.Mesh(
      this.trackGeo(new THREE.BoxGeometry(0.112, 0.012, 0.368)),
      shared.brassMat,
    );
    ledHoodTrim.position.set(-0.005, 1.055, 0);
    this.mainCarriageGroup.add(ledHoodTrim);

    const ledGeo7 = this.trackGeo(new THREE.BoxGeometry(0.052, 0.032, 0.034));
    for (let i = 0; i < SPECTRAL_BANDS_7.length; i++) {
      const b = SPECTRAL_BANDS_7[i];
      const ledMat = this.trackMat(
        new THREE.MeshBasicMaterial({
          color: b.hex,
        }),
      );
      const ledMesh = new THREE.Mesh(ledGeo7, ledMat);
      ledMesh.position.set(-0.046, 1.032, b.bandPos * 0.142);
      this.mainCarriageGroup.add(ledMesh);
      this.mainLeds.push({
        bandPos: b.bandPos,
        color: new THREE.Color(b.hex),
        mat: ledMat,
      });
    }

    // =========================================================================
    // 3. COMPACT REAR-LEFT BENCHTOP SPECTRAL TELEMETRY CONSOLE (NON-HUMAN)
    // Sleek low-profile Zeiss instrument bolted on rear breadboard at
    // (-2.18, 0, -1.82) showing live 5-channel spectral analyzer bars.
    // =========================================================================
    const consoleGroup = new THREE.Group();
    consoleGroup.name = 'BenchtopSpectralTelemetryUnit';
    consoleGroup.position.set(-2.18, 0, -1.82);
    consoleGroup.rotation.y = 0.38;
    this.root.add(consoleGroup);

    const consoleBase = new THREE.Mesh(
      this.trackGeo(new THREE.BoxGeometry(0.68, 0.16, 0.34)),
      shared.obsidianMat,
    );
    consoleBase.position.set(0, 0.08, 0);
    consoleBase.castShadow = true;
    consoleBase.receiveShadow = true;
    consoleGroup.add(consoleBase);

    const consoleTrim = new THREE.Mesh(
      this.trackGeo(new THREE.BoxGeometry(0.70, 0.022, 0.36)),
      shared.brassMat,
    );
    consoleTrim.position.set(0, 0.168, 0);
    consoleGroup.add(consoleTrim);

    // Twin Precision Knurled Brass Calibration Knobs on Telemetry Unit Front Apron
    const knobGeo = this.trackGeo(new THREE.CylinderGeometry(0.032, 0.032, 0.036, 16));
    knobGeo.rotateX(Math.PI / 2);
    for (const kx of [-0.24, 0.24]) {
      const knob = new THREE.Mesh(knobGeo, shared.brassMat);
      knob.position.set(kx, 0.085, 0.185);
      consoleGroup.add(knob);
    }

    // Angled Illuminated Spectral Display Hood
    const displayStand = new THREE.Mesh(
      this.trackGeo(new THREE.BoxGeometry(0.60, 0.32, 0.05)),
      shared.obsidianMat,
    );
    displayStand.position.set(0, 0.34, 0.02);
    displayStand.rotation.x = -0.22;
    displayStand.castShadow = true;
    consoleGroup.add(displayStand);

    const displayFaceFront = new THREE.Mesh(
      this.trackGeo(new THREE.PlaneGeometry(0.52, 0.24)),
      this.trackMat(new THREE.MeshBasicMaterial({ color: '#0b1726' })),
    );
    displayFaceFront.position.set(0, 0.344, 0.048);
    displayFaceFront.rotation.x = -0.22;
    consoleGroup.add(displayFaceFront);

    this.consoleStatusMat = this.trackMat(new THREE.MeshBasicMaterial({ color: '#f5a623' }));
    const consoleTopBar = new THREE.Mesh(
      this.trackGeo(new THREE.BoxGeometry(0.50, 0.024, 0.024)),
      this.consoleStatusMat,
    );
    consoleTopBar.position.set(0, 0.505, -0.01);
    consoleGroup.add(consoleTopBar);

    // =========================================================================
    // 2B. FOREGROUND MULTI-WAVELENGTH DISPERSION LASER, MOTORIZED BEAM-SPLITTER
    //     TURRET, 5-BAND RAINBOW RAYS & LINEAR-RAIL SPECTROMETER CARRIAGE
    // =========================================================================
    const foreRail = new THREE.Mesh(
      this.trackGeo(new THREE.BoxGeometry(3.96, 0.055, 0.30)),
      shared.obsidianMat,
    );
    foreRail.position.set(0.36, 0.028, BEAM_Z);
    foreRail.receiveShadow = true;
    foreRail.castShadow = true;
    this.root.add(foreRail);

    const foreRailTrim = new THREE.Mesh(
      this.trackGeo(new THREE.BoxGeometry(3.96, 0.016, 0.028)),
      shared.brassMat,
    );
    foreRailTrim.position.set(0.36, 0.058, BEAM_Z + 0.13);
    this.root.add(foreRailTrim);

    // Precision Brushed-Aluminum Dispersion Laser Emitter at (-1.38, 0, 1.46)
    const laserGroup = new THREE.Group();
    laserGroup.position.set(-1.38, 0, BEAM_Z);
    this.root.add(laserGroup);

    const laserSaddle = new THREE.Mesh(
      this.trackGeo(new THREE.BoxGeometry(0.40, 0.09, 0.36)),
      shared.obsidianMat,
    );
    laserSaddle.position.set(0, 0.095, 0);
    laserSaddle.castShadow = true;
    laserGroup.add(laserSaddle);

    const laserPost = new THREE.Mesh(
      this.trackGeo(new THREE.CylinderGeometry(0.052, 0.064, 0.34, 20)),
      shared.titaniumMat,
    );
    laserPost.position.set(0, 0.28, 0);
    laserPost.castShadow = true;
    laserGroup.add(laserPost);

    const laserBody = new THREE.Mesh(
      this.trackGeo(new THREE.CylinderGeometry(0.125, 0.135, 0.58, 28)),
      aluminumMat,
    );
    laserBody.rotation.z = Math.PI / 2;
    laserBody.position.set(0.02, BEAM_Y, 0);
    laserBody.castShadow = true;
    laserGroup.add(laserBody);

    for (let f = 0; f < 3; f++) {
      const fin = new THREE.Mesh(
        this.trackGeo(new THREE.CylinderGeometry(0.152, 0.152, 0.026, 24)),
        shared.obsidianMat,
      );
      fin.rotation.z = Math.PI / 2;
      fin.position.set(-0.14 + f * 0.08, BEAM_Y, 0);
      laserGroup.add(fin);
    }

    const laserBrassCollar = new THREE.Mesh(
      this.trackGeo(new THREE.CylinderGeometry(0.142, 0.142, 0.055, 28)),
      shared.brassMat,
    );
    laserBrassCollar.rotation.z = Math.PI / 2;
    laserBrassCollar.position.set(0.24, BEAM_Y, 0);
    laserGroup.add(laserBrassCollar);

    const laserNozzle = new THREE.Mesh(
      this.trackGeo(new THREE.CylinderGeometry(0.088, 0.118, 0.12, 24)),
      shared.obsidianMat,
    );
    laserNozzle.rotation.z = Math.PI / 2;
    laserNozzle.position.set(0.32, BEAM_Y, 0);
    laserGroup.add(laserNozzle);

    const laserAperture = new THREE.Mesh(
      this.trackGeo(new THREE.CircleGeometry(0.068, 20)),
      this.trackMat(new THREE.MeshBasicMaterial({ color: '#ffe4ea' })),
    );
    laserAperture.rotation.y = Math.PI / 2;
    laserAperture.position.set(0.382, BEAM_Y, 0);
    laserGroup.add(laserAperture);

    // Coherent Ruby/White Input Beam from Emitter (-1.00) -> Turret (+0.20)
    const inputLen = BEAM_ORIGIN_X - -1.00;
    this.inputBeamCoreMat = this.trackMat(
      new THREE.MeshBasicMaterial({
        color: '#fff4f6',
        transparent: true,
        opacity: 0.94,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
    );
    this.inputBeamSheathMat = this.trackMat(
      new THREE.MeshBasicMaterial({
        color: '#ff4769',
        transparent: true,
        opacity: 0.52,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
    );
    const inputCore = new THREE.Mesh(
      this.trackGeo(new THREE.CylinderGeometry(0.014, 0.014, inputLen, 10, 1, true)),
      this.inputBeamCoreMat,
    );
    inputCore.rotation.z = Math.PI / 2;
    inputCore.position.set(-1.00 + inputLen * 0.5, BEAM_Y, BEAM_Z);
    this.root.add(inputCore);

    const inputSheath = new THREE.Mesh(
      this.trackGeo(new THREE.CylinderGeometry(0.036, 0.036, inputLen, 12, 1, true)),
      this.inputBeamSheathMat,
    );
    inputSheath.rotation.z = Math.PI / 2;
    inputSheath.position.set(-1.00 + inputLen * 0.5, BEAM_Y, BEAM_Z);
    this.root.add(inputSheath);

    this.inputPulseMat = this.trackMat(
      new THREE.MeshBasicMaterial({
        color: '#ffd6de',
        transparent: true,
        opacity: 0.92,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
    );
    const pulseGeo = this.trackGeo(new THREE.SphereGeometry(0.030, 10, 8));
    for (let i = 0; i < 3; i++) {
      const p = new THREE.Mesh(pulseGeo, this.inputPulseMat);
      p.scale.set(1.8, 0.75, 0.75);
      p.position.set(-1.0 + i * 0.4, BEAM_Y, BEAM_Z);
      this.root.add(p);
      this.inputPulseMeshes.push(p);
    }

    // Motorized Robotic Beam-Splitter / Crystal Prism Turret at (+0.18, 0, 1.46)
    const turretBaseGroup = new THREE.Group();
    turretBaseGroup.position.set(0.18, 0, BEAM_Z);
    this.root.add(turretBaseGroup);

    const turretPedestal = new THREE.Mesh(
      this.trackGeo(new THREE.CylinderGeometry(0.28, 0.34, 0.14, 32)),
      shared.obsidianMat,
    );
    turretPedestal.position.set(0, 0.11, 0);
    turretPedestal.castShadow = true;
    turretBaseGroup.add(turretPedestal);

    const turretGear = new THREE.Mesh(
      this.trackGeo(new THREE.CylinderGeometry(0.30, 0.30, 0.038, 32)),
      shared.brassMat,
    );
    turretGear.position.set(0, 0.19, 0);
    turretBaseGroup.add(turretGear);

    this.turretRingMat = this.trackMat(
      new THREE.MeshBasicMaterial({
        color: '#38bdf8',
        transparent: true,
        opacity: 0.85,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
      }),
    );
    const turretStatusHalo = new THREE.Mesh(
      this.trackGeo(new THREE.RingGeometry(0.35, 0.40, 36)),
      this.turretRingMat,
    );
    turretStatusHalo.rotation.x = -Math.PI / 2;
    turretStatusHalo.position.set(0, 0.026, 0);
    turretBaseGroup.add(turretStatusHalo);

    this.turretHeadGroup = new THREE.Group();
    this.turretHeadGroup.position.set(0, 0.21, 0);
    turretBaseGroup.add(this.turretHeadGroup);

    const yokeFloor = new THREE.Mesh(
      this.trackGeo(new THREE.BoxGeometry(0.42, 0.045, 0.22)),
      aluminumMat,
    );
    yokeFloor.position.set(0, 0.025, 0);
    this.turretHeadGroup.add(yokeFloor);

    for (const side of [-1, 1]) {
      const yokeArm = new THREE.Mesh(
        this.trackGeo(new THREE.BoxGeometry(0.055, 0.34, 0.12)),
        aluminumMat,
      );
      yokeArm.position.set(side * 0.19, 0.19, 0);
      yokeArm.castShadow = true;
      this.turretHeadGroup.add(yokeArm);

      const servoHub = new THREE.Mesh(
        this.trackGeo(new THREE.CylinderGeometry(0.048, 0.048, 0.06, 18)),
        shared.brassMat,
      );
      servoHub.rotation.z = Math.PI / 2;
      servoHub.position.set(side * 0.23, 0.25, 0);
      this.turretHeadGroup.add(servoHub);
    }

    const yokeBridge = new THREE.Mesh(
      this.trackGeo(new THREE.TorusGeometry(0.195, 0.020, 10, 28, Math.PI)),
      shared.titaniumMat,
    );
    yokeBridge.position.set(0, 0.35, 0);
    this.turretHeadGroup.add(yokeBridge);

    this.turretCrystalMesh = new THREE.Mesh(
      this.trackGeo(new THREE.CylinderGeometry(0.155, 0.155, 0.32, 3)),
      crystalMat,
    );
    this.turretCrystalMesh.position.set(0, 0.25, 0);
    this.turretHeadGroup.add(this.turretCrystalMesh);

    const crystalCore = new THREE.Mesh(
      this.trackGeo(new THREE.OctahedronGeometry(0.075, 0)),
      this.trackMat(
        new THREE.MeshBasicMaterial({
          color: '#e0f7ff',
          transparent: true,
          opacity: 0.72,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        }),
      ),
    );
    crystalCore.position.set(0, 0.25, 0);
    this.turretHeadGroup.add(crystalCore);

    // Foreground Linear-Rail Spectral Photometer Detector Station at (+2.18, 0, 1.46)
    const detectorGroup = new THREE.Group();
    detectorGroup.position.set(DETECTOR_X + 0.06, 0, BEAM_Z);
    this.root.add(detectorGroup);

    const detFoot = new THREE.Mesh(
      this.trackGeo(new THREE.BoxGeometry(0.42, 0.09, 0.96)),
      shared.obsidianMat,
    );
    detFoot.position.set(-0.04, 0.09, 0);
    detFoot.castShadow = true;
    detectorGroup.add(detFoot);

    const detBody = new THREE.Mesh(
      this.trackGeo(new THREE.BoxGeometry(0.24, 0.62, 0.86)),
      shared.obsidianMat,
    );
    detBody.position.set(0.05, 0.46, 0);
    detBody.castShadow = true;
    detectorGroup.add(detBody);

    const detFrame = new THREE.Mesh(
      this.trackGeo(new THREE.BoxGeometry(0.06, 0.66, 0.90)),
      aluminumMat,
    );
    detFrame.position.set(-0.06, 0.46, 0);
    detectorGroup.add(detFrame);

    const detRecess = new THREE.Mesh(
      this.trackGeo(new THREE.PlaneGeometry(0.78, 0.52)),
      this.trackMat(new THREE.MeshStandardMaterial({ color: '#090d16', roughness: 0.8 })),
    );
    detRecess.rotation.y = -Math.PI / 2;
    detRecess.position.set(-0.092, 0.46, 0);
    detectorGroup.add(detRecess);

    // Twin Foreground Linear Rail Rods + Rotating Brass Lead-Screw across Spectrometer Front
    const foreRodGeo = this.trackGeo(new THREE.CylinderGeometry(0.012, 0.012, 0.86, 12));
    foreRodGeo.rotateX(Math.PI / 2);
    for (const ry of [0.165, 0.745]) {
      const fRod = new THREE.Mesh(foreRodGeo, aluminumMat);
      fRod.position.set(-0.155, ry, 0);
      detectorGroup.add(fRod);
    }

    this.foreLeadScrew = new THREE.Group();
    this.foreLeadScrew.position.set(-0.195, 0.155, 0);
    detectorGroup.add(this.foreLeadScrew);

    const foreScrewRod = new THREE.Mesh(
      this.trackGeo(new THREE.CylinderGeometry(0.011, 0.011, 0.86, 12)),
      shared.brassMat,
    );
    foreScrewRod.rotation.x = Math.PI / 2;
    this.foreLeadScrew.add(foreScrewRod);

    const foreScrewTab = new THREE.Mesh(
      this.trackGeo(new THREE.BoxGeometry(0.028, 0.008, 0.016)),
      darkAnodizedMat,
    );
    this.foreLeadScrew.add(foreScrewTab);

    // Gliding 5-Band Optical Photometer Sensor Carriage on Foreground Rail
    this.foreCarriageGroup = new THREE.Group();
    this.foreCarriageGroup.position.set(-0.155, 0.46, 0);
    detectorGroup.add(this.foreCarriageGroup);

    const foreSlideFrame = new THREE.Mesh(
      this.trackGeo(new THREE.BoxGeometry(0.068, 0.62, 0.092)),
      darkAnodizedMat,
    );
    this.foreCarriageGroup.add(foreSlideFrame);

    for (const by of [-0.295, 0.285]) {
      const collar = new THREE.Mesh(
        this.trackGeo(new THREE.BoxGeometry(0.082, 0.044, 0.115)),
        shared.brassMat,
      );
      collar.position.set(0, by, 0);
      this.foreCarriageGroup.add(collar);
    }

    this.foreApertureMat = this.trackMat(new THREE.MeshBasicMaterial({ color: '#34d399' }));
    const foreSlit = new THREE.Mesh(
      this.trackGeo(new THREE.PlaneGeometry(0.024, 0.40)),
      this.foreApertureMat,
    );
    foreSlit.rotation.y = -Math.PI / 2;
    foreSlit.position.set(-0.038, 0, 0);
    this.foreCarriageGroup.add(foreSlit);

    this.detectorApertureGlowMat = this.trackMat(
      new THREE.MeshBasicMaterial({
        color: '#38bdf8',
        transparent: true,
        opacity: 0.26,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
      }),
    );
    const detHaloBack = new THREE.Mesh(
      this.trackGeo(new THREE.PlaneGeometry(0.74, 0.48)),
      this.detectorApertureGlowMat,
    );
    detHaloBack.rotation.y = -Math.PI / 2;
    detHaloBack.position.set(-0.098, 0.46, 0);
    detectorGroup.add(detHaloBack);

    // Emerald Optical Coherence Crown Ring above Spectrometer Detector
    this.detectorCrownGroup = new THREE.Group();
    this.detectorCrownGroup.position.set(0.0, 0.92, 0);
    detectorGroup.add(this.detectorCrownGroup);

    this.detectorCrownMat = this.trackMat(
      new THREE.MeshBasicMaterial({
        color: '#34d399',
        transparent: true,
        opacity: 0.35,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
    );
    const crownTorus = new THREE.Mesh(
      this.trackGeo(new THREE.TorusGeometry(0.32, 0.018, 10, 36)),
      this.detectorCrownMat,
    );
    crownTorus.rotation.x = Math.PI / 2;
    this.detectorCrownGroup.add(crownTorus);

    const crownInner = new THREE.Mesh(
      this.trackGeo(new THREE.TorusGeometry(0.22, 0.010, 8, 28)),
      this.detectorCrownMat,
    );
    crownInner.rotation.x = Math.PI / 2;
    crownInner.position.y = 0.04;
    this.detectorCrownGroup.add(crownInner);

    // 5-Band Vibrant Rainbow Dispersion Rays + Detector Photodiodes + 5 Lock LEDs + Console Bars
    const rayCoreGeo = this.trackGeo(new THREE.CylinderGeometry(0.013, 0.013, 1.0, 8, 1, true));
    rayCoreGeo.rotateZ(Math.PI / 2);
    rayCoreGeo.translate(0.5, 0, 0);

    const raySheathGeo = this.trackGeo(new THREE.CylinderGeometry(0.032, 0.032, 1.0, 10, 1, true));
    raySheathGeo.rotateZ(Math.PI / 2);
    raySheathGeo.translate(0.5, 0, 0);

    const detBarGeo = this.trackGeo(new THREE.BoxGeometry(0.026, 0.38, 0.072));
    const foreLedGeo = this.trackGeo(new THREE.BoxGeometry(0.054, 0.032, 0.072));
    const consoleBarGeo = this.trackGeo(new THREE.BoxGeometry(0.062, 0.16, 0.018));

    for (let i = 0; i < SPECTRAL_BANDS_5.length; i++) {
      const band = SPECTRAL_BANDS_5[i];
      const pivot = new THREE.Group();
      pivot.position.set(BEAM_ORIGIN_X, BEAM_Y, BEAM_Z);
      this.root.add(pivot);

      const coreMat = this.trackMat(
        new THREE.MeshBasicMaterial({
          color: band.hex,
          transparent: true,
          opacity: 0.92,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        }),
      );
      const sheathMat = this.trackMat(
        new THREE.MeshBasicMaterial({
          color: band.hex,
          transparent: true,
          opacity: 0.42,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        }),
      );
      pivot.add(new THREE.Mesh(rayCoreGeo, coreMat));
      pivot.add(new THREE.Mesh(raySheathGeo, sheathMat));

      const pMat = this.trackMat(
        new THREE.MeshBasicMaterial({
          color: band.hex,
          transparent: true,
          opacity: 0.95,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        }),
      );
      const pMesh = new THREE.Mesh(pulseGeo, pMat);
      pMesh.scale.set(1.6, 0.72, 0.72);
      pivot.add(pMesh);

      const detBarMat = this.trackMat(
        new THREE.MeshBasicMaterial({
          color: band.hex,
        }),
      );
      const detBar = new THREE.Mesh(detBarGeo, detBarMat);
      detBar.position.set(-0.096, 0.46 + band.spreadNorm * 0.04, band.spreadNorm * 0.31);
      detectorGroup.add(detBar);

      // Top-mounted 5-Channel Wavelength Lock LED Strip on Foreground Spectrometer
      const foreLedMat = this.trackMat(
        new THREE.MeshBasicMaterial({
          color: band.hex,
        }),
      );
      const foreLed = new THREE.Mesh(foreLedGeo, foreLedMat);
      foreLed.position.set(-0.045, 0.805, band.spreadNorm * 0.31);
      detectorGroup.add(foreLed);

      // Matched Illuminated Console Spectral Analyzer Bar (on Rear-Left Telemetry Unit)
      const cBarMat = this.trackMat(
        new THREE.MeshBasicMaterial({
          color: band.hex,
        }),
      );
      const cBar = new THREE.Mesh(consoleBarGeo, cBarMat);
      cBar.position.set(band.spreadNorm * 0.18, 0.34, 0.058);
      cBar.rotation.x = -0.22;
      consoleGroup.add(cBar);

      this.spectralRays.push({
        bandIndex: i,
        spreadNorm: band.spreadNorm,
        pivot,
        coreMat,
        sheathMat,
        pulseMesh: pMesh,
        pulseMat: pMat,
        detectorBarMat: detBarMat,
        foreLedMat,
        consoleBarMesh: cBar,
        consoleBarMat: cBarMat,
        baseColor: new THREE.Color(band.hex),
        baseHex: band.hex,
      });
    }

    // =========================================================================
    // 4. CAUSTIC FOCAL HALO & COHERENCE CALIBRATION RINGS (Flush on Bench)
    // =========================================================================
    this.causticFocalGroup = new THREE.Group();
    this.causticFocalGroup.position.set(1.16, 0.020, BEAM_Z);
    this.root.add(this.causticFocalGroup);

    this.causticOuterRingMat = this.trackMat(
      new THREE.MeshBasicMaterial({
        color: '#f5a623',
        transparent: true,
        opacity: 0.55,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
      }),
    );
    const outerHalo = new THREE.Mesh(
      this.trackGeo(new THREE.RingGeometry(0.46, 0.54, 48)),
      this.causticOuterRingMat,
    );
    outerHalo.rotation.x = -Math.PI / 2;
    this.causticFocalGroup.add(outerHalo);

    this.causticInnerRingMat = this.trackMat(
      new THREE.MeshBasicMaterial({
        color: '#38bdf8',
        transparent: true,
        opacity: 0.45,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
      }),
    );
    const innerHalo = new THREE.Mesh(
      this.trackGeo(new THREE.RingGeometry(0.24, 0.30, 40)),
      this.causticInnerRingMat,
    );
    innerHalo.rotation.x = -Math.PI / 2;
    innerHalo.position.y = 0.004;
    this.causticFocalGroup.add(innerHalo);

    this.causticVernierMat = this.trackMat(
      new THREE.MeshBasicMaterial({
        color: '#34d399',
        transparent: true,
        opacity: 0.62,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
      }),
    );
    this.causticVernierRing = new THREE.Mesh(
      this.trackGeo(new THREE.RingGeometry(0.60, 0.64, 48, 1, 0, Math.PI * 1.45)),
      this.causticVernierMat,
    );
    this.causticVernierRing.rotation.x = -Math.PI / 2;
    this.causticVernierRing.position.y = 0.006;
    this.causticFocalGroup.add(this.causticVernierRing);

    this.benchCoherenceMat = this.trackMat(
      new THREE.MeshBasicMaterial({
        color: '#38bdf8',
        transparent: true,
        opacity: 0.38,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
      }),
    );
    this.benchCoherenceRing = new THREE.Mesh(
      this.trackGeo(new THREE.RingGeometry(0.82, 0.88, 56)),
      this.benchCoherenceMat,
    );
    this.benchCoherenceRing.rotation.x = -Math.PI / 2;
    this.benchCoherenceRing.position.set(0.78, 0.019, 0.56);
    this.root.add(this.benchCoherenceRing);

    // Apply initial pose cleanly for frame 0
    this.applyRigTransforms(0, initTargets, 0.5, 0);
  }

  public syncOpticsParams(params: LivingOpticsSyncParams): void {
    this.incidentDeg = Number.isFinite(params.incidentDeg)
      ? Math.max(10, Math.min(78, params.incidentDeg))
      : 48;
    this.prismApexDeg = Number.isFinite(params.prismApexDeg)
      ? Math.max(25, Math.min(75, params.prismApexDeg))
      : 60;
    this.dispersionSpreadNorm = Number.isFinite(params.dispersionSpreadNorm)
      ? Math.max(0.15, Math.min(1.0, params.dispersionSpreadNorm))
      : 0.48;
    this.tirRatio = Number.isFinite(params.tirRatio)
      ? Math.max(0, Math.min(1, params.tirRatio))
      : 0;
  }

  public setPhase(phaseId: OpticsActivityPhaseId, snapImmediately = false): void {
    this.activePhase = phaseId;
    this.phaseElapsedSec = 0;
    if (snapImmediately) {
      const targets = getOpticsPhaseSpec(phaseId).targets;
      this.smoothed = { ...targets };
      this.applyRigTransforms(0, targets, 0.72, 0.35);
    }
  }

  public getActivePhase(): OpticsActivityPhaseId {
    return this.activePhase;
  }

  public getCausticBoostFactor(): number {
    return 1.0 + this.smoothed.causticFocus * 0.42;
  }

  public getCoherenceLockFactor(): number {
    return this.smoothed.coherenceLock;
  }

  /**
   * Subtle physical rotary micro-index offset for the BK7 glass prism & brass dial,
   * synchronized with both the incident angle and active Living Lab phase while
   * keeping entry/exit optical faces locked cleanly to the Cauchy beam bundle.
   */
  public getGoniometerMicroIndexRad(): number {
    const incidentNorm = (this.incidentDeg - 48) / 30;
    return this.smoothed.goniometerIndexRad * 0.065 + incidentNorm * 0.032;
  }

  public getCarriageNormalizedPos(): number {
    return this.currentCarriageNorm;
  }

  public update(dt: number, elapsedSec: number): void {
    const safeDt = Number.isFinite(dt) && dt > 0 ? Math.min(0.05, dt) : 0;
    this.phaseElapsedSec += safeDt;

    const frame = evaluateOpticsChoreography(this.activePhase, this.phaseElapsedSec, elapsedSec);
    const t = frame.targets;
    const dampSpeed = 7.8;

    this.smoothed.turretAngleRad = dampValue(this.smoothed.turretAngleRad, t.turretAngleRad, dampSpeed, safeDt);
    this.smoothed.goniometerIndexRad = dampValue(
      this.smoothed.goniometerIndexRad,
      t.goniometerIndexRad,
      dampSpeed,
      safeDt,
    );
    this.smoothed.armYawOffsetRad = dampValue(this.smoothed.armYawOffsetRad, t.armYawOffsetRad, dampSpeed, safeDt);
    this.smoothed.armPitchOffsetRad = dampValue(
      this.smoothed.armPitchOffsetRad,
      t.armPitchOffsetRad,
      dampSpeed,
      safeDt,
    );
    this.smoothed.carriageScanPos = dampValue(this.smoothed.carriageScanPos, t.carriageScanPos, dampSpeed, safeDt);
    this.smoothed.carriageScanSpeed = dampValue(
      this.smoothed.carriageScanSpeed,
      t.carriageScanSpeed,
      dampSpeed,
      safeDt,
    );
    this.smoothed.beamIntensity = dampValue(this.smoothed.beamIntensity, t.beamIntensity, dampSpeed, safeDt);
    this.smoothed.rainbowSpread = dampValue(this.smoothed.rainbowSpread, t.rainbowSpread, dampSpeed, safeDt);
    this.smoothed.rainbowOpacity = dampValue(this.smoothed.rainbowOpacity, t.rainbowOpacity, dampSpeed, safeDt);
    this.smoothed.causticFocus = dampValue(this.smoothed.causticFocus, t.causticFocus, dampSpeed, safeDt);
    this.smoothed.coherenceLock = dampValue(this.smoothed.coherenceLock, t.coherenceLock, dampSpeed, safeDt);
    this.smoothed.micrometerSpinRate = dampValue(
      this.smoothed.micrometerSpinRate,
      t.micrometerSpinRate,
      dampSpeed,
      safeDt,
    );
    this.smoothed.pilotBeamOpacity = dampValue(
      this.smoothed.pilotBeamOpacity,
      t.pilotBeamOpacity,
      dampSpeed,
      safeDt,
    );

    this.micrometerAngle += safeDt * this.smoothed.micrometerSpinRate;
    this.carriageSweepPhase += safeDt * this.smoothed.carriageScanSpeed;
    this.leadScrewAngle += safeDt * (1.8 + this.smoothed.carriageScanSpeed * 4.5);

    this.applyRigTransforms(
      elapsedSec,
      this.smoothed,
      frame.pulseWave,
      frame.photonFlowOffset,
    );
  }

  private applyRigTransforms(
    elapsedSec: number,
    s: OpticsChoreographyTargets,
    pulseWave: number,
    photonFlow: number,
  ): void {
    // Phase accent color
    this.scratchColorA.copy(this.colorAmber);
    if (this.activePhase === 'prism_split') this.scratchColorA.copy(this.colorCyan);
    else if (this.activePhase === 'caustic_focus') this.scratchColorA.copy(this.colorViolet);
    else if (this.activePhase === 'spectral_lock') this.scratchColorA.copy(this.colorEmerald);

    const incidentNorm = (this.incidentDeg - 48) / 30; // ~ -1.26 .. +1.0
    const apexNorm = (this.prismApexDeg - 60) / 15;

    // 1A. Motorized Rotary Goniometer Stage & Worm-Gear Stepper Drive
    const gonioAngle =
      s.goniometerIndexRad + incidentNorm * 0.52 + apexNorm * 0.14 + Math.sin(elapsedSec * 0.85) * 0.025;
    this.goniometerRotaryGroup.rotation.y = gonioAngle;
    this.goniometerRingMat.color.copy(this.scratchColorA);
    this.goniometerRingMat.opacity = 0.40 + pulseWave * 0.28 + s.coherenceLock * 0.22;

    this.wormDriveGroup.rotation.x = this.micrometerAngle * 2.4 + gonioAngle * 6.0;
    this.wormLedMat.color.copy(this.scratchColorA);

    // 1B. Articulated 3-Axis Brass/Black-Anodized Micrometer Alignment Arm
    const armSweep = Math.sin(elapsedSec * 1.15) * 0.032;
    this.armYawGroup.rotation.y =
      ARM_BASE_YAW_RAD + s.armYawOffsetRad + incidentNorm * 0.22 + armSweep;

    const lowerPitch = 1.12 + s.armPitchOffsetRad * 0.52 + Math.sin(elapsedSec * 0.9) * 0.018;
    const elbowPitch = -1.02 + s.armPitchOffsetRad * 0.45 - Math.sin(elapsedSec * 0.9) * 0.014;
    this.armLowerGroup.rotation.z = lowerPitch;
    this.armElbowGroup.rotation.z = elbowPitch;
    // Stabilize wrist optical head pointing gently down toward the BK7 prism optical center
    this.armWristGroup.rotation.z = -(lowerPitch + elbowPitch) - 0.18 + Math.sin(elapsedSec * 1.6) * 0.015;

    this.armLeadScrew.rotation.x = this.micrometerAngle * 1.8;
    this.micrometerDrum.rotation.z = this.micrometerAngle;
    this.armStatusLedMat.color.copy(this.scratchColorA);
    this.armBaseHaloMat.color.copy(this.scratchColorA);
    this.armBaseHaloMat.opacity = 0.42 + pulseWave * 0.28 + s.coherenceLock * 0.22;

    this.pilotBeamMat.color.copy(this.scratchColorA);
    this.pilotBeamMat.opacity = (0.14 + s.pilotBeamOpacity * 0.38) * (0.86 + 0.14 * pulseWave);
    this.pilotBeamCoreMat.opacity = (0.28 + s.pilotBeamOpacity * 0.64) * (0.9 + 0.1 * pulseWave);

    // 2A. Rail-Mounted 7-Band Spectral Photometer Detector Carriage
    // Glides smoothly across the rainbow exit plane; locks to emerald center on Spectral Lock
    const scanAmp =
      (1.0 - s.coherenceLock * 0.82) *
      (0.28 + 0.66 * Math.max(this.dispersionSpreadNorm, s.rainbowSpread));
    const rawCarriageNorm =
      s.carriageScanPos * (1.0 - s.coherenceLock * 0.85) +
      Math.sin(this.carriageSweepPhase) * scanAmp;
    this.currentCarriageNorm = Math.max(-0.96, Math.min(0.96, rawCarriageNorm));

    // Local rail center is z = -0.04, safe glide span +-0.38m along frosted exit plane
    this.mainCarriageGroup.position.z = -0.04 + this.currentCarriageNorm * 0.36;
    this.mainLeadScrew.rotation.z = this.leadScrewAngle;
    this.mainStepperLedMat.color.copy(this.scratchColorA);

    // Evaluate live intercepted wavelength color & drive all 7 Wavelength Lock LEDs!
    let closestDist = 999;
    this.scratchColorC.copy(this.colorEmerald);
    for (let i = 0; i < this.mainLeds.length; i++) {
      const led = this.mainLeds[i];
      const dist = Math.abs(led.bandPos - this.currentCarriageNorm);
      if (dist < closestDist) {
        closestDist = dist;
        this.scratchColorC.copy(led.color);
      }
      const proximity = Math.max(0, 1.0 - dist / 0.46);
      const activeMix = Math.min(1, 0.34 + proximity * 0.66 + s.coherenceLock * 0.66);
      led.mat.color.copy(this.colorDarkLed).lerp(led.color, activeMix);
    }

    // If TIR is active or Spectral Lock is engaged, blend aperture indicator smoothly
    this.scratchColorB.copy(this.scratchColorC).lerp(this.colorEmerald, s.coherenceLock * 0.75);
    if (this.tirRatio > 0.35) {
      this.scratchColorB.lerp(this.colorAmber, 0.45);
    }
    this.mainApertureMat.color.copy(this.scratchColorB);
    this.mainCursorBeamMat.color.copy(this.scratchColorB);
    this.mainCursorBeamMat.opacity = 0.42 + s.rainbowOpacity * 0.38 + pulseWave * 0.14;

    // 3. Rear-Left Benchtop Telemetry Console Status Bar
    this.consoleStatusMat.color.copy(this.scratchColorA);

    // 2B. Foreground Motorized Robotic Beam-Splitter Turret & Crystal Prism
    const turretAngle = s.turretAngleRad + incidentNorm * 0.34 + Math.sin(elapsedSec * 1.2) * 0.025;
    this.turretHeadGroup.rotation.y = turretAngle;
    this.turretCrystalMesh.rotation.y = turretAngle * 0.55 + elapsedSec * 0.18;
    this.turretRingMat.color.copy(this.scratchColorA);
    this.turretRingMat.opacity = 0.52 + pulseWave * 0.38;

    // Foreground Coherent Ruby/White Input Beam + gliding photon pulses
    const beamGain = s.beamIntensity * (0.90 + 0.10 * pulseWave);
    this.inputBeamCoreMat.opacity = 0.84 * beamGain;
    this.inputBeamSheathMat.opacity = 0.46 * beamGain;
    this.inputPulseMat.opacity = 0.85 * beamGain;
    const inputLen = BEAM_ORIGIN_X - -1.00;
    for (let i = 0; i < this.inputPulseMeshes.length; i++) {
      const frac = (photonFlow + i / this.inputPulseMeshes.length) % 1;
      this.inputPulseMeshes[i].position.x = -1.00 + frac * inputLen;
    }

    // Foreground Gliding 5-Band Photometer Sensor Carriage (phase-shifted slightly for rich organic motion)
    const foreCarriageNorm = Math.max(
      -0.95,
      Math.min(0.95, Math.sin(this.carriageSweepPhase * 1.1 + 0.9) * scanAmp),
    );
    this.foreCarriageGroup.position.z = foreCarriageNorm * 0.31;
    this.foreLeadScrew.rotation.z = -this.leadScrewAngle * 0.85;

    // 5-Band Rainbow Dispersion Rays + Detector Photodiodes + 5 Wavelength Lock LEDs + Console Bars
    const effectiveSpread = Math.min(1.0, s.rainbowSpread * (0.78 + 0.32 * this.dispersionSpreadNorm));
    const maxFanZ = 0.36 * (0.04 + 0.96 * effectiveSpread);
    const maxFanY = 0.065 * (0.06 + 0.94 * effectiveSpread);
    let foreClosestDist = 999;
    this.scratchColorC.copy(this.colorEmerald);

    for (let i = 0; i < this.spectralRays.length; i++) {
      const ray = this.spectralRays[i];
      const dz = ray.spreadNorm * maxFanZ;
      const dy = ray.spreadNorm * maxFanY;
      const length = Math.hypot(BEAM_SPAN_X, dz, dy);

      ray.pivot.rotation.y = -Math.atan2(dz, BEAM_SPAN_X);
      ray.pivot.rotation.z = Math.atan2(dy, Math.hypot(BEAM_SPAN_X, dz));
      ray.pivot.scale.set(length, 1, 1);

      const bandPulse = 0.84 + 0.16 * Math.sin(elapsedSec * 4.2 + i * 1.1);
      ray.coreMat.opacity = Math.min(0.98, s.rainbowOpacity * 0.94 * bandPulse);
      ray.sheathMat.opacity = Math.min(0.68, s.rainbowOpacity * 0.44 * bandPulse);

      const pFrac = (photonFlow * 1.25 + i * 0.19) % 1;
      ray.pulseMesh.position.set(pFrac, 0, 0);
      ray.pulseMat.opacity = Math.min(0.98, s.rainbowOpacity * 0.96);

      const foreDist = Math.abs(ray.spreadNorm - foreCarriageNorm);
      if (foreDist < foreClosestDist) {
        foreClosestDist = foreDist;
        this.scratchColorC.setHex(ray.baseHex);
      }
      const foreProximity = Math.max(0, 1.0 - foreDist / 0.55);

      const detMix = Math.min(1, 0.36 + s.rainbowOpacity * 0.45 * bandPulse + foreProximity * 0.42 + s.coherenceLock * 0.32);
      ray.detectorBarMat.color.copy(this.colorDarkLed).lerp(ray.baseColor, detMix);

      const ledMix = Math.min(1, 0.32 + foreProximity * 0.68 + s.coherenceLock * 0.68);
      ray.foreLedMat.color.copy(this.colorDarkLed).lerp(ray.baseColor, ledMix);

      const barH =
        0.32 +
        0.68 *
          (0.28 +
            0.58 * s.rainbowOpacity * (0.65 + 0.35 * Math.sin(elapsedSec * 3.2 + i * 1.3)));
      ray.consoleBarMesh.scale.y = barH;
      ray.consoleBarMat.color
        .copy(this.colorDarkLed)
        .lerp(ray.baseColor, Math.min(1, 0.55 + s.rainbowOpacity * 0.45));
    }

    this.foreApertureMat.color.copy(this.scratchColorC).lerp(this.colorEmerald, s.coherenceLock * 0.7);

    // Spectrometer Coherence Crown Halo + Detector Glow
    this.detectorCrownGroup.rotation.y = elapsedSec * (0.45 + s.coherenceLock * 0.85);
    const crownScale = 0.88 + s.coherenceLock * 0.24 + pulseWave * 0.05;
    this.detectorCrownGroup.scale.set(crownScale, 1, crownScale);
    this.scratchColorB.copy(this.scratchColorA).lerp(this.colorEmerald, s.coherenceLock);
    this.detectorCrownMat.color.copy(this.scratchColorB);
    this.detectorCrownMat.opacity = 0.28 + s.coherenceLock * 0.68 + pulseWave * 0.08;
    this.detectorApertureGlowMat.color.copy(this.scratchColorB);
    this.detectorApertureGlowMat.opacity = 0.16 + s.rainbowOpacity * 0.22 + s.coherenceLock * 0.22;

    // 4. Caustic Focal Halo & Bench Coherence Calibration Rings
    const focalContract = 1.18 - s.causticFocus * 0.32 + Math.sin(elapsedSec * 2.8) * 0.04;
    this.causticFocalGroup.scale.set(focalContract, 1, focalContract);
    this.causticVernierRing.rotation.z = elapsedSec * (0.55 + s.causticFocus * 0.65);

    this.causticOuterRingMat.color
      .copy(this.colorAmber)
      .lerp(this.colorViolet, s.causticFocus * 0.45)
      .lerp(this.colorEmerald, s.coherenceLock);
    this.causticOuterRingMat.opacity = 0.26 + s.causticFocus * 0.54 + s.coherenceLock * 0.22;

    this.causticInnerRingMat.color
      .copy(this.colorCyan)
      .lerp(this.colorEmerald, s.coherenceLock);
    this.causticInnerRingMat.opacity = 0.24 + s.causticFocus * 0.58 + pulseWave * 0.14;

    this.causticVernierMat.color.copy(this.scratchColorB);
    this.causticVernierMat.opacity = 0.30 + s.causticFocus * 0.32 + s.coherenceLock * 0.38;

    const benchRingScale = 0.94 + s.causticFocus * 0.14 + pulseWave * 0.04;
    this.benchCoherenceRing.scale.set(benchRingScale, benchRingScale, 1);
    this.benchCoherenceMat.color.copy(this.scratchColorB);
    this.benchCoherenceMat.opacity = 0.20 + s.causticFocus * 0.36 + s.coherenceLock * 0.38;
  }

  private trackGeo<T extends THREE.BufferGeometry>(geo: T): T {
    this.ownedGeometries.push(geo);
    return geo;
  }

  private trackMat<T extends THREE.Material>(mat: T): T {
    this.ownedMaterials.push(mat);
    return mat;
  }

  public dispose(): void {
    for (const geo of this.ownedGeometries) {
      geo.dispose();
    }
    this.ownedGeometries.length = 0;
    for (const mat of this.ownedMaterials) {
      mat.dispose();
    }
    this.ownedMaterials.length = 0;
  }
}
