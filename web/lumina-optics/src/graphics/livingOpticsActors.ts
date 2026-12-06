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

interface SpectralRayRig {
  readonly bandIndex: number;
  readonly spreadNorm: number; // -1..+1
  readonly pivot: THREE.Group;
  readonly coreMat: THREE.MeshBasicMaterial;
  readonly sheathMat: THREE.MeshBasicMaterial;
  readonly pulseMesh: THREE.Mesh;
  readonly pulseMat: THREE.MeshBasicMaterial;
  readonly detectorBarMat: THREE.MeshStandardMaterial;
  readonly consoleBarMesh: THREE.Mesh;
  readonly consoleBarMat: THREE.MeshStandardMaterial;
  readonly baseHex: number;
}

const SPECTRAL_BANDS_5: ReadonlyArray<{ readonly hex: number; readonly spreadNorm: number }> = [
  { hex: 0xff3b5c, spreadNorm: -1.0 }, // 660nm Red
  { hex: 0xf5a623, spreadNorm: -0.5 }, // 595nm Amber
  { hex: 0x34d399, spreadNorm: 0.0 },  // 530nm Emerald
  { hex: 0x38bdf8, spreadNorm: 0.5 },  // 480nm Cyan
  { hex: 0xa855f7, spreadNorm: 1.0 },  // 425nm Violet
];

const BEAM_ORIGIN_X = 0.20;
const BEAM_Y = 0.46;
const BEAM_Z = 1.46;
const DETECTOR_X = 2.12;
const BEAM_SPAN_X = DETECTOR_X - BEAM_ORIGIN_X;

export class LivingOpticsWorld {
  public readonly root: THREE.Group;

  // Physicist articulated joints
  private readonly physicistRoot: THREE.Group;
  private readonly torsoGroup: THREE.Group;
  private readonly headGroup: THREE.Group;
  private readonly leftArmGroup: THREE.Group;
  private readonly leftForearmGroup: THREE.Group;
  private readonly rightArmGroup: THREE.Group;
  private readonly rightForearmGroup: THREE.Group;
  private readonly tabletScreenMat: THREE.MeshStandardMaterial;

  // Bench console + brass micrometer lens mount
  private readonly micrometerDrum: THREE.Group;
  private readonly consoleStatusMat: THREE.MeshBasicMaterial;
  private readonly pilotBeamMat: THREE.MeshBasicMaterial;
  private readonly pilotBeamCoreMat: THREE.MeshBasicMaterial;

  // Multi-wavelength dispersion laser + robotic turret + spectrometer
  private readonly turretHeadGroup: THREE.Group;
  private readonly turretCrystalMesh: THREE.Mesh;
  private readonly turretRingMat: THREE.MeshBasicMaterial;
  private readonly inputBeamCoreMat: THREE.MeshBasicMaterial;
  private readonly inputBeamSheathMat: THREE.MeshBasicMaterial;
  private readonly inputPulseMeshes: THREE.Mesh[] = [];
  private readonly inputPulseMat: THREE.MeshBasicMaterial;
  private readonly spectralRays: SpectralRayRig[] = [];
  private readonly detectorCrownGroup: THREE.Group;
  private readonly detectorCrownMat: THREE.MeshBasicMaterial;
  private readonly detectorApertureGlowMat: THREE.MeshBasicMaterial;

  // Caustic focal halo & coherence calibration rings
  private readonly causticFocalGroup: THREE.Group;
  private readonly causticOuterRingMat: THREE.MeshBasicMaterial;
  private readonly causticInnerRingMat: THREE.MeshBasicMaterial;
  private readonly causticVernierRing: THREE.Mesh;
  private readonly causticVernierMat: THREE.MeshBasicMaterial;
  private readonly benchCoherenceRing: THREE.Mesh;
  private readonly benchCoherenceMat: THREE.MeshBasicMaterial;

  // Owned disposable resources (disposed cleanly if dispose() is invoked directly)
  private readonly ownedGeometries: THREE.BufferGeometry[] = [];
  private readonly ownedMaterials: THREE.Material[] = [];

  // Smooth damped animation state (zero per-frame allocations!)
  private activePhase: OpticsActivityPhaseId = 'laser_align';
  private phaseElapsedSec = 0;
  private smoothed: {
    turretAngleRad: number;
    beamIntensity: number;
    rainbowSpread: number;
    rainbowOpacity: number;
    causticFocus: number;
    coherenceLock: number;
    micrometerSpinRate: number;
    tabletInspect: number;
    signOffLift: number;
    pilotBeamOpacity: number;
    headYawRad: number;
    headPitchRad: number;
  };
  private micrometerAngle = 0;

  // Pre-allocated scratch colors (zero allocations inside update!)
  private readonly colorAmber = new THREE.Color(0xf5a623);
  private readonly colorCyan = new THREE.Color(0x38bdf8);
  private readonly colorViolet = new THREE.Color(0xc084fc);
  private readonly colorEmerald = new THREE.Color(0x34d399);
  private readonly scratchColorA = new THREE.Color();
  private readonly scratchColorB = new THREE.Color();

  public constructor(shared: LivingOpticsSharedMaterials) {
    this.root = new THREE.Group();
    this.root.name = 'LivingOpticsWorld';

    const initTargets = getOpticsPhaseSpec('laser_align').targets;
    this.smoothed = { ...initTargets };

    // Shared custom sculpted PBR materials (zero PointLights!)
    const aluminumMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: '#c8d4e3',
        roughness: 0.28,
        metalness: 0.88,
      }),
    );
    const labCoatMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: '#eef3fb',
        roughness: 0.56,
        metalness: 0.04,
        emissive: '#141c2a',
        emissiveIntensity: 0.45,
      }),
    );
    const turtleneckMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: '#171d29',
        roughness: 0.72,
        metalness: 0.08,
      }),
    );
    const trousersMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: '#1c2331',
        roughness: 0.78,
        metalness: 0.06,
      }),
    );
    const shoeMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: '#10141d',
        roughness: 0.45,
        metalness: 0.2,
      }),
    );
    const skinMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: '#ebbfa2',
        roughness: 0.54,
        metalness: 0.02,
        emissive: '#281810',
        emissiveIntensity: 0.38,
      }),
    );
    const hairMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: '#231a16',
        roughness: 0.66,
        metalness: 0.06,
      }),
    );
    const scleraMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: '#f8fafc',
        roughness: 0.25,
        metalness: 0.0,
        emissive: '#475569',
        emissiveIntensity: 0.55,
      }),
    );
    const irisMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: '#1a2b3e',
        roughness: 0.22,
        metalness: 0.05,
      }),
    );
    const pupilMat = this.trackMat(
      new THREE.MeshBasicMaterial({
        color: '#06090f',
      }),
    );
    const catchlightMat = this.trackMat(
      new THREE.MeshBasicMaterial({
        color: '#ffffff',
      }),
    );
    const smileMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: '#be645c',
        roughness: 0.48,
        metalness: 0.02,
        emissive: '#381514',
        emissiveIntensity: 0.35,
      }),
    );
    const cheekMat = this.trackMat(
      new THREE.MeshBasicMaterial({
        color: '#ea8d82',
        transparent: true,
        opacity: 0.22,
        depthWrite: false,
      }),
    );
    const safetyLensMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: '#f5a623',
        emissive: '#f5a623',
        emissiveIntensity: 0.18,
        roughness: 0.12,
        metalness: 0.12,
        transparent: true,
        opacity: 0.22,
        depthWrite: false,
        side: THREE.DoubleSide,
      }),
    );
    const safetyRimMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: '#f5a623',
        roughness: 0.32,
        metalness: 0.78,
        emissive: '#6e4308',
        emissiveIntensity: 0.4,
      }),
    );
    const crystalMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: '#d8f4ff',
        emissive: '#38bdf8',
        emissiveIntensity: 0.42,
        roughness: 0.08,
        metalness: 0.12,
        transparent: true,
        opacity: 0.76,
      }),
    );
    const badgeCyanMat = this.trackMat(
      new THREE.MeshBasicMaterial({
        color: '#38bdf8',
      }),
    );

    // =========================================================================
    // 1. CHIEF OPTICAL PHYSICIST + ILLUMINATED SPECTRAL CONSOLE + MICROMETER
    // Standing in the clear spotlight window between ColorChecker & Titanium Ring
    // facing +0.44 rad across the Zeiss optical bench and hero camera!
    // =========================================================================
    this.physicistRoot = new THREE.Group();
    this.physicistRoot.position.set(-2.72, -1.74, -2.52);
    this.physicistRoot.rotation.y = 0.44;
    this.root.add(this.physicistRoot);

    // Lower body (floor y=0 local -> waist y=1.74 local = breadboard flush y=0 world)
    for (const side of [-1, 1]) {
      const shoe = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(0.15, 0.11, 0.28)), shoeMat);
      shoe.position.set(side * 0.135, 0.055, 0.05);
      this.physicistRoot.add(shoe);

      const lowerLeg = new THREE.Mesh(
        this.trackGeo(new THREE.CylinderGeometry(0.080, 0.068, 0.78, 16)),
        trousersMat,
      );
      lowerLeg.position.set(side * 0.135, 0.49, 0);
      this.physicistRoot.add(lowerLeg);

      const upperLeg = new THREE.Mesh(
        this.trackGeo(new THREE.CylinderGeometry(0.102, 0.082, 0.84, 16)),
        trousersMat,
      );
      upperLeg.position.set(side * 0.135, 1.28, 0);
      this.physicistRoot.add(upperLeg);
    }

    const pelvis = new THREE.Mesh(
      this.trackGeo(new THREE.CylinderGeometry(0.21, 0.22, 0.24, 20)),
      trousersMat,
    );
    pelvis.scale.set(1.10, 1, 0.76);
    pelvis.position.set(0, 1.66, 0);
    this.physicistRoot.add(pelvis);

    // Upper body torsoGroup pivots at waist (y = 1.76 local -> +0.02 world)
    this.torsoGroup = new THREE.Group();
    this.torsoGroup.position.set(0, 1.76, 0);
    this.physicistRoot.add(this.torsoGroup);

    // Inner Obsidian Turtleneck (clearly visible in the crisp V-front of the open lab coat!)
    const innerChest = new THREE.Mesh(
      this.trackGeo(new THREE.CylinderGeometry(0.215, 0.178, 0.94, 22)),
      turtleneckMat,
    );
    innerChest.scale.set(1.12, 1, 0.74);
    innerChest.position.set(0, 0.48, 0.025);
    innerChest.castShadow = true;
    this.torsoGroup.add(innerChest);

    const turtleneckFrontPlacket = new THREE.Mesh(
      this.trackGeo(new THREE.BoxGeometry(0.165, 0.84, 0.08)),
      turtleneckMat,
    );
    turtleneckFrontPlacket.position.set(0, 0.50, 0.145);
    this.torsoGroup.add(turtleneckFrontPlacket);

    const turtleneckCollar = new THREE.Mesh(
      this.trackGeo(new THREE.CylinderGeometry(0.098, 0.118, 0.16, 20)),
      turtleneckMat,
    );
    turtleneckCollar.position.set(0, 1.00, 0.015);
    this.torsoGroup.add(turtleneckCollar);

    // Tailored Crisp White Optical-Lab Coat (sleek open-front V over obsidian turtleneck!)
    const coatBack = new THREE.Mesh(
      this.trackGeo(new THREE.CylinderGeometry(0.242, 0.215, 0.94, 24, 1, false, Math.PI * 0.28, Math.PI * 1.44)),
      labCoatMat,
    );
    coatBack.scale.set(1.16, 1, 0.80);
    coatBack.rotation.y = Math.PI;
    coatBack.position.set(0, 0.47, -0.008);
    coatBack.castShadow = true;
    this.torsoGroup.add(coatBack);

    // Smooth contoured shoulder yoke blending torso into sleeves naturally
    const shoulderYoke = new THREE.Mesh(
      this.trackGeo(new THREE.CylinderGeometry(0.115, 0.115, 0.50, 18)),
      labCoatMat,
    );
    shoulderYoke.rotation.z = Math.PI / 2;
    shoulderYoke.scale.set(0.85, 1.0, 0.82);
    shoulderYoke.position.set(0, 0.86, 0.0);
    this.torsoGroup.add(shoulderYoke);

    // Lower lab coat skirt panels extending neatly below waist
    const coatSkirt = new THREE.Mesh(
      this.trackGeo(new THREE.CylinderGeometry(0.22, 0.27, 0.54, 24, 1, false, Math.PI * 0.24, Math.PI * 1.52)),
      labCoatMat,
    );
    coatSkirt.scale.set(1.16, 1, 0.82);
    coatSkirt.rotation.y = Math.PI;
    coatSkirt.position.set(0, -0.25, -0.008);
    this.torsoGroup.add(coatSkirt);

    // Tailored front left & right coat panels leaving a bold dark obsidian turtleneck V-inset
    for (const side of [-1, 1]) {
      const frontPanel = new THREE.Mesh(
        this.trackGeo(new THREE.BoxGeometry(0.135, 0.92, 0.13)),
        labCoatMat,
      );
      frontPanel.position.set(side * 0.175, 0.45, 0.102);
      frontPanel.rotation.y = -side * 0.18;
      frontPanel.castShadow = true;
      this.torsoGroup.add(frontPanel);

      const lapel = new THREE.Mesh(
        this.trackGeo(new THREE.BoxGeometry(0.068, 0.36, 0.028)),
        labCoatMat,
      );
      lapel.position.set(side * 0.135, 0.77, 0.178);
      lapel.rotation.z = side * 0.26;
      lapel.rotation.y = -side * 0.20;
      this.torsoGroup.add(lapel);

      const shoulderCap = new THREE.Mesh(
        this.trackGeo(new THREE.SphereGeometry(0.108, 16, 12)),
        labCoatMat,
      );
      shoulderCap.scale.set(1.05, 0.92, 0.92);
      shoulderCap.position.set(side * 0.268, 0.85, 0.0);
      this.torsoGroup.add(shoulderCap);
    }

    // Lab Coat Collar around neck back/sides
    const coatCollar = new THREE.Mesh(
      this.trackGeo(new THREE.TorusGeometry(0.128, 0.026, 10, 22, Math.PI * 1.32)),
      labCoatMat,
    );
    coatCollar.rotation.x = Math.PI / 2;
    coatCollar.rotation.z = -Math.PI * 0.16;
    coatCollar.position.set(0, 0.94, -0.005);
    this.torsoGroup.add(coatCollar);

    // Photonics Chief ID Badge on Left Chest (+X in local coords)
    const idCard = new THREE.Mesh(
      this.trackGeo(new THREE.BoxGeometry(0.088, 0.118, 0.014)),
      shared.obsidianMat,
    );
    idCard.position.set(0.175, 0.63, 0.175);
    this.torsoGroup.add(idCard);

    const idStripe = new THREE.Mesh(
      this.trackGeo(new THREE.BoxGeometry(0.072, 0.028, 0.018)),
      badgeCyanMat,
    );
    idStripe.position.set(0.175, 0.66, 0.178);
    this.torsoGroup.add(idStripe);

    const idClip = new THREE.Mesh(
      this.trackGeo(new THREE.BoxGeometry(0.028, 0.026, 0.02)),
      shared.brassMat,
    );
    idClip.position.set(0.175, 0.70, 0.175);
    this.torsoGroup.add(idClip);

    // Neck + Sculpted Expressive Head (pivot at y = 1.12 above waist -> head center world y = 1.40)
    const neck = new THREE.Mesh(
      this.trackGeo(new THREE.CylinderGeometry(0.088, 0.098, 0.22, 18)),
      skinMat,
    );
    neck.position.set(0, 1.11, 0.01);
    this.torsoGroup.add(neck);

    this.headGroup = new THREE.Group();
    this.headGroup.position.set(0, 1.16, 0.01);
    this.torsoGroup.add(this.headGroup);

    // Main sculpted head oval (center at local y = 0.24 -> world y = 1.40)
    const headPivot = new THREE.Group();
    headPivot.position.set(0, 0.24, 0);
    this.headGroup.add(headPivot);

    const skull = new THREE.Mesh(
      this.trackGeo(new THREE.SphereGeometry(0.242, 28, 22)),
      skinMat,
    );
    skull.scale.set(0.94, 1.07, 0.96);
    skull.castShadow = true;
    headPivot.add(skull);

    // Soft sculpted chin taper
    const chin = new THREE.Mesh(
      this.trackGeo(new THREE.SphereGeometry(0.115, 16, 12)),
      skinMat,
    );
    chin.scale.set(1.08, 0.85, 0.92);
    chin.position.set(0, -0.145, 0.092);
    headPivot.add(chin);

    // Ears
    for (const side of [-1, 1]) {
      const ear = new THREE.Mesh(
        this.trackGeo(new THREE.SphereGeometry(0.046, 12, 10)),
        skinMat,
      );
      ear.scale.set(0.55, 1.25, 0.85);
      ear.position.set(side * 0.226, 0.005, -0.015);
      headPivot.add(ear);
    }

    // Sculpted Nose
    const nose = new THREE.Mesh(
      this.trackGeo(new THREE.SphereGeometry(0.024, 12, 10)),
      skinMat,
    );
    nose.scale.set(0.86, 1.32, 1.08);
    nose.position.set(0, -0.014, 0.232);
    headPivot.add(nose);

    // Expressive 3D Eyes: bright sclera + rich dark iris + pupil + bright white catchlight!
    for (const side of [-1, 1]) {
      const eyeX = side * 0.082;
      const sclera = new THREE.Mesh(
        this.trackGeo(new THREE.SphereGeometry(0.041, 16, 14)),
        scleraMat,
      );
      sclera.scale.set(1.12, 0.92, 0.62);
      sclera.position.set(eyeX, 0.032, 0.204);
      headPivot.add(sclera);

      const iris = new THREE.Mesh(
        this.trackGeo(new THREE.SphereGeometry(0.025, 14, 12)),
        irisMat,
      );
      iris.scale.set(1.0, 1.0, 0.55);
      iris.position.set(eyeX, 0.032, 0.222);
      headPivot.add(iris);

      const pupil = new THREE.Mesh(
        this.trackGeo(new THREE.SphereGeometry(0.013, 12, 10)),
        pupilMat,
      );
      pupil.scale.set(1.0, 1.0, 0.55);
      pupil.position.set(eyeX, 0.032, 0.232);
      headPivot.add(pupil);

      const catchlight = new THREE.Mesh(
        this.trackGeo(new THREE.SphereGeometry(0.0082, 10, 8)),
        catchlightMat,
      );
      catchlight.position.set(eyeX + 0.010, 0.042, 0.239);
      headPivot.add(catchlight);

      // Arched Eyebrows cleanly above each eye
      const brow = new THREE.Mesh(
        this.trackGeo(new THREE.TorusGeometry(0.048, 0.0095, 8, 16, Math.PI * 0.72)),
        hairMat,
      );
      brow.position.set(eyeX, 0.064, 0.214);
      brow.rotation.z = Math.PI * 0.14 - side * 0.10;
      headPivot.add(brow);

      // Soft warm cheek tone
      const cheek = new THREE.Mesh(
        this.trackGeo(new THREE.CircleGeometry(0.036, 14)),
        cheekMat,
      );
      cheek.position.set(side * 0.128, -0.038, 0.194);
      cheek.rotation.y = side * 0.42;
      headPivot.add(cheek);
    }

    // Warm Smiling Mouth (U-curved upward at corners!)
    const smileArc = Math.PI * 0.72;
    const smile = new THREE.Mesh(
      this.trackGeo(new THREE.TorusGeometry(0.056, 0.012, 10, 18, smileArc)),
      smileMat,
    );
    // Rotate so arc spans [1.14*PI, 1.86*PI] -> center down, corners lifted in a warm smile
    smile.rotation.z = Math.PI + (Math.PI - smileArc) * 0.5;
    smile.position.set(0, -0.046, 0.212);
    headPivot.add(smile);

    // Amber-Tinted Laser-Safety Glasses (crisp rims + ultra-clear amber lenses keeping eyes 100% readable)
    const glassesGroup = new THREE.Group();
    glassesGroup.position.set(0, 0.030, 0.242);
    headPivot.add(glassesGroup);

    const browBar = new THREE.Mesh(
      this.trackGeo(new THREE.BoxGeometry(0.32, 0.014, 0.014)),
      safetyRimMat,
    );
    browBar.position.set(0, 0.052, 0.006);
    glassesGroup.add(browBar);

    const noseBridge = new THREE.Mesh(
      this.trackGeo(new THREE.BoxGeometry(0.042, 0.012, 0.012)),
      safetyRimMat,
    );
    noseBridge.position.set(0, 0.016, 0.006);
    glassesGroup.add(noseBridge);

    for (const side of [-1, 1]) {
      const lx = side * 0.086;
      const lens = new THREE.Mesh(
        this.trackGeo(new THREE.PlaneGeometry(0.118, 0.082)),
        safetyLensMat,
      );
      lens.position.set(lx, 0.006, 0.004);
      lens.rotation.y = side * 0.12;
      glassesGroup.add(lens);

      const rimTop = new THREE.Mesh(
        this.trackGeo(new THREE.BoxGeometry(0.124, 0.010, 0.012)),
        safetyRimMat,
      );
      rimTop.position.set(lx, 0.048, 0.006);
      rimTop.rotation.y = side * 0.12;
      glassesGroup.add(rimTop);

      const rimBot = new THREE.Mesh(
        this.trackGeo(new THREE.BoxGeometry(0.116, 0.008, 0.010)),
        safetyRimMat,
      );
      rimBot.position.set(lx, -0.036, 0.006);
      rimBot.rotation.y = side * 0.12;
      glassesGroup.add(rimBot);

      const rimSide = new THREE.Mesh(
        this.trackGeo(new THREE.BoxGeometry(0.010, 0.088, 0.012)),
        safetyRimMat,
      );
      rimSide.position.set(side * 0.146, 0.006, -0.002);
      glassesGroup.add(rimSide);

      // Sleek temple arms extending cleanly back above ears
      const templeArm = new THREE.Mesh(
        this.trackGeo(new THREE.BoxGeometry(0.012, 0.014, 0.24)),
        shared.titaniumMat,
      );
      templeArm.position.set(side * 0.184, 0.020, -0.115);
      templeArm.rotation.y = -side * 0.22;
      glassesGroup.add(templeArm);
    }

    // BACK-TILTED HAIR (CRITICAL: thetaLength <= Math.PI*0.5, rotation.x = -0.58, z = -0.088)
    // Leaves forehead, brows, eyes, safety glasses, nose, and smiling mouth 100% open & bright!
    const hairDome = new THREE.Mesh(
      this.trackGeo(new THREE.SphereGeometry(0.256, 24, 18, 0, Math.PI * 2, 0, Math.PI * 0.48)),
      hairMat,
    );
    hairDome.scale.set(0.98, 1.08, 1.02);
    hairDome.rotation.x = -0.58;
    hairDome.position.set(0, 0.048, -0.088);
    hairDome.castShadow = true;
    headPivot.add(hairDome);

    const hairBackCrown = new THREE.Mesh(
      this.trackGeo(new THREE.SphereGeometry(0.215, 20, 16)),
      hairMat,
    );
    hairBackCrown.scale.set(0.96, 1.06, 0.78);
    hairBackCrown.position.set(0, -0.005, -0.118);
    headPivot.add(hairBackCrown);

    // Cleanly tapered side hair strictly behind temples (z <= -0.05) + subtle groomed crown wave above forehead
    for (const side of [-1, 1]) {
      const sideLock = new THREE.Mesh(
        this.trackGeo(new THREE.SphereGeometry(0.072, 12, 10)),
        hairMat,
      );
      sideLock.scale.set(0.55, 1.45, 0.95);
      sideLock.position.set(side * 0.215, 0.035, -0.075);
      headPivot.add(sideLock);
    }

    const crownWave = new THREE.Mesh(
      this.trackGeo(new THREE.SphereGeometry(0.125, 16, 12)),
      hairMat,
    );
    crownWave.scale.set(1.35, 0.56, 0.85);
    crownWave.position.set(-0.02, 0.228, -0.038);
    crownWave.rotation.z = -0.14;
    headPivot.add(crownWave);

    // Articulated LEFT ARM (+X in local coords -> reaches Brass Micrometer Lens Mount!)
    this.leftArmGroup = new THREE.Group();
    this.leftArmGroup.position.set(0.295, 0.84, 0.02);
    this.torsoGroup.add(this.leftArmGroup);

    const leftUpperArm = new THREE.Mesh(
      this.trackGeo(new THREE.CylinderGeometry(0.068, 0.060, 0.43, 16)),
      labCoatMat,
    );
    leftUpperArm.position.set(0, -0.215, 0);
    leftUpperArm.castShadow = true;
    this.leftArmGroup.add(leftUpperArm);

    this.leftForearmGroup = new THREE.Group();
    this.leftForearmGroup.position.set(0, -0.43, 0);
    this.leftArmGroup.add(this.leftForearmGroup);

    const leftForearm = new THREE.Mesh(
      this.trackGeo(new THREE.CylinderGeometry(0.058, 0.050, 0.37, 16)),
      labCoatMat,
    );
    leftForearm.position.set(0, -0.185, 0);
    leftForearm.castShadow = true;
    this.leftForearmGroup.add(leftForearm);

    const leftCuff = new THREE.Mesh(
      this.trackGeo(new THREE.CylinderGeometry(0.048, 0.048, 0.042, 14)),
      turtleneckMat,
    );
    leftCuff.position.set(0, -0.38, 0);
    this.leftForearmGroup.add(leftCuff);

    const leftHand = new THREE.Mesh(
      this.trackGeo(new THREE.SphereGeometry(0.054, 14, 12)),
      skinMat,
    );
    leftHand.scale.set(0.95, 0.85, 1.18);
    leftHand.position.set(0, -0.44, 0.02);
    this.leftForearmGroup.add(leftHand);

    // Articulated RIGHT ARM (-X in local coords -> holds Illuminated Photonics Tablet!)
    this.rightArmGroup = new THREE.Group();
    this.rightArmGroup.position.set(-0.295, 0.84, 0.02);
    this.torsoGroup.add(this.rightArmGroup);

    const rightUpperArm = new THREE.Mesh(
      this.trackGeo(new THREE.CylinderGeometry(0.068, 0.060, 0.43, 16)),
      labCoatMat,
    );
    rightUpperArm.position.set(0, -0.215, 0);
    rightUpperArm.castShadow = true;
    this.rightArmGroup.add(rightUpperArm);

    this.rightForearmGroup = new THREE.Group();
    this.rightForearmGroup.position.set(0, -0.43, 0);
    this.rightArmGroup.add(this.rightForearmGroup);

    const rightForearm = new THREE.Mesh(
      this.trackGeo(new THREE.CylinderGeometry(0.058, 0.050, 0.37, 16)),
      labCoatMat,
    );
    rightForearm.position.set(0, -0.185, 0);
    rightForearm.castShadow = true;
    this.rightForearmGroup.add(rightForearm);

    const rightCuff = new THREE.Mesh(
      this.trackGeo(new THREE.CylinderGeometry(0.048, 0.048, 0.042, 14)),
      turtleneckMat,
    );
    rightCuff.position.set(0, -0.38, 0);
    this.rightForearmGroup.add(rightCuff);

    const rightHand = new THREE.Mesh(
      this.trackGeo(new THREE.SphereGeometry(0.054, 14, 12)),
      skinMat,
    );
    rightHand.scale.set(0.95, 0.85, 1.18);
    rightHand.position.set(0, -0.44, 0.02);
    this.rightForearmGroup.add(rightHand);

    // Illuminated Optical Diagnostics Tablet held cleanly by Right Hand
    const tabletGroup = new THREE.Group();
    tabletGroup.position.set(0.06, -0.47, 0.14);
    tabletGroup.rotation.set(-0.55, 0.25, 0.08);
    this.rightForearmGroup.add(tabletGroup);

    const tabletChassis = new THREE.Mesh(
      this.trackGeo(new THREE.BoxGeometry(0.32, 0.22, 0.022)),
      shared.obsidianMat,
    );
    tabletGroup.add(tabletChassis);

    this.tabletScreenMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: '#0e293b',
        emissive: '#38bdf8',
        emissiveIntensity: 0.95,
        roughness: 0.2,
        metalness: 0.1,
      }),
    );
    const tabletScreen = new THREE.Mesh(
      this.trackGeo(new THREE.PlaneGeometry(0.28, 0.175)),
      this.tabletScreenMat,
    );
    tabletScreen.position.set(0, 0, 0.013);
    tabletGroup.add(tabletScreen);

    // Back glowing indicator stripe on tablet so camera sees glowing diagnostics too
    const tabletBackBar = new THREE.Mesh(
      this.trackGeo(new THREE.PlaneGeometry(0.22, 0.032)),
      this.tabletScreenMat,
    );
    tabletBackBar.rotation.y = Math.PI;
    tabletBackBar.position.set(0, 0.04, -0.013);
    tabletGroup.add(tabletBackBar);

    // =========================================================================
    // 2. ILLUMINATED SPECTRAL BENCH CONSOLE & BRASS MICROMETER LENS MOUNT
    // Mounted cleanly on the rear breadboard top (y = 1.74 local = 0.0 world)
    // right in front of the Chief Optical Physicist!
    // =========================================================================
    const consoleGroup = new THREE.Group();
    consoleGroup.position.set(-0.28, 1.74, 0.58);
    consoleGroup.rotation.y = 0.08;
    this.physicistRoot.add(consoleGroup);

    const consoleBase = new THREE.Mesh(
      this.trackGeo(new THREE.BoxGeometry(0.56, 0.16, 0.32)),
      shared.obsidianMat,
    );
    consoleBase.position.set(0, 0.08, 0);
    consoleBase.castShadow = true;
    consoleBase.receiveShadow = true;
    consoleGroup.add(consoleBase);

    const consoleTrim = new THREE.Mesh(
      this.trackGeo(new THREE.BoxGeometry(0.58, 0.024, 0.34)),
      shared.brassMat,
    );
    consoleTrim.position.set(0, 0.168, 0);
    consoleGroup.add(consoleTrim);

    // Angled Illuminated Spectral Display Stand (visible to both physicist & camera!)
    const displayStand = new THREE.Mesh(
      this.trackGeo(new THREE.BoxGeometry(0.54, 0.32, 0.045)),
      shared.obsidianMat,
    );
    displayStand.position.set(0, 0.35, 0.06);
    displayStand.rotation.x = 0.28;
    displayStand.castShadow = true;
    consoleGroup.add(displayStand);

    const displayFaceFront = new THREE.Mesh(
      this.trackGeo(new THREE.PlaneGeometry(0.48, 0.24)),
      this.trackMat(
        new THREE.MeshBasicMaterial({
          color: '#0c1b2c',
        }),
      ),
    );
    displayFaceFront.position.set(0, 0.355, 0.086);
    displayFaceFront.rotation.x = 0.28;
    consoleGroup.add(displayFaceFront);

    this.consoleStatusMat = this.trackMat(
      new THREE.MeshBasicMaterial({
        color: '#f5a623',
      }),
    );
    const consoleTopBar = new THREE.Mesh(
      this.trackGeo(new THREE.BoxGeometry(0.46, 0.026, 0.024)),
      this.consoleStatusMat,
    );
    consoleTopBar.position.set(0, 0.515, 0.105);
    consoleGroup.add(consoleTopBar);

    // Brass Micrometer Lens Mount (bolted to breadboard right under physicist's left hand!)
    const microGroup = new THREE.Group();
    microGroup.position.set(0.32, 1.74, 0.56);
    this.physicistRoot.add(microGroup);

    const microFoot = new THREE.Mesh(
      this.trackGeo(new THREE.BoxGeometry(0.28, 0.06, 0.28)),
      shared.obsidianMat,
    );
    microFoot.position.set(0, 0.03, 0);
    microFoot.castShadow = true;
    microGroup.add(microFoot);

    const microPost = new THREE.Mesh(
      this.trackGeo(new THREE.CylinderGeometry(0.032, 0.040, 0.42, 16)),
      shared.titaniumMat,
    );
    microPost.position.set(0, 0.26, 0);
    microPost.castShadow = true;
    microGroup.add(microPost);

    const lensRing = new THREE.Mesh(
      this.trackGeo(new THREE.TorusGeometry(0.155, 0.028, 14, 32)),
      shared.brassMat,
    );
    lensRing.position.set(0, 0.54, 0);
    lensRing.castShadow = true;
    microGroup.add(lensRing);

    const collimatorLens = new THREE.Mesh(
      this.trackGeo(new THREE.CylinderGeometry(0.130, 0.130, 0.034, 24)),
      crystalMat,
    );
    collimatorLens.rotation.x = Math.PI / 2;
    collimatorLens.position.set(0, 0.54, 0);
    microGroup.add(collimatorLens);

    // Rotating Knurled Brass Micrometer Adjustment Drum
    this.micrometerDrum = new THREE.Group();
    this.micrometerDrum.position.set(0.19, 0.54, 0);
    microGroup.add(this.micrometerDrum);

    const drumShaft = new THREE.Mesh(
      this.trackGeo(new THREE.CylinderGeometry(0.022, 0.022, 0.12, 14)),
      shared.titaniumMat,
    );
    drumShaft.rotation.z = Math.PI / 2;
    this.micrometerDrum.add(drumShaft);

    const drumKnob = new THREE.Mesh(
      this.trackGeo(new THREE.CylinderGeometry(0.046, 0.046, 0.095, 18)),
      shared.brassMat,
    );
    drumKnob.rotation.z = Math.PI / 2;
    drumKnob.position.set(0.075, 0, 0);
    this.micrometerDrum.add(drumKnob);

    const drumIndexRing = new THREE.Mesh(
      this.trackGeo(new THREE.BoxGeometry(0.018, 0.098, 0.018)),
      shared.obsidianMat,
    );
    drumIndexRing.position.set(0.075, 0, 0);
    this.micrometerDrum.add(drumIndexRing);

    // Crisp Alignment Pilot Beam from Micrometer Lens Mount forward onto main Prism optical bench
    this.pilotBeamMat = this.trackMat(
      new THREE.MeshBasicMaterial({
        color: '#f5a623',
        transparent: true,
        opacity: 0.38,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
    );
    this.pilotBeamCoreMat = this.trackMat(
      new THREE.MeshBasicMaterial({
        color: '#fff4d6',
        transparent: true,
        opacity: 0.78,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
    );
    const pilotLength = 3.05;
    const pilotGroup = new THREE.Group();
    pilotGroup.position.set(0, 0.54, 0.02);
    pilotGroup.rotation.y = 0.16;
    pilotGroup.rotation.x = -0.10;
    microGroup.add(pilotGroup);

    const pilotSheath = new THREE.Mesh(
      this.trackGeo(new THREE.CylinderGeometry(0.020, 0.020, pilotLength, 10, 1, true)),
      this.pilotBeamMat,
    );
    pilotSheath.rotation.x = Math.PI / 2;
    pilotSheath.position.set(0, 0, pilotLength * 0.5);
    pilotGroup.add(pilotSheath);

    const pilotCore = new THREE.Mesh(
      this.trackGeo(new THREE.CylinderGeometry(0.007, 0.007, pilotLength, 8, 1, true)),
      this.pilotBeamCoreMat,
    );
    pilotCore.rotation.x = Math.PI / 2;
    pilotCore.position.set(0, 0, pilotLength * 0.5);
    pilotGroup.add(pilotCore);

    // =========================================================================
    // 3. FOREGROUND MULTI-WAVELENGTH DISPERSION LASER, ROBOTIC BEAM-SPLITTER
    //    TURRET, 5-BAND RAINBOW RAYS & GLOWING SPECTROMETER DETECTOR TARGET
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

    // 3A. Precision Brushed-Aluminum Dispersion Laser Emitter at (-1.38, 0, 1.46)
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

    // Cooling fins + brass collimation collar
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

    // 3B. Crisp Coherent Ruby/White Input Beam from Emitter (-1.00) -> Turret (+0.20)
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

    // 3C. Motorized Robotic Beam-Splitter / Crystal Prism Turret at (+0.18, 0, 1.46)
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

    // Motorized rotating gimbal yoke + faceted crystal prism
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

    // Faceted Crystal Dispersion Prism inside motorized gimbal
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

    // 3D. Glowing Spectrometer Detector Target at (+2.16, 0, 1.46)
    const detectorGroup = new THREE.Group();
    detectorGroup.position.set(DETECTOR_X + 0.06, 0, BEAM_Z);
    this.root.add(detectorGroup);

    const detFoot = new THREE.Mesh(
      this.trackGeo(new THREE.BoxGeometry(0.32, 0.09, 0.72)),
      shared.obsidianMat,
    );
    detFoot.position.set(0, 0.09, 0);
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
    this.detectorCrownGroup.position.set(0.0, 0.89, 0);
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

    // 3E. 5-Band Vibrant Rainbow Dispersion Rays (Turret -> Spectrometer Detector)
    // + matched glowing Photodiode Bars on Detector + matching Console Spectrum Bars!
    const rayCoreGeo = this.trackGeo(new THREE.CylinderGeometry(0.013, 0.013, 1.0, 8, 1, true));
    rayCoreGeo.rotateZ(Math.PI / 2);
    rayCoreGeo.translate(0.5, 0, 0);

    const raySheathGeo = this.trackGeo(new THREE.CylinderGeometry(0.032, 0.032, 1.0, 10, 1, true));
    raySheathGeo.rotateZ(Math.PI / 2);
    raySheathGeo.translate(0.5, 0, 0);

    const detBarGeo = this.trackGeo(new THREE.BoxGeometry(0.026, 0.38, 0.072));
    const consoleBarGeo = this.trackGeo(new THREE.BoxGeometry(0.058, 0.16, 0.018));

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
      const coreMesh = new THREE.Mesh(rayCoreGeo, coreMat);
      const sheathMesh = new THREE.Mesh(raySheathGeo, sheathMat);
      pivot.add(coreMesh);
      pivot.add(sheathMesh);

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

      // Photodiode sensor channel on Spectrometer Detector face
      const detBarMat = this.trackMat(
        new THREE.MeshStandardMaterial({
          color: band.hex,
          emissive: band.hex,
          emissiveIntensity: 1.15,
          roughness: 0.25,
          metalness: 0.2,
        }),
      );
      const detBar = new THREE.Mesh(detBarGeo, detBarMat);
      detBar.position.set(-0.096, 0.46 + band.spreadNorm * 0.04, band.spreadNorm * 0.31);
      detectorGroup.add(detBar);

      // Matched Illuminated Console Spectral Analyzer Bar
      const cBarMat = this.trackMat(
        new THREE.MeshStandardMaterial({
          color: band.hex,
          emissive: band.hex,
          emissiveIntensity: 1.2,
          roughness: 0.3,
          metalness: 0.1,
        }),
      );
      const cBar = new THREE.Mesh(consoleBarGeo, cBarMat);
      cBar.position.set(band.spreadNorm * 0.17, 0.34, 0.098);
      cBar.rotation.x = 0.28;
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
        consoleBarMesh: cBar,
        consoleBarMat: cBarMat,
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

    // Secondary Coherence Calibration Halo on the main Zeiss Prism caustic zone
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
    this.applyRigTransforms(0, initTargets, 0.5, 0, 0);
  }

  public setPhase(phaseId: OpticsActivityPhaseId, snapImmediately = false): void {
    this.activePhase = phaseId;
    this.phaseElapsedSec = 0;
    if (snapImmediately) {
      const targets = getOpticsPhaseSpec(phaseId).targets;
      this.smoothed = { ...targets };
      this.applyRigTransforms(0, targets, 0.72, 0.15, 0.35);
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

  public update(dt: number, elapsedSec: number): void {
    const safeDt = Number.isFinite(dt) && dt > 0 ? Math.min(0.05, dt) : 0;
    this.phaseElapsedSec += safeDt;

    const frame = evaluateOpticsChoreography(this.activePhase, this.phaseElapsedSec, elapsedSec);
    const t = frame.targets;
    const dampSpeed = 7.8;

    this.smoothed.turretAngleRad = dampValue(this.smoothed.turretAngleRad, t.turretAngleRad, dampSpeed, safeDt);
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
    this.smoothed.tabletInspect = dampValue(this.smoothed.tabletInspect, t.tabletInspect, dampSpeed, safeDt);
    this.smoothed.signOffLift = dampValue(this.smoothed.signOffLift, t.signOffLift, dampSpeed, safeDt);
    this.smoothed.pilotBeamOpacity = dampValue(
      this.smoothed.pilotBeamOpacity,
      t.pilotBeamOpacity,
      dampSpeed,
      safeDt,
    );
    this.smoothed.headYawRad = dampValue(this.smoothed.headYawRad, t.headYawRad, dampSpeed, safeDt);
    this.smoothed.headPitchRad = dampValue(this.smoothed.headPitchRad, t.headPitchRad, dampSpeed, safeDt);

    this.micrometerAngle += safeDt * this.smoothed.micrometerSpinRate;

    this.applyRigTransforms(
      elapsedSec,
      this.smoothed,
      frame.pulseWave,
      frame.breathCycle,
      frame.photonFlowOffset,
    );
  }

  private applyRigTransforms(
    elapsedSec: number,
    s: OpticsChoreographyTargets,
    pulseWave: number,
    breathCycle: number,
    photonFlow: number,
  ): void {
    // 1. Chief Optical Physicist subtle breathing, head tracking & articulated hand poses
    this.torsoGroup.position.y = 1.76 + breathCycle * 0.012;
    this.torsoGroup.rotation.x = 0.03 + s.tabletInspect * 0.04 - s.signOffLift * 0.03;

    this.headGroup.rotation.y = s.headYawRad + Math.sin(elapsedSec * 0.9) * 0.05;
    this.headGroup.rotation.x = s.headPitchRad + breathCycle * 0.025;

    // Left arm reaches smoothly to Brass Micrometer Lens Mount, with active turning motion in Phase 1
    const dialWiggle = Math.sin(this.micrometerAngle * 2.4) * 0.045 * Math.min(1, s.micrometerSpinRate);
    this.leftArmGroup.rotation.x = -0.68 - s.pilotBeamOpacity * 0.14 + s.signOffLift * 0.16;
    this.leftArmGroup.rotation.z = 0.12 - s.signOffLift * 0.08;
    this.leftForearmGroup.rotation.x = -0.44 + dialWiggle - s.signOffLift * 0.35;
    this.leftForearmGroup.rotation.z = -0.06;

    // Right arm holds illuminated tablet: rests by console -> raises to inspect -> lifts on Spectral Lock sign-off
    this.rightArmGroup.rotation.x =
      -0.46 - s.tabletInspect * 0.48 - s.signOffLift * 0.34;
    this.rightArmGroup.rotation.z = -0.14 - s.signOffLift * 0.18;
    this.rightForearmGroup.rotation.x =
      -0.62 - s.tabletInspect * 0.42 - s.signOffLift * 0.28 + Math.sin(elapsedSec * 1.4) * 0.02;
    this.rightForearmGroup.rotation.z = 0.18 + s.tabletInspect * 0.14;

    // Brass Micrometer Drum rotation & Pilot Beam
    this.micrometerDrum.rotation.x = this.micrometerAngle;
    this.pilotBeamMat.opacity = (0.14 + s.pilotBeamOpacity * 0.36) * (0.86 + 0.14 * pulseWave);
    this.pilotBeamCoreMat.opacity = (0.28 + s.pilotBeamOpacity * 0.62) * (0.9 + 0.1 * pulseWave);

    // Tablet & Console status colors reflect active phase smoothly
    this.scratchColorA.copy(this.colorAmber);
    if (this.activePhase === 'prism_split') this.scratchColorA.copy(this.colorCyan);
    else if (this.activePhase === 'caustic_focus') this.scratchColorA.copy(this.colorViolet);
    else if (this.activePhase === 'spectral_lock') this.scratchColorA.copy(this.colorEmerald);

    this.consoleStatusMat.color.copy(this.scratchColorA);
    this.tabletScreenMat.emissive.copy(this.scratchColorA);
    this.tabletScreenMat.emissiveIntensity = 0.72 + s.tabletInspect * 0.65 + pulseWave * 0.22;

    // 2. Motorized Robotic Beam-Splitter Turret & Crystal Prism
    this.turretHeadGroup.rotation.y = s.turretAngleRad + Math.sin(elapsedSec * 1.2) * 0.025;
    this.turretCrystalMesh.rotation.y = s.turretAngleRad * 0.55 + elapsedSec * 0.18;
    this.turretRingMat.color.copy(this.scratchColorA);
    this.turretRingMat.opacity = 0.52 + pulseWave * 0.38;

    // Input ruby/white coherent beam + sliding photon pulses
    const beamGain = s.beamIntensity * (0.90 + 0.10 * pulseWave);
    this.inputBeamCoreMat.opacity = 0.84 * beamGain;
    this.inputBeamSheathMat.opacity = 0.46 * beamGain;
    this.inputPulseMat.opacity = 0.85 * beamGain;
    const inputLen = BEAM_ORIGIN_X - -1.00;
    for (let i = 0; i < this.inputPulseMeshes.length; i++) {
      const frac = (photonFlow + i / this.inputPulseMeshes.length) % 1;
      this.inputPulseMeshes[i].position.x = -1.00 + frac * inputLen;
    }

    // 3. 5-Band Rainbow Dispersion Rays + Spectrometer Detector Channels + Console Bars
    const maxFanZ = 0.36 * (0.04 + 0.96 * s.rainbowSpread);
    const maxFanY = 0.065 * (0.06 + 0.94 * s.rainbowSpread);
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

      // Photodiode channels glow brighter as rainbow dispersion hits them
      ray.detectorBarMat.emissiveIntensity =
        0.48 + s.rainbowOpacity * 1.35 * bandPulse + s.coherenceLock * 0.55;

      // Console spectrum analyzer bars animate rhythmically
      const barH = 0.32 + 0.68 * (0.28 + 0.58 * s.rainbowOpacity * (0.65 + 0.35 * Math.sin(elapsedSec * 3.2 + i * 1.3)));
      ray.consoleBarMesh.scale.y = barH;
      ray.consoleBarMat.emissiveIntensity = 0.7 + s.rainbowOpacity * 0.9;
    }

    // 4. Spectrometer Coherence Crown Halo + Detector Glow
    this.detectorCrownGroup.rotation.y = elapsedSec * (0.45 + s.coherenceLock * 0.85);
    const crownScale = 0.88 + s.coherenceLock * 0.24 + pulseWave * 0.05;
    this.detectorCrownGroup.scale.set(crownScale, 1, crownScale);
    this.scratchColorB.copy(this.scratchColorA).lerp(this.colorEmerald, s.coherenceLock);
    this.detectorCrownMat.color.copy(this.scratchColorB);
    this.detectorCrownMat.opacity = 0.28 + s.coherenceLock * 0.68 + pulseWave * 0.08;
    this.detectorApertureGlowMat.color.copy(this.scratchColorB);
    this.detectorApertureGlowMat.opacity = 0.16 + s.rainbowOpacity * 0.22 + s.coherenceLock * 0.22;

    // 5. Caustic Focal Halo & Bench Coherence Calibration Rings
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
