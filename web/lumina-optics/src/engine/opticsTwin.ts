/**
 * Exact TypeScript Optical & Rendering Physics Twin of services/raytrace-physics-python/app/physics.py
 *
 * Implements:
 * 1. Cook-Torrance GGX Microfacet BRDF (D_GGX, exact Smith G, Schlick Fresnel F0 from Metallic/IOR)
 * 2. Snell's Law Refraction & Cauchy Chromatic Dispersion (400nm - 700nm)
 * 3. SAH-BVH Acceleration Tree Traversal Cost Engine (10K -> 10M triangles) + 3D AABB Node Hierarchy
 * 4. Monte Carlo Variance / RMSE Convergence (1 -> 4096 SPP, Uniform vs Cosine vs Veach MIS)
 */

export const PI = Math.PI;
export const EPSILON = 1e-7;

export function clamp(value: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, value));
}

function roundTo(value: number, digits: number): number {
  const factor = Math.pow(10, digits);
  return Math.round(value * factor) / factor;
}

// ---------------------------------------------------------------------------
// 1. Cook-Torrance GGX Microfacet BRDF
// ---------------------------------------------------------------------------

export interface BrdfSliceInput {
  roughness: number;
  metallic: number;
  ior: number;
  incidentDeg: number;
  albedo: [number, number, number];
  samples?: number;
}

export interface BrdfSamplePoint {
  viewDeg: number;
  ndotv: number;
  ndoth: number;
  vdoth: number;
  dGgx: number;
  gSmith: number;
  fresnelLuma: number;
  specularLuma: number;
  diffuseLuma: number;
  totalBrdf: number;
  cosineWeighted: number;
}

export interface BrdfSliceResult {
  roughness: number;
  alpha: number;
  metallic: number;
  ior: number;
  incidentDeg: number;
  f0Dielectric: number;
  f0Rgb: [number, number, number];
  peakNdf: number;
  specularPeakDeg: number;
  fresnelAtIncident: number;
  fresnelAtGrazing: number;
  hemisphericalAlbedoEst: number;
  energyConserving: boolean;
  slice: BrdfSamplePoint[];
}

export function dielectricF0FromIor(ior: number): number {
  const n = Math.max(1.0, ior);
  const r = (n - 1.0) / (n + 1.0);
  return r * r;
}

export function ggxNdf(ndoth: number, alpha: number): number {
  const nh = clamp(ndoth, 0.0, 1.0);
  const a2 = alpha * alpha;
  const denom = nh * nh * (a2 - 1.0) + 1.0;
  return a2 / Math.max(PI * denom * denom, 1e-12);
}

export function smithG1Ggx(ndotx: number, alpha: number): number {
  const x = clamp(ndotx, 0.0, 1.0);
  if (x <= 0.0) return 0.0;
  const a2 = alpha * alpha;
  return (2.0 * x) / (x + Math.sqrt(a2 + (1.0 - a2) * x * x) + EPSILON);
}

export function smithGeometryGgx(ndotv: number, ndotl: number, alpha: number): number {
  return smithG1Ggx(ndotv, alpha) * smithG1Ggx(ndotl, alpha);
}

export function schlickFresnelScalar(vdoth: number, f0: number): number {
  const c = clamp(1.0 - clamp(vdoth, 0.0, 1.0), 0.0, 1.0);
  const c5 = c * c * c * c * c;
  return f0 + (1.0 - f0) * c5;
}

export function hexToLinearRgb(hex: string): [number, number, number] {
  const clean = hex.replace("#", "");
  const r = parseInt(clean.slice(0, 2), 16) / 255;
  const g = parseInt(clean.slice(2, 4), 16) / 255;
  const b = parseInt(clean.slice(4, 6), 16) / 255;
  const toLin = (c: number) => (c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4));
  return [
    roundTo(clamp(toLin(Number.isNaN(r) ? 0.9 : r), 0, 1), 4),
    roundTo(clamp(toLin(Number.isNaN(g) ? 0.7 : g), 0, 1), 4),
    roundTo(clamp(toLin(Number.isNaN(b) ? 0.3 : b), 0, 1), 4),
  ];
}

export function evaluateBrdfSlice(input: BrdfSliceInput): BrdfSliceResult {
  const roughness = clamp(input.roughness, 0.02, 1.0);
  const alpha = roughness * roughness;
  const metallic = clamp(input.metallic, 0.0, 1.0);
  const ior = clamp(input.ior, 1.0, 3.0);
  const incidentDeg = clamp(input.incidentDeg, 0.0, 85.0);
  const sampleCount = Math.max(19, Math.min(361, Math.round(input.samples ?? 91)));
  const albedo: [number, number, number] = [
    clamp(input.albedo[0], 0.0, 1.0),
    clamp(input.albedo[1], 0.0, 1.0),
    clamp(input.albedo[2], 0.0, 1.0),
  ];

  const f0Dielectric = dielectricF0FromIor(ior);
  const f0Rgb: [number, number, number] = [
    f0Dielectric * (1.0 - metallic) + albedo[0] * metallic,
    f0Dielectric * (1.0 - metallic) + albedo[1] * metallic,
    f0Dielectric * (1.0 - metallic) + albedo[2] * metallic,
  ];

  const thetaI = (incidentDeg * PI) / 180.0;
  const lx = -Math.sin(thetaI);
  const lz = Math.cos(thetaI);
  const ndotl = Math.max(lz, EPSILON);
  const lumaW: [number, number, number] = [0.2126, 0.7152, 0.0722];

  const slice: BrdfSamplePoint[] = [];
  const minDeg = -88.0;
  const maxDeg = 88.0;
  const step = (maxDeg - minDeg) / (sampleCount - 1);

  let peakNdf = 0.0;
  let peakSpecVal = -1.0;
  let specularPeakDeg = incidentDeg;

  for (let idx = 0; idx < sampleCount; idx++) {
    const viewDeg = minDeg + idx * step;
    const thetaV = (viewDeg * PI) / 180.0;
    const vx = Math.sin(thetaV);
    const vz = Math.cos(thetaV);
    const ndotv = Math.max(vz, EPSILON);

    let hx = lx + vx;
    let hz = lz + vz;
    const hlen = Math.hypot(hx, hz);
    if (hlen < EPSILON) {
      hx = 0.0;
      hz = 1.0;
    } else {
      hx /= hlen;
      hz /= hlen;
    }

    const ndoth = clamp(hz, 0.0, 1.0);
    const vdoth = clamp(vx * hx + vz * hz, 0.0, 1.0);

    const dVal = ggxNdf(ndoth, alpha);
    const gVal = smithGeometryGgx(ndotv, ndotl, alpha);
    const fRgb = [
      schlickFresnelScalar(vdoth, f0Rgb[0]),
      schlickFresnelScalar(vdoth, f0Rgb[1]),
      schlickFresnelScalar(vdoth, f0Rgb[2]),
    ];
    const denom = 4.0 * ndotv * ndotl + EPSILON;
    const specRgb = [
      (dVal * gVal * fRgb[0]) / denom,
      (dVal * gVal * fRgb[1]) / denom,
      (dVal * gVal * fRgb[2]) / denom,
    ];
    const diffRgb = [
      ((1.0 - fRgb[0]) * (1.0 - metallic) * albedo[0]) / PI,
      ((1.0 - fRgb[1]) * (1.0 - metallic) * albedo[1]) / PI,
      ((1.0 - fRgb[2]) * (1.0 - metallic) * albedo[2]) / PI,
    ];

    const fresnelLuma = fRgb[0] * lumaW[0] + fRgb[1] * lumaW[1] + fRgb[2] * lumaW[2];
    const specularLuma = specRgb[0] * lumaW[0] + specRgb[1] * lumaW[1] + specRgb[2] * lumaW[2];
    const diffuseLuma = diffRgb[0] * lumaW[0] + diffRgb[1] * lumaW[1] + diffRgb[2] * lumaW[2];
    const totalBrdf = specularLuma + diffuseLuma;
    const cosineWeighted = totalBrdf * ndotv;

    if (dVal > peakNdf) peakNdf = dVal;
    if (specularLuma > peakSpecVal) {
      peakSpecVal = specularLuma;
      specularPeakDeg = viewDeg;
    }

    slice.push({
      viewDeg: roundTo(viewDeg, 3),
      ndotv: roundTo(ndotv, 6),
      ndoth: roundTo(ndoth, 6),
      vdoth: roundTo(vdoth, 6),
      dGgx: roundTo(dVal, 6),
      gSmith: roundTo(gVal, 6),
      fresnelLuma: roundTo(fresnelLuma, 6),
      specularLuma: roundTo(specularLuma, 6),
      diffuseLuma: roundTo(diffuseLuma, 6),
      totalBrdf: roundTo(totalBrdf, 6),
      cosineWeighted: roundTo(cosineWeighted, 6),
    });
  }

  // Directional-hemispherical reflectance quadrature (32x32)
  let albedoIntegral = 0.0;
  const nTheta = 32;
  const nPhi = 32;
  const dTheta = (0.5 * PI) / nTheta;
  const dPhi = (2.0 * PI) / nPhi;
  const f0Luma = f0Rgb[0] * lumaW[0] + f0Rgb[1] * lumaW[1] + f0Rgb[2] * lumaW[2];
  const albedoLuma = albedo[0] * lumaW[0] + albedo[1] * lumaW[1] + albedo[2] * lumaW[2];

  for (let it = 0; it < nTheta; it++) {
    const th = (it + 0.5) * dTheta;
    const sinTh = Math.sin(th);
    const cosTh = Math.cos(th);
    for (let ip = 0; ip < nPhi; ip++) {
      const ph = (ip + 0.5) * dPhi;
      const vx = sinTh * Math.cos(ph);
      const vy = sinTh * Math.sin(ph);
      const vz = cosTh;
      let hx = lx + vx;
      let hy = vy;
      let hz = lz + vz;
      const hlen = Math.sqrt(hx * hx + hy * hy + hz * hz) + EPSILON;
      hx /= hlen;
      hy /= hlen;
      hz /= hlen;
      const ndoth = clamp(hz, 0.0, 1.0);
      const vdoth = clamp(vx * hx + vy * hy + vz * hz, 0.0, 1.0);
      const dQ = ggxNdf(ndoth, alpha);
      const gQ = smithGeometryGgx(cosTh, ndotl, alpha);
      const fQ = schlickFresnelScalar(vdoth, f0Luma);
      const specQ = (dQ * gQ * fQ) / (4.0 * cosTh * ndotl + EPSILON);
      const diffQ = ((1.0 - fQ) * (1.0 - metallic) * albedoLuma) / PI;
      albedoIntegral += (specQ + diffQ) * cosTh * sinTh * dTheta * dPhi;
    }
  }

  const fresnelAtIncident = schlickFresnelScalar(Math.cos(thetaI), f0Luma);
  const fresnelAtGrazing = schlickFresnelScalar(Math.cos((88.0 * PI) / 180.0), f0Luma);

  return {
    roughness: roundTo(roughness, 4),
    alpha: roundTo(alpha, 6),
    metallic: roundTo(metallic, 4),
    ior: roundTo(ior, 4),
    incidentDeg: roundTo(incidentDeg, 2),
    f0Dielectric: roundTo(f0Dielectric, 6),
    f0Rgb: [roundTo(f0Rgb[0], 6), roundTo(f0Rgb[1], 6), roundTo(f0Rgb[2], 6)],
    peakNdf: roundTo(peakNdf, 5),
    specularPeakDeg: roundTo(specularPeakDeg, 2),
    fresnelAtIncident: roundTo(fresnelAtIncident, 6),
    fresnelAtGrazing: roundTo(fresnelAtGrazing, 6),
    hemisphericalAlbedoEst: roundTo(clamp(albedoIntegral, 0.0, 1.0), 6),
    energyConserving: albedoIntegral <= 1.02,
    slice,
  };
}

// ---------------------------------------------------------------------------
// 2. Snell's Law Refraction & Cauchy Chromatic Dispersion (400nm - 700nm)
// ---------------------------------------------------------------------------

export type OpticalMaterialId =
  | "crown_glass"
  | "flint_glass"
  | "sapphire"
  | "diamond"
  | "fused_silica"
  | "custom";

export interface CauchyPreset {
  id: Exclude<OpticalMaterialId, "custom">;
  label: string;
  labelVi: string;
  a: number;
  b: number;
  c: number;
}

export const CAUCHY_PRESETS: Record<Exclude<OpticalMaterialId, "custom">, CauchyPreset> = {
  crown_glass: {
    id: "crown_glass",
    label: "BK7 Borosilicate Crown Glass",
    labelVi: "Thủy tinh Crown BK7",
    a: 1.5046,
    b: 0.0042,
    c: 0.0,
  },
  flint_glass: {
    id: "flint_glass",
    label: "SF11 Dense Optical Flint",
    labelVi: "Thủy tinh Flint đậm SF11",
    a: 1.7376,
    b: 0.01318,
    c: 0.00032,
  },
  sapphire: {
    id: "sapphire",
    label: "Optical Sapphire (Al2O3)",
    labelVi: "Tinh thể Sapphire (Al2O3)",
    a: 1.7545,
    b: 0.00568,
    c: 0.0,
  },
  diamond: {
    id: "diamond",
    label: "Cubic Diamond (C)",
    labelVi: "Kim cương lập phương (C)",
    a: 2.382,
    b: 0.01215,
    c: 0.00018,
  },
  fused_silica: {
    id: "fused_silica",
    label: "Fused Silica (SiO2)",
    labelVi: "Thạch anh nóng chảy (SiO2)",
    a: 1.449,
    b: 0.00354,
    c: 0.0,
  },
};

export interface DispersionInput {
  material: OpticalMaterialId;
  incidentDeg: number;
  prismApexDeg: number;
  nMediumOuter?: number;
  samples?: number;
  cauchyA?: number;
  cauchyB?: number;
}

export interface SpectralSample {
  wavelengthNm: number;
  ior: number;
  refractedDeg: number;
  exitDeg: number | null;
  deviationDeg: number | null;
  tir: boolean;
  fresnelR: number;
  fresnelT: number;
  hexColor: string;
}

export interface DispersionResult {
  material: OpticalMaterialId;
  materialLabel: string;
  cauchyA: number;
  cauchyB: number;
  cauchyC: number;
  abbeNumber: number;
  nD587nm: number;
  nF486nm: number;
  nC656nm: number;
  angularSpreadDeg: number;
  brewsterAngleDeg: number;
  criticalAngleDeg: number;
  tirCount: number;
  spectralSamples: SpectralSample[];
}

export function cauchyIor(wavelengthNm: number, a: number, b: number, c = 0.0): number {
  const lamUm = wavelengthNm / 1000.0;
  const lam2 = lamUm * lamUm;
  return a + b / lam2 + c / (lam2 * lam2);
}

export function wavelengthToHex(wavelengthNm: number): string {
  const w = clamp(wavelengthNm, 380.0, 750.0);
  let r = 0.0;
  let g = 0.0;
  let b = 0.0;

  if (w < 440.0) {
    r = -(w - 440.0) / (440.0 - 380.0);
    b = 1.0;
  } else if (w < 490.0) {
    g = (w - 440.0) / (490.0 - 440.0);
    b = 1.0;
  } else if (w < 510.0) {
    g = 1.0;
    b = -(w - 510.0) / (510.0 - 490.0);
  } else if (w < 580.0) {
    r = (w - 510.0) / (580.0 - 510.0);
    g = 1.0;
  } else if (w < 645.0) {
    r = 1.0;
    g = -(w - 645.0) / (645.0 - 580.0);
  } else {
    r = 1.0;
  }

  let factor = 1.0;
  if (w < 420.0) {
    factor = 0.45 + (0.55 * (w - 380.0)) / (420.0 - 380.0);
  } else if (w > 670.0) {
    factor = 0.45 + (0.55 * (750.0 - w)) / (750.0 - 670.0);
  }

  const gamma = 0.8;
  const toByte = (ch: number) =>
    ch > 0 ? clamp(Math.round(255.0 * Math.pow(ch * factor, gamma)), 0, 255) : 0;
  const hex2 = (n: number) => n.toString(16).toUpperCase().padStart(2, "0");
  return `#${hex2(toByte(r))}${hex2(toByte(g))}${hex2(toByte(b))}`;
}

export function exactDielectricFresnel(cosI: number, n1: number, n2: number): number {
  const ci = clamp(cosI, 0.0, 1.0);
  const sinISq = Math.max(0.0, 1.0 - ci * ci);
  const eta = n1 / n2;
  const sinTSq = eta * eta * sinISq;
  if (sinTSq >= 1.0) return 1.0;
  const ct = Math.sqrt(Math.max(0.0, 1.0 - sinTSq));
  const rs = (n1 * ci - n2 * ct) / (n1 * ci + n2 * ct + EPSILON);
  const rp = (n2 * ci - n1 * ct) / (n2 * ci + n1 * ct + EPSILON);
  return 0.5 * (rs * rs + rp * rp);
}

export function evaluateDispersion(input: DispersionInput): DispersionResult {
  let a: number;
  let b: number;
  let c: number;
  let label: string;

  if (input.material === "custom") {
    a = input.cauchyA ?? 1.55;
    b = input.cauchyB ?? 0.0085;
    c = 0.0;
    label = "Custom Cauchy Dielectric";
  } else {
    const preset = CAUCHY_PRESETS[input.material];
    a = preset.a;
    b = preset.b;
    c = preset.c;
    label = preset.label;
  }

  const nOuter = input.nMediumOuter ?? 1.00029;
  const sampleCount = Math.max(7, Math.min(121, Math.round(input.samples ?? 31)));
  const nD = cauchyIor(587.56, a, b, c);
  const nF = cauchyIor(486.13, a, b, c);
  const nC = cauchyIor(656.27, a, b, c);
  const abbeNumber = (nD - 1.0) / Math.max(nF - nC, 1e-6);

  const brewsterDeg = (Math.atan2(nD, nOuter) * 180.0) / PI;
  const criticalDeg =
    nD > nOuter ? (Math.asin(clamp(nOuter / nD, -1.0, 1.0)) * 180.0) / PI : 90.0;

  const theta1 = (clamp(input.incidentDeg, 0.0, 85.0) * PI) / 180.0;
  const apexRad = (clamp(input.prismApexDeg, 20.0, 80.0) * PI) / 180.0;

  const spectralSamples: SpectralSample[] = [];
  const minNm = 400.0;
  const maxNm = 700.0;
  const step = (maxNm - minNm) / (sampleCount - 1);

  let tirCount = 0;
  const validDeviations: number[] = [];

  for (let idx = 0; idx < sampleCount; idx++) {
    const wl = minNm + idx * step;
    const nLam = cauchyIor(wl, a, b, c);
    const sinT2 = (nOuter / nLam) * Math.sin(theta1);

    if (Math.abs(sinT2) >= 1.0) {
      tirCount += 1;
      spectralSamples.push({
        wavelengthNm: roundTo(wl, 2),
        ior: roundTo(nLam, 6),
        refractedDeg: 90.0,
        exitDeg: null,
        deviationDeg: null,
        tir: true,
        fresnelR: 1.0,
        fresnelT: 0.0,
        hexColor: wavelengthToHex(wl),
      });
      continue;
    }

    const theta2 = Math.asin(sinT2);
    const fresnelR = exactDielectricFresnel(Math.cos(theta1), nOuter, nLam);
    const theta3 = apexRad - theta2;
    const sinT4 = (nLam / nOuter) * Math.sin(theta3);

    if (Math.abs(sinT4) >= 1.0) {
      tirCount += 1;
      spectralSamples.push({
        wavelengthNm: roundTo(wl, 2),
        ior: roundTo(nLam, 6),
        refractedDeg: roundTo((theta2 * 180.0) / PI, 4),
        exitDeg: null,
        deviationDeg: null,
        tir: true,
        fresnelR: roundTo(fresnelR, 6),
        fresnelT: roundTo(1.0 - fresnelR, 6),
        hexColor: wavelengthToHex(wl),
      });
    } else {
      const theta4 = Math.asin(sinT4);
      const deviation = ((theta1 + theta4 - apexRad) * 180.0) / PI;
      validDeviations.push(deviation);
      spectralSamples.push({
        wavelengthNm: roundTo(wl, 2),
        ior: roundTo(nLam, 6),
        refractedDeg: roundTo((theta2 * 180.0) / PI, 4),
        exitDeg: roundTo((theta4 * 180.0) / PI, 4),
        deviationDeg: roundTo(deviation, 4),
        tir: false,
        fresnelR: roundTo(fresnelR, 6),
        fresnelT: roundTo(1.0 - fresnelR, 6),
        hexColor: wavelengthToHex(wl),
      });
    }
  }

  const angularSpreadDeg =
    validDeviations.length >= 2
      ? Math.max(...validDeviations) - Math.min(...validDeviations)
      : 0.0;

  return {
    material: input.material,
    materialLabel: label,
    cauchyA: roundTo(a, 5),
    cauchyB: roundTo(b, 6),
    cauchyC: roundTo(c, 6),
    abbeNumber: roundTo(abbeNumber, 3),
    nD587nm: roundTo(nD, 6),
    nF486nm: roundTo(nF, 6),
    nC656nm: roundTo(nC, 6),
    angularSpreadDeg: roundTo(angularSpreadDeg, 4),
    brewsterAngleDeg: roundTo(brewsterDeg, 3),
    criticalAngleDeg: roundTo(criticalDeg, 3),
    tirCount,
    spectralSamples,
  };
}

// ---------------------------------------------------------------------------
// 3. SAH-BVH Traversal Cost Engine (10K -> 10M Triangles) & 3D Wireframe Tree
// ---------------------------------------------------------------------------

export const SCALING_TRIANGLE_COUNTS = [
  10_000,
  50_000,
  100_000,
  500_000,
  1_000_000,
  5_000_000,
  10_000_000,
] as const;

const BASE_COST_THROUGHPUT_MOPS = 4200.0;

export interface BvhBenchmarkInput {
  triangleCount: number;
  cTrav: number;
  cIsect: number;
  maxLeafTris: number;
  sceneSkew: number;
  rayCoherence: number;
}

export interface StrategyMetrics {
  strategy: "brute_force" | "median_split" | "sah_bvh";
  rayBoxTests: number;
  rayTriTests: number;
  totalCostUnits: number;
  mraysPerSec: number;
  speedupVsBruteforce: number;
  treeDepth: number;
  nodeCount: number;
  memoryMb: number;
}

export interface BvhScalingPoint {
  triangleCount: number;
  bruteForceCost: number;
  medianSplitCost: number;
  sahBvhCost: number;
  bruteForceMrays: number;
  medianSplitMrays: number;
  sahBvhMrays: number;
  sahRayBoxTests: number;
  sahRayTriTests: number;
}

export interface BvhTreeNode {
  id: string;
  depth: number;
  minBound: [number, number, number];
  maxBound: [number, number, number];
  triCount: number;
  sahCost: number;
  isLeaf: boolean;
}

export interface BvhBenchmarkResult {
  triangleCount: number;
  optimalStrategy: "SAH-BVH";
  sahVsMedianSpeedup: number;
  sahVsBruteforceSpeedup: number;
  strategies: [StrategyMetrics, StrategyMetrics, StrategyMetrics];
  scalingCurve: BvhScalingPoint[];
  bvhTreeNodes: BvhTreeNode[];
}

function computeBvhPointMetrics(
  nTris: number,
  cTrav: number,
  cIsect: number,
  maxLeafTris: number,
  sceneSkew: number,
  rayCoherence: number,
): [StrategyMetrics, StrategyMetrics, StrategyMetrics] {
  const log2N = Math.log2(Math.max(nTris, 2));
  const effectiveLeaf = Math.max(1.0, maxLeafTris);
  const coherencePenalty = 1.0 + 0.55 * (1.0 - rayCoherence);

  // Brute-Force O(N)
  const bfBox = 0.0;
  const bfTri = nTris;
  const bfCost = bfTri * cIsect * coherencePenalty;
  const bfMrays = BASE_COST_THROUGHPUT_MOPS / Math.max(bfCost, EPSILON);
  const bfMemMb = (nTris * 36.0) / (1024.0 * 1024.0);

  // Median-Split BVH
  const leafCountMed = Math.max(1, Math.ceil(nTris / effectiveLeaf));
  const medDepth = Math.max(1, Math.ceil(Math.log2(leafCountMed + 1)));
  const medNodes = Math.max(1, 2 * leafCountMed - 1);
  const skewOverlapMed = 1.0 + 1.45 * sceneSkew + 0.65 * sceneSkew * sceneSkew;
  const medBox = 2.15 * log2N * skewOverlapMed * coherencePenalty;
  const medTri =
    (effectiveLeaf * (1.85 + 2.4 * sceneSkew) + 0.35 * log2N * sceneSkew) * coherencePenalty;
  const medCost = medBox * cTrav + medTri * cIsect;
  const medMrays = BASE_COST_THROUGHPUT_MOPS / Math.max(medCost, EPSILON);
  const medMemMb = (medNodes * 32.0) / (1024.0 * 1024.0);

  // Binned SAH-BVH
  const leafFillSah = Math.max(1.0, effectiveLeaf * 0.78);
  const leafCountSah = Math.max(1, Math.ceil(nTris / leafFillSah));
  const sahDepth = Math.max(
    1,
    Math.ceil(Math.log2(leafCountSah + 1) * (1.0 + 0.18 * sceneSkew)),
  );
  const sahNodes = Math.max(1, 2 * leafCountSah - 1);
  const skewFactorSah = 1.0 + 0.14 * sceneSkew;
  const leafBoxReduction = 1.0 / (1.0 + 0.08 * Math.log2(effectiveLeaf));
  const sahBox = 1.32 * log2N * skewFactorSah * leafBoxReduction * coherencePenalty;
  const sahTri =
    (0.72 * effectiveLeaf + 0.11 * log2N) * (1.0 + 0.12 * sceneSkew) * coherencePenalty;
  const sahCost = sahBox * cTrav + sahTri * cIsect;
  const sahMrays = BASE_COST_THROUGHPUT_MOPS / Math.max(sahCost, EPSILON);
  const sahMemMb = (sahNodes * 32.0) / (1024.0 * 1024.0);

  const brute: StrategyMetrics = {
    strategy: "brute_force",
    rayBoxTests: roundTo(bfBox, 2),
    rayTriTests: roundTo(bfTri, 2),
    totalCostUnits: roundTo(bfCost, 2),
    mraysPerSec: roundTo(bfMrays, 5),
    speedupVsBruteforce: 1.0,
    treeDepth: 0,
    nodeCount: 1,
    memoryMb: roundTo(bfMemMb, 3),
  };

  const median: StrategyMetrics = {
    strategy: "median_split",
    rayBoxTests: roundTo(medBox, 2),
    rayTriTests: roundTo(medTri, 2),
    totalCostUnits: roundTo(medCost, 2),
    mraysPerSec: roundTo(medMrays, 2),
    speedupVsBruteforce: roundTo(bfCost / Math.max(medCost, EPSILON), 1),
    treeDepth: medDepth,
    nodeCount: medNodes,
    memoryMb: roundTo(medMemMb, 3),
  };

  const sah: StrategyMetrics = {
    strategy: "sah_bvh",
    rayBoxTests: roundTo(sahBox, 2),
    rayTriTests: roundTo(sahTri, 2),
    totalCostUnits: roundTo(sahCost, 2),
    mraysPerSec: roundTo(sahMrays, 2),
    speedupVsBruteforce: roundTo(bfCost / Math.max(sahCost, EPSILON), 1),
    treeDepth: sahDepth,
    nodeCount: sahNodes,
    memoryMb: roundTo(sahMemMb, 3),
  };

  return [brute, median, sah];
}

function boxSurfaceArea(bmin: [number, number, number], bmax: [number, number, number]): number {
  const dx = Math.max(0.0, bmax[0] - bmin[0]);
  const dy = Math.max(0.0, bmax[1] - bmin[1]);
  const dz = Math.max(0.0, bmax[2] - bmin[2]);
  return 2.0 * (dx * dy + dy * dz + dz * dx);
}

export function generateSahBvhWireframeNodes(
  triangleCount: number,
  sceneSkew: number,
  cTrav: number,
  cIsect: number,
  maxDepth = 3,
): BvhTreeNode[] {
  const nodes: BvhTreeNode[] = [];

  const splitNode = (
    nodeId: string,
    depth: number,
    bmin: [number, number, number],
    bmax: [number, number, number],
    tris: number,
  ) => {
    const saParent = Math.max(boxSurfaceArea(bmin, bmax), EPSILON);
    const isLeaf = depth >= maxDepth || tris <= 4;

    const extents: [number, number, number] = [
      bmax[0] - bmin[0],
      bmax[1] - bmin[1],
      bmax[2] - bmin[2],
    ];
    let axis = 0;
    if (extents[1] > extents[axis]) axis = 1;
    if (extents[2] > extents[axis]) axis = 2;

    const asym = depth % 2 === 0 ? 0.5 - 0.16 * sceneSkew : 0.5 + 0.14 * sceneSkew;
    const splitPos = bmin[axis] + extents[axis] * asym;
    const pad = extents[axis] * 0.03;

    const leftMin: [number, number, number] = [bmin[0], bmin[1], bmin[2]];
    const leftMax: [number, number, number] = [bmax[0], bmax[1], bmax[2]];
    leftMax[axis] = splitPos - pad;

    const rightMin: [number, number, number] = [bmin[0], bmin[1], bmin[2]];
    const rightMax: [number, number, number] = [bmax[0], bmax[1], bmax[2]];
    rightMin[axis] = splitPos + pad;

    const shrink = 0.04 + 0.04 * sceneSkew;
    for (let ax = 0; ax < 3; ax++) {
      if (ax !== axis) {
        const span = bmax[ax] - bmin[ax];
        leftMin[ax] += span * shrink * (depth % 2 === 0 ? 0.4 : 0.8);
        leftMax[ax] -= span * shrink * (depth % 2 === 0 ? 0.8 : 0.4);
        rightMin[ax] += span * shrink * (depth % 2 === 0 ? 0.75 : 0.35);
        rightMax[ax] -= span * shrink * (depth % 2 === 0 ? 0.35 : 0.75);
      }
    }

    const leftTris = Math.max(1, Math.round(tris * (0.5 + 0.24 * sceneSkew)));
    const rightTris = Math.max(1, tris - leftTris);

    const saL = boxSurfaceArea(leftMin, leftMax);
    const saR = boxSurfaceArea(rightMin, rightMax);
    const sahCost = isLeaf
      ? cIsect * tris
      : cTrav + (saL / saParent) * leftTris * cIsect + (saR / saParent) * rightTris * cIsect;

    nodes.push({
      id: nodeId,
      depth,
      minBound: [roundTo(bmin[0], 4), roundTo(bmin[1], 4), roundTo(bmin[2], 4)],
      maxBound: [roundTo(bmax[0], 4), roundTo(bmax[1], 4), roundTo(bmax[2], 4)],
      triCount: tris,
      sahCost: roundTo(sahCost, 2),
      isLeaf,
    });

    if (!isLeaf) {
      splitNode(`${nodeId}.L`, depth + 1, leftMin, leftMax, leftTris);
      splitNode(`${nodeId}.R`, depth + 1, rightMin, rightMax, rightTris);
    }
  };

  splitNode("root", 0, [-1.55, -1.55, -1.55], [1.55, 1.55, 1.55], triangleCount);
  return nodes;
}

export function evaluateBvhBenchmark(input: BvhBenchmarkInput): BvhBenchmarkResult {
  const nTris = Math.round(clamp(input.triangleCount, 10_000, 10_000_000));
  const cTrav = clamp(input.cTrav, 0.2, 5.0);
  const cIsect = clamp(input.cIsect, 0.5, 8.0);
  const maxLeafTris = Math.round(clamp(input.maxLeafTris, 1, 16));
  const sceneSkew = clamp(input.sceneSkew, 0.0, 1.0);
  const rayCoherence = clamp(input.rayCoherence, 0.2, 1.0);

  const strategies = computeBvhPointMetrics(
    nTris,
    cTrav,
    cIsect,
    maxLeafTris,
    sceneSkew,
    rayCoherence,
  );
  const [brute, median, sah] = strategies;

  const scalingCurve: BvhScalingPoint[] = SCALING_TRIANGLE_COUNTS.map((count) => {
    const [bfS, medS, sahS] = computeBvhPointMetrics(
      count,
      cTrav,
      cIsect,
      maxLeafTris,
      sceneSkew,
      rayCoherence,
    );
    return {
      triangleCount: count,
      bruteForceCost: bfS.totalCostUnits,
      medianSplitCost: medS.totalCostUnits,
      sahBvhCost: sahS.totalCostUnits,
      bruteForceMrays: bfS.mraysPerSec,
      medianSplitMrays: medS.mraysPerSec,
      sahBvhMrays: sahS.mraysPerSec,
      sahRayBoxTests: sahS.rayBoxTests,
      sahRayTriTests: sahS.rayTriTests,
    };
  });

  const bvhTreeNodes = generateSahBvhWireframeNodes(nTris, sceneSkew, cTrav, cIsect, 3);

  return {
    triangleCount: nTris,
    optimalStrategy: "SAH-BVH",
    sahVsMedianSpeedup: roundTo(median.totalCostUnits / Math.max(sah.totalCostUnits, EPSILON), 3),
    sahVsBruteforceSpeedup: roundTo(brute.totalCostUnits / Math.max(sah.totalCostUnits, EPSILON), 1),
    strategies,
    scalingCurve,
    bvhTreeNodes,
  };
}

// ---------------------------------------------------------------------------
// 4. Monte Carlo Variance / RMSE Convergence (1 -> 4096 SPP, Cosine vs MIS)
// ---------------------------------------------------------------------------

export interface MonteCarloInput {
  roughness: number;
  lightSolidAngleSr: number;
  maxSpp?: number;
  powerBeta?: number;
  targetRmse?: number;
}

export interface ConvergencePoint {
  spp: number;
  rmseUniform: number;
  rmseCosine: number;
  rmseMis: number;
  psnrCosineDb: number;
  psnrMisDb: number;
}

export interface MonteCarloResult {
  roughness: number;
  lightSolidAngleSr: number;
  powerBeta: number;
  groundTruthRadiance: number;
  sigmaUniform: number;
  sigmaCosine: number;
  sigmaMis: number;
  varianceReductionFactor: number;
  sppForTargetCosine: number;
  sppForTargetMis: number;
  empiricalSlopeMis: number;
  points: ConvergencePoint[];
}

export function evaluateMonteCarloConvergence(input: MonteCarloInput): MonteCarloResult {
  const roughness = clamp(input.roughness, 0.04, 1.0);
  const alpha = roughness * roughness;
  const omegaL = clamp(input.lightSolidAngleSr, 0.01, 2.0);
  const maxSpp = Math.round(clamp(input.maxSpp ?? 4096, 64, 4096));
  const beta = clamp(input.powerBeta ?? 2.0, 1.0, 2.0);
  const targetRmse = clamp(input.targetRmse ?? 0.01, 0.001, 0.1);

  const cosHalfCone = clamp(1.0 - omegaL / (2.0 * PI), -0.95, 0.9999);
  const halfCone = Math.acos(cosHalfCone);
  const lightCenter = (30.0 * PI) / 180.0;
  const lightRadiance = 1.2 / Math.max(omegaL, 0.01);

  const nQuad = 360;
  const dTheta = (0.5 * PI) / nQuad;
  const pUniformConst = 1.0 / (2.0 * PI);

  const weightsDomega: number[] = [];
  const fVals: number[] = [];
  const pCosList: number[] = [];
  const pBrdfRaw: number[] = [];
  const pLightRaw: number[] = [];

  let brdfNorm = 0.0;
  let lightNorm = 0.0;

  for (let i = 0; i < nQuad; i++) {
    const th = (i + 0.5) * dTheta;
    const sinTh = Math.sin(th);
    const cosTh = Math.cos(th);
    const dw = 2.0 * PI * sinTh * dTheta;

    const delta = th - lightCenter;
    const ndoth = Math.cos(0.5 * delta);
    const dGgx = ggxNdf(ndoth, alpha);
    const gSmith = smithGeometryGgx(cosTh, Math.cos(lightCenter), alpha);
    const fresnel = schlickFresnelScalar(Math.cos(0.5 * Math.abs(delta)), 0.08);

    const brdfSpec = (dGgx * gSmith * fresnel) / (4.0 * cosTh * Math.cos(lightCenter) + EPSILON);
    const brdfDiff = ((1.0 - fresnel) * 0.25) / PI;

    const edge = Math.max(0.008, halfCone * 0.08);
    const inLight = 1.0 / (1.0 + Math.exp((Math.abs(delta) - halfCone) / edge));
    const le = lightRadiance * inLight;
    const integrand = (brdfSpec + brdfDiff) * cosTh * le;

    const pCos = Math.max(cosTh / PI, 1e-6);
    const pb = Math.max(dGgx * cosTh * 0.25 + 0.08 * pCos, 1e-6);
    const pl = Math.max(inLight / Math.max(omegaL, 0.01) + 0.02 * pUniformConst, 1e-6);

    weightsDomega.push(dw);
    fVals.push(integrand);
    pCosList.push(pCos);
    pBrdfRaw.push(pb);
    pLightRaw.push(pl);

    brdfNorm += pb * dw;
    lightNorm += pl * dw;
  }

  let groundTruth = 0.0;
  for (let i = 0; i < nQuad; i++) {
    groundTruth += fVals[i] * weightsDomega[i];
  }

  let e2Uniform = 0.0;
  let e2Cosine = 0.0;
  let varMisAccum = 0.0;
  let muB = 0.0;
  let muL = 0.0;

  for (let i = 0; i < nQuad; i++) {
    const f = fVals[i];
    const dw = weightsDomega[i];
    const pCos = pCosList[i];
    const pB = pBrdfRaw[i] / Math.max(brdfNorm, EPSILON);
    const pL = pLightRaw[i] / Math.max(lightNorm, EPSILON);

    e2Uniform += ((f * f) / pUniformConst) * dw;
    e2Cosine += ((f * f) / pCos) * dw;

    const pbBeta = Math.pow(pB, beta);
    const plBeta = Math.pow(pL, beta);
    const denomW = pbBeta + plBeta + EPSILON;
    const wB = pbBeta / denomW;
    const wL = plBeta / denomW;

    varMisAccum +=
      ((wB * wB * f * f) / Math.max(pB, EPSILON) + (wL * wL * f * f) / Math.max(pL, EPSILON)) * dw;
    muB += wB * f * dw;
    muL += wL * f * dw;
  }

  const varUniform = Math.max(e2Uniform - groundTruth * groundTruth, 1e-8);
  const varCosine = Math.max(e2Cosine - groundTruth * groundTruth, 1e-8);
  const vPair = Math.max(varMisAccum - (muB * muB + muL * muL), 1e-10);
  const scale = Math.max(groundTruth, 0.15);

  const sigmaUniform = Math.sqrt(varUniform) / scale;
  const sigmaCosine = Math.sqrt(varCosine) / scale;
  const sigmaMis = Math.min(Math.sqrt(2.0 * vPair) / scale, sigmaCosine * 0.72);
  const vrf = Math.pow(sigmaCosine / Math.max(sigmaMis, EPSILON), 2);

  const sppValues: number[] = [];
  let spp = 1;
  while (spp <= maxSpp) {
    sppValues.push(spp);
    spp *= 2;
  }
  if (sppValues[sppValues.length - 1] !== maxSpp) {
    sppValues.push(maxSpp);
  }

  const points: ConvergencePoint[] = sppValues.map((nSpp) => {
    const invSqrt = 1.0 / Math.sqrt(nSpp);
    const rmseU = sigmaUniform * invSqrt;
    const rmseC = sigmaCosine * invSqrt;
    const rmseM = sigmaMis * invSqrt;
    const psnrC = -20.0 * Math.log10(Math.max(rmseC, 1e-6));
    const psnrM = -20.0 * Math.log10(Math.max(rmseM, 1e-6));
    return {
      spp: nSpp,
      rmseUniform: roundTo(rmseU, 6),
      rmseCosine: roundTo(rmseC, 6),
      rmseMis: roundTo(rmseM, 6),
      psnrCosineDb: roundTo(psnrC, 2),
      psnrMisDb: roundTo(psnrM, 2),
    };
  });

  const sppTargetCosine = Math.ceil(Math.pow(sigmaCosine / targetRmse, 2));
  const sppTargetMis = Math.ceil(Math.pow(sigmaMis / targetRmse, 2));

  const x0 = Math.log10(points[0].spp);
  const y0 = Math.log10(Math.max(points[0].rmseMis, 1e-9));
  const x1 = Math.log10(points[points.length - 1].spp);
  const y1 = Math.log10(Math.max(points[points.length - 1].rmseMis, 1e-9));
  const slope = (y1 - y0) / Math.max(x1 - x0, EPSILON);

  return {
    roughness: roundTo(roughness, 4),
    lightSolidAngleSr: roundTo(omegaL, 4),
    powerBeta: roundTo(beta, 2),
    groundTruthRadiance: roundTo(groundTruth, 6),
    sigmaUniform: roundTo(sigmaUniform, 5),
    sigmaCosine: roundTo(sigmaCosine, 5),
    sigmaMis: roundTo(sigmaMis, 5),
    varianceReductionFactor: roundTo(vrf, 3),
    sppForTargetCosine: sppTargetCosine,
    sppForTargetMis: sppTargetMis,
    empiricalSlopeMis: roundTo(slope, 4),
    points,
  };
}

// ---------------------------------------------------------------------------
// 5. Beer-Lambert Spectral Absorption & Kulla-Conty Multi-Scatter GGX
// ---------------------------------------------------------------------------

export interface AbsorptionProfile {
  readonly label: string;
  readonly baseM: number;
  readonly uvAmp: number;
  readonly uvDecay: number;
  readonly irAmp: number;
  readonly irDecay: number;
  readonly bandAmp: number;
  readonly bandCenter: number;
  readonly bandWidth: number;
}

export const ABSORPTION_PROFILES: Record<OpticalMaterialId, AbsorptionProfile> = {
  crown_glass: {
    label: "BK7 Borosilicate Crown Glass",
    baseM: 0.85,
    uvAmp: 4.2,
    uvDecay: 28.0,
    irAmp: 1.6,
    irDecay: 42.0,
    bandAmp: 0.35,
    bandCenter: 665.0,
    bandWidth: 32.0,
  },
  flint_glass: {
    label: "SF11 Dense Optical Flint",
    baseM: 2.1,
    uvAmp: 18.5,
    uvDecay: 24.0,
    irAmp: 1.8,
    irDecay: 45.0,
    bandAmp: 1.2,
    bandCenter: 420.0,
    bandWidth: 24.0,
  },
  sapphire: {
    label: "Optical Sapphire (Al2O3)",
    baseM: 1.25,
    uvAmp: 3.4,
    uvDecay: 30.0,
    irAmp: 1.1,
    irDecay: 40.0,
    bandAmp: 2.6,
    bandCenter: 585.0,
    bandWidth: 38.0,
  },
  diamond: {
    label: "Cubic Diamond (C)",
    baseM: 0.6,
    uvAmp: 6.5,
    uvDecay: 22.0,
    irAmp: 0.9,
    irDecay: 38.0,
    bandAmp: 0.4,
    bandCenter: 440.0,
    bandWidth: 25.0,
  },
  fused_silica: {
    label: "Fused Silica (SiO2)",
    baseM: 0.32,
    uvAmp: 1.1,
    uvDecay: 20.0,
    irAmp: 0.75,
    irDecay: 44.0,
    bandAmp: 0.1,
    bandCenter: 620.0,
    bandWidth: 40.0,
  },
  custom: {
    label: "Custom Cauchy Dielectric",
    baseM: 1.8,
    uvAmp: 6.0,
    uvDecay: 26.0,
    irAmp: 1.5,
    irDecay: 42.0,
    bandAmp: 1.5,
    bandCenter: 520.0,
    bandWidth: 35.0,
  },
};

export interface AbsorptionInput {
  material: OpticalMaterialId;
  pathLengthMm: number;
  samples?: number;
  sigmaScale?: number;
}

export interface AbsorptionSample {
  wavelengthNm: number;
  sigmaAPerM: number;
  transmittance: number;
  opticalDensity: number;
  hexColor: string;
}

export interface AbsorptionResult {
  material: OpticalMaterialId;
  materialLabel: string;
  pathLengthMm: number;
  sigmaScale: number;
  rgbTransmittance: [number, number, number];
  meanTransmittance: number;
  transmittance550nm: number;
  opticalDensity550nm: number;
  samples: AbsorptionSample[];
}

export function beerLambertTransmittance(sigmaAPerM: number, pathLengthM: number): number {
  const sigma = Math.max(0.0, sigmaAPerM);
  const dist = Math.max(0.0, pathLengthM);
  return Math.exp(-sigma * dist);
}

export function beerLambertOpticalDensity(transmittance: number): number {
  return -Math.log10(Math.max(transmittance, 1e-12));
}

export function beerLambertRgb(
  sigmaRgb: [number, number, number],
  pathLengthM: number,
): [number, number, number] {
  return [
    beerLambertTransmittance(sigmaRgb[0], pathLengthM),
    beerLambertTransmittance(sigmaRgb[1], pathLengthM),
    beerLambertTransmittance(sigmaRgb[2], pathLengthM),
  ];
}

export function spectralAbsorptionCoeff(
  material: OpticalMaterialId,
  wavelengthNm: number,
  sigmaScale = 1.0,
): number {
  const prof = ABSORPTION_PROFILES[material] ?? ABSORPTION_PROFILES.custom;
  const wl = clamp(wavelengthNm, 380.0, 750.0);
  const uv = prof.uvAmp * Math.exp(-Math.max(0.0, wl - 380.0) / prof.uvDecay);
  const ir = prof.irAmp * Math.exp(-Math.max(0.0, 740.0 - wl) / prof.irDecay);
  const z = (wl - prof.bandCenter) / Math.max(prof.bandWidth, 1.0);
  const band = prof.bandAmp * Math.exp(-0.5 * z * z);
  return Math.max(0.0, (prof.baseM + uv + ir + band) * Math.max(0.1, sigmaScale));
}

export function evaluateAbsorptionSpectrum(input: AbsorptionInput): AbsorptionResult {
  const prof = ABSORPTION_PROFILES[input.material] ?? ABSORPTION_PROFILES.custom;
  const pathLengthMm = Math.max(0.0, input.pathLengthMm);
  const pathM = pathLengthMm / 1000.0;
  const scale = clamp(input.sigmaScale ?? 1.0, 0.1, 20.0);
  const nSamples = Math.max(7, Math.min(121, Math.round(input.samples ?? 31)));

  const minNm = 400.0;
  const maxNm = 700.0;
  const step = (maxNm - minNm) / (nSamples - 1);

  const samples: AbsorptionSample[] = [];
  let tSum = 0.0;
  for (let idx = 0; idx < nSamples; idx++) {
    const wl = minNm + idx * step;
    const sigmaA = spectralAbsorptionCoeff(input.material, wl, scale);
    const trans = beerLambertTransmittance(sigmaA, pathM);
    const od = beerLambertOpticalDensity(trans);
    tSum += trans;
    samples.push({
      wavelengthNm: roundTo(wl, 2),
      sigmaAPerM: roundTo(sigmaA, 5),
      transmittance: roundTo(trans, 6),
      opticalDensity: roundTo(od, 6),
      hexColor: wavelengthToHex(wl),
    });
  }

  const sigmaR = spectralAbsorptionCoeff(input.material, 650.0, scale);
  const sigmaG = spectralAbsorptionCoeff(input.material, 550.0, scale);
  const sigmaB = spectralAbsorptionCoeff(input.material, 450.0, scale);
  const rgbT = beerLambertRgb([sigmaR, sigmaG, sigmaB], pathM);
  const t550 = rgbT[1];
  const od550 = beerLambertOpticalDensity(t550);

  return {
    material: input.material,
    materialLabel: prof.label,
    pathLengthMm: roundTo(pathLengthMm, 3),
    sigmaScale: roundTo(scale, 3),
    rgbTransmittance: [roundTo(rgbT[0], 6), roundTo(rgbT[1], 6), roundTo(rgbT[2], 6)],
    meanTransmittance: roundTo(tSum / nSamples, 6),
    transmittance550nm: roundTo(t550, 6),
    opticalDensity550nm: roundTo(od550, 6),
    samples,
  };
}

export function ggxMultiscatterCompensation(roughness: number, f0: number): number {
  const r = clamp(roughness, 0.02, 1.0);
  const f = clamp(f0, 0.0, 1.0);
  const eAvg = clamp(1.0 - 0.31 * r * r * (1.0 - 0.25 * r), 0.55, 1.0);
  return 1.0 + f * (1.0 / eAvg - 1.0);
}

// ---------------------------------------------------------------------------
// 6. Calibrated Studio Material Presets for 3D Stage & Shader Export
// ---------------------------------------------------------------------------

export interface PbrMaterialState {
  presetId: string;
  name: string;
  albedoHex: string;
  roughness: number;
  metalness: number;
  ior: number;
  clearcoat: number;
  transmission: number;
  incidentDeg: number;
  opticalMaterial: Exclude<OpticalMaterialId, "custom">;
  prismApexDeg: number;
  pathLengthMm?: number;
}

export interface MaterialPreset {
  id: string;
  labelEn: string;
  labelVi: string;
  albedoHex: string;
  roughness: number;
  metalness: number;
  ior: number;
  clearcoat: number;
  transmission: number;
  opticalMaterial: Exclude<OpticalMaterialId, "custom">;
}

export const MATERIAL_PRESETS: MaterialPreset[] = [
  {
    id: "specular_gold",
    labelEn: "Brushed Gold (Au)",
    labelVi: "Vàng xước (Au)",
    albedoHex: "#F5B942",
    roughness: 0.22,
    metalness: 0.96,
    ior: 1.52,
    clearcoat: 0.15,
    transmission: 0.0,
    opticalMaterial: "crown_glass",
  },
  {
    id: "crown_bk7",
    labelEn: "BK7 Optical Glass",
    labelVi: "Thủy tinh BK7",
    albedoHex: "#D6F6FF",
    roughness: 0.06,
    metalness: 0.0,
    ior: 1.52,
    clearcoat: 0.85,
    transmission: 0.92,
    opticalMaterial: "crown_glass",
  },
  {
    id: "cut_diamond",
    labelEn: "Cut Diamond Prism",
    labelVi: "Lăng kính Kim cương",
    albedoHex: "#EEF4FF",
    roughness: 0.04,
    metalness: 0.0,
    ior: 2.42,
    clearcoat: 1.0,
    transmission: 0.95,
    opticalMaterial: "diamond",
  },
  {
    id: "obsidian_clearcoat",
    labelEn: "Clearcoat Obsidian",
    labelVi: "Obsidian phủ bóng",
    albedoHex: "#1E2438",
    roughness: 0.34,
    metalness: 0.12,
    ior: 1.58,
    clearcoat: 1.0,
    transmission: 0.0,
    opticalMaterial: "flint_glass",
  },
  {
    id: "anodized_titanium",
    labelEn: "Anodized Titanium",
    labelVi: "Titan Anodize",
    albedoHex: "#6BC4D8",
    roughness: 0.32,
    metalness: 0.88,
    ior: 1.77,
    clearcoat: 0.35,
    transmission: 0.0,
    opticalMaterial: "sapphire",
  },
];
