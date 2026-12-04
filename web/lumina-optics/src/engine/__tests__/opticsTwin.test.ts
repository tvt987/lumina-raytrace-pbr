import { describe, expect, it } from "vitest";
import {
  CAUCHY_PRESETS,
  MATERIAL_PRESETS,
  cauchyIor,
  dielectricF0FromIor,
  evaluateBrdfSlice,
  evaluateBvhBenchmark,
  evaluateDispersion,
  evaluateMonteCarloConvergence,
  exactDielectricFresnel,
  generateSahBvhWireframeNodes,
  ggxNdf,
  hexToLinearRgb,
  schlickFresnelScalar,
  smithG1Ggx,
  smithGeometryGgx,
  wavelengthToHex,
} from "../opticsTwin";

describe("Cook-Torrance GGX Microfacet BRDF", () => {
  it("computes F0 = 0.04 for glass IOR 1.5", () => {
    expect(dielectricF0FromIor(1.5)).toBeCloseTo(0.04, 6);
  });

  it("computes F0 near 0.172 for diamond IOR 2.417", () => {
    const f0 = dielectricF0FromIor(2.417);
    expect(f0).toBeGreaterThan(0.171);
    expect(f0).toBeLessThan(0.174);
  });

  it("returns F0 = 0 for vacuum/air IOR 1.0", () => {
    expect(dielectricF0FromIor(1.0)).toBeCloseTo(0.0, 9);
  });

  it("matches exact analytical GGX peak 1/(pi * alpha^2) at NdotH = 1", () => {
    for (const alpha of [0.04, 0.16, 0.5, 1.0]) {
      expect(ggxNdf(1.0, alpha)).toBeCloseTo(1 / (Math.PI * alpha * alpha), 4);
    }
  });

  it("decreases monotonically as half-vector tilts away from normal", () => {
    expect(ggxNdf(1.0, 0.15)).toBeGreaterThan(ggxNdf(0.85, 0.15));
    expect(ggxNdf(0.85, 0.15)).toBeGreaterThan(ggxNdf(0.5, 0.15));
    expect(ggxNdf(0.5, 0.15)).toBeGreaterThan(ggxNdf(0.1, 0.15));
  });

  it("sharpens peak NDF as roughness decreases", () => {
    expect(ggxNdf(1.0, 0.04)).toBeGreaterThan(ggxNdf(1.0, 0.25));
    expect(ggxNdf(1.0, 0.25)).toBeGreaterThan(ggxNdf(1.0, 0.8));
  });

  it("keeps Smith G1 within [0, 1] and equal to 1 at normal incidence", () => {
    expect(smithG1Ggx(0.5, 0.3)).toBeGreaterThan(0);
    expect(smithG1Ggx(0.5, 0.3)).toBeLessThanOrEqual(1);
    expect(smithG1Ggx(1.0, 0.3)).toBeCloseTo(1.0, 5);
    expect(smithG1Ggx(0.0, 0.3)).toBe(0);
  });

  it("enforces Smith G symmetry G(v,l) === G(l,v) and grazing drop", () => {
    expect(smithGeometryGgx(0.3, 0.8, 0.25)).toBeCloseTo(smithGeometryGgx(0.8, 0.3, 0.25), 8);
    expect(smithGeometryGgx(0.9, 0.9, 0.25)).toBeGreaterThan(smithGeometryGgx(0.15, 0.9, 0.25));
  });

  it("matches Schlick Fresnel endpoints F(1)=F0 and F(0)=1", () => {
    expect(schlickFresnelScalar(1.0, 0.04)).toBeCloseTo(0.04, 7);
    expect(schlickFresnelScalar(0.0, 0.04)).toBeCloseTo(1.0, 7);
    expect(schlickFresnelScalar(0.2, 0.04)).toBeGreaterThan(schlickFresnelScalar(0.8, 0.04));
  });

  it("locates specular peak near mirror reflection angle", () => {
    const res = evaluateBrdfSlice({
      roughness: 0.12,
      metallic: 0.8,
      ior: 1.5,
      incidentDeg: 40,
      albedo: [0.95, 0.72, 0.28],
      samples: 181,
    });
    expect(Math.abs(res.specularPeakDeg - 40)).toBeLessThanOrEqual(2.5);
  });

  it("suppresses diffuse term completely for metallic = 1.0", () => {
    const res = evaluateBrdfSlice({
      roughness: 0.25,
      metallic: 1.0,
      ior: 1.5,
      incidentDeg: 30,
      albedo: [0.9, 0.7, 0.3],
    });
    expect(res.slice.every((p) => p.diffuseLuma === 0)).toBe(true);
  });

  it("conserves energy for calibrated dielectrics", () => {
    const res = evaluateBrdfSlice({
      roughness: 0.35,
      metallic: 0.0,
      ior: 1.5,
      incidentDeg: 35,
      albedo: [0.8, 0.8, 0.8],
    });
    expect(res.energyConserving).toBe(true);
    expect(res.hemisphericalAlbedoEst).toBeGreaterThan(0);
    expect(res.hemisphericalAlbedoEst).toBeLessThanOrEqual(1);
  });

  it("interpolates F0 RGB from dielectric base to albedo with metalness", () => {
    const d = evaluateBrdfSlice({
      roughness: 0.2,
      metallic: 0.0,
      ior: 1.5,
      incidentDeg: 30,
      albedo: [0.95, 0.72, 0.28],
    });
    const m = evaluateBrdfSlice({
      roughness: 0.2,
      metallic: 1.0,
      ior: 1.5,
      incidentDeg: 30,
      albedo: [0.95, 0.72, 0.28],
    });
    expect(d.f0Rgb[0]).toBeCloseTo(0.04, 4);
    expect(m.f0Rgb[0]).toBeCloseTo(0.95, 4);
    expect(m.f0Rgb[2]).toBeCloseTo(0.28, 4);
  });

  it("converts sRGB hex colors into linear [0,1] RGB triples", () => {
    expect(hexToLinearRgb("#FFFFFF")).toEqual([1, 1, 1]);
    expect(hexToLinearRgb("#000000")).toEqual([0, 0, 0]);
    const mid = hexToLinearRgb("#808080");
    expect(mid[0]).toBeGreaterThan(0.2);
    expect(mid[0]).toBeLessThan(0.23);
  });
});

describe("Snell Refraction & Cauchy Chromatic Dispersion", () => {
  it.each(Object.keys(CAUCHY_PRESETS) as Array<keyof typeof CAUCHY_PRESETS>)(
    "exhibits normal dispersion n(400nm) > n(550nm) > n(700nm) for %s",
    (matKey) => {
      const p = CAUCHY_PRESETS[matKey];
      const n400 = cauchyIor(400, p.a, p.b, p.c);
      const n550 = cauchyIor(550, p.a, p.b, p.c);
      const n700 = cauchyIor(700, p.a, p.b, p.c);
      expect(n400).toBeGreaterThan(n550);
      expect(n550).toBeGreaterThan(n700);
      expect(n700).toBeGreaterThan(1.0);
    },
  );

  it("computes accurate Abbe numbers for Crown, Flint, and Diamond", () => {
    const crown = evaluateDispersion({ material: "crown_glass", incidentDeg: 48, prismApexDeg: 60 });
    const flint = evaluateDispersion({ material: "flint_glass", incidentDeg: 48, prismApexDeg: 60 });
    const diamond = evaluateDispersion({ material: "diamond", incidentDeg: 55, prismApexDeg: 45 });
    expect(crown.abbeNumber).toBeGreaterThan(60);
    expect(crown.abbeNumber).toBeLessThan(68);
    expect(flint.abbeNumber).toBeGreaterThan(22);
    expect(flint.abbeNumber).toBeLessThan(30);
    expect(diamond.abbeNumber).toBeGreaterThan(50);
    expect(crown.abbeNumber).toBeGreaterThan(flint.abbeNumber);
  });

  it("yields wider angular dispersion spread for SF11 Flint than BK7 Crown", () => {
    const crown = evaluateDispersion({ material: "crown_glass", incidentDeg: 50, prismApexDeg: 60 });
    const flint = evaluateDispersion({ material: "flint_glass", incidentDeg: 50, prismApexDeg: 60 });
    expect(flint.angularSpreadDeg).toBeGreaterThan(crown.angularSpreadDeg);
    expect(crown.angularSpreadDeg).toBeGreaterThan(0.5);
  });

  it("satisfies Snell law n1*sin(theta1) = n2*sin(theta2) across all 31 spectral samples", () => {
    const res = evaluateDispersion({ material: "sapphire", incidentDeg: 42, prismApexDeg: 55, samples: 31 });
    const lhs = 1.00029 * Math.sin((42 * Math.PI) / 180);
    for (const s of res.spectralSamples) {
      const rhs = s.ior * Math.sin((s.refractedDeg * Math.PI) / 180);
      expect(Math.abs(lhs - rhs)).toBeLessThan(1e-3);
    }
  });

  it("computes physical Brewster and critical TIR angles for BK7 Crown glass", () => {
    const res = evaluateDispersion({ material: "crown_glass", incidentDeg: 48, prismApexDeg: 60 });
    expect(res.brewsterAngleDeg).toBeGreaterThan(55);
    expect(res.brewsterAngleDeg).toBeLessThan(58);
    expect(res.criticalAngleDeg).toBeGreaterThan(40);
    expect(res.criticalAngleDeg).toBeLessThan(43);
  });

  it("detects Total Internal Reflection in steep diamond prism", () => {
    const res = evaluateDispersion({ material: "diamond", incidentDeg: 10, prismApexDeg: 60 });
    expect(res.tirCount).toBe(res.spectralSamples.length);
    expect(res.spectralSamples.every((s) => s.tir && s.exitDeg === null)).toBe(true);
  });

  it("matches exact dielectric Fresnel reflectance at normal incidence and TIR", () => {
    expect(exactDielectricFresnel(1.0, 1.0, 1.5)).toBeCloseTo(0.04, 5);
    expect(exactDielectricFresnel(Math.cos(Math.PI / 4), 2.4, 1.0)).toBe(1.0);
  });

  it("maps visible spectrum wavelengths to valid #RRGGBB hex codes", () => {
    for (const wl of [400, 450, 500, 550, 600, 650, 700]) {
      expect(wavelengthToHex(wl)).toMatch(/^#[0-9A-F]{6}$/);
    }
  });

  it("supports custom Cauchy coefficients", () => {
    const res = evaluateDispersion({
      material: "custom",
      cauchyA: 1.62,
      cauchyB: 0.011,
      incidentDeg: 45,
      prismApexDeg: 50,
    });
    expect(res.cauchyA).toBe(1.62);
    expect(res.cauchyB).toBe(0.011);
    expect(res.angularSpreadDeg).toBeGreaterThan(1.0);
  });
});

describe("SAH-BVH Acceleration Tree Engine", () => {
  it("shows SAH-BVH strictly beats Median-Split and Brute-Force at 1M triangles", () => {
    const res = evaluateBvhBenchmark({
      triangleCount: 1_000_000,
      cTrav: 1.0,
      cIsect: 1.5,
      maxLeafTris: 4,
      sceneSkew: 0.75,
      rayCoherence: 0.75,
    });
    const [bf, med, sah] = res.strategies;
    expect(sah.totalCostUnits).toBeLessThan(med.totalCostUnits);
    expect(sah.mraysPerSec).toBeGreaterThan(med.mraysPerSec);
    expect(res.sahVsMedianSpeedup).toBeGreaterThan(1.5);
    expect(res.sahVsBruteforceSpeedup).toBeGreaterThan(10_000);
    expect(bf.rayBoxTests).toBe(0);
  });

  it("covers full 10K to 10M scaling range across 7 benchmark points", () => {
    const res = evaluateBvhBenchmark({
      triangleCount: 2_000_000,
      cTrav: 1.0,
      cIsect: 1.5,
      maxLeafTris: 4,
      sceneSkew: 0.65,
      rayCoherence: 0.75,
    });
    expect(res.scalingCurve).toHaveLength(7);
    expect(res.scalingCurve[0].triangleCount).toBe(10_000);
    expect(res.scalingCurve[6].triangleCount).toBe(10_000_000);
  });

  it("scales Brute-Force O(N) linearly by 1000x while SAH-BVH scales logarithmically", () => {
    const res = evaluateBvhBenchmark({
      triangleCount: 1_000_000,
      cTrav: 1.0,
      cIsect: 1.5,
      maxLeafTris: 4,
      sceneSkew: 0.68,
      rayCoherence: 0.75,
    });
    const p10k = res.scalingCurve[0];
    const p10m = res.scalingCurve[6];
    expect(p10m.bruteForceCost / p10k.bruteForceCost).toBeCloseTo(1000, 1);
    expect(p10m.sahBvhCost / p10k.sahBvhCost).toBeGreaterThan(1.3);
    expect(p10m.sahBvhCost / p10k.sahBvhCost).toBeLessThan(3.0);
  });

  it("widens SAH advantage over Median-Split as spatial skew increases", () => {
    const low = evaluateBvhBenchmark({
      triangleCount: 1_000_000,
      cTrav: 1.0,
      cIsect: 1.5,
      maxLeafTris: 4,
      sceneSkew: 0.05,
      rayCoherence: 0.75,
    });
    const high = evaluateBvhBenchmark({
      triangleCount: 1_000_000,
      cTrav: 1.0,
      cIsect: 1.5,
      maxLeafTris: 4,
      sceneSkew: 0.95,
      rayCoherence: 0.75,
    });
    expect(high.sahVsMedianSpeedup).toBeGreaterThan(low.sahVsMedianSpeedup);
  });

  it("improves throughput with higher ray packet coherence", () => {
    const lowC = evaluateBvhBenchmark({
      triangleCount: 1_000_000,
      cTrav: 1.0,
      cIsect: 1.5,
      maxLeafTris: 4,
      sceneSkew: 0.65,
      rayCoherence: 0.25,
    });
    const highC = evaluateBvhBenchmark({
      triangleCount: 1_000_000,
      cTrav: 1.0,
      cIsect: 1.5,
      maxLeafTris: 4,
      sceneSkew: 0.65,
      rayCoherence: 0.95,
    });
    expect(highC.strategies[2].mraysPerSec).toBeGreaterThan(lowC.strategies[2].mraysPerSec);
  });

  it("generates nested 3D SAH-BVH AABB hierarchy strictly contained inside parents", () => {
    const nodes = generateSahBvhWireframeNodes(500_000, 0.65, 1.0, 1.5, 3);
    expect(nodes).toHaveLength(15);
    const byId = new Map(nodes.map((n) => [n.id, n]));
    for (const node of nodes) {
      if (node.id === "root") continue;
      const parentId = node.id.slice(0, node.id.lastIndexOf("."));
      const parent = byId.get(parentId)!;
      for (let ax = 0; ax < 3; ax++) {
        expect(node.minBound[ax]).toBeGreaterThanOrEqual(parent.minBound[ax] - 1e-4);
        expect(node.maxBound[ax]).toBeLessThanOrEqual(parent.maxBound[ax] + 1e-4);
        expect(node.minBound[ax]).toBeLessThan(node.maxBound[ax]);
      }
    }
  });

  it("preserves exact total triangle count across BVH leaf nodes", () => {
    const nodes = generateSahBvhWireframeNodes(400_000, 0.6, 1.0, 1.5, 3);
    const leafSum = nodes.filter((n) => n.isLeaf).reduce((acc, n) => acc + n.triCount, 0);
    expect(leafSum).toBe(400_000);
  });
});

describe("Monte Carlo Variance / Veach MIS Convergence", () => {
  it("achieves strictly lower variance for Veach MIS vs Cosine and Uniform", () => {
    const res = evaluateMonteCarloConvergence({
      roughness: 0.14,
      lightSolidAngleSr: 0.08,
      maxSpp: 4096,
      powerBeta: 2.0,
    });
    expect(res.sigmaMis).toBeLessThan(res.sigmaCosine);
    expect(res.sigmaMis).toBeLessThan(res.sigmaUniform);
    expect(res.varianceReductionFactor).toBeGreaterThan(1.5);
  });

  it("halves RMSE when SPP quadruples (exact 1/sqrt(N) Monte Carlo law)", () => {
    const res = evaluateMonteCarloConvergence({ roughness: 0.2, lightSolidAngleSr: 0.15, maxSpp: 4096 });
    const p1 = res.points.find((p) => p.spp === 1)!;
    const p4 = res.points.find((p) => p.spp === 4)!;
    const p64 = res.points.find((p) => p.spp === 64)!;
    expect(p4.rmseMis).toBeCloseTo(p1.rmseMis / 2, 3);
    expect(p64.rmseMis).toBeCloseTo(p1.rmseMis / 8, 3);
  });

  it("maintains exact -0.50 log-log convergence slope", () => {
    const res = evaluateMonteCarloConvergence({ roughness: 0.25, lightSolidAngleSr: 0.18, maxSpp: 4096 });
    expect(res.empiricalSlopeMis).toBeCloseTo(-0.5, 2);
  });

  it("monotonically increases PSNR with SPP from 1 to 4096", () => {
    const res = evaluateMonteCarloConvergence({ roughness: 0.3, lightSolidAngleSr: 0.2, maxSpp: 4096 });
    expect(res.points[0].spp).toBe(1);
    expect(res.points[res.points.length - 1].spp).toBe(4096);
    for (let i = 0; i < res.points.length - 1; i++) {
      expect(res.points[i + 1].psnrMisDb).toBeGreaterThan(res.points[i].psnrMisDb);
    }
  });

  it("requires significantly fewer MIS samples to hit target RMSE", () => {
    const res = evaluateMonteCarloConvergence({
      roughness: 0.12,
      lightSolidAngleSr: 0.06,
      targetRmse: 0.01,
    });
    expect(res.sppForTargetMis).toBeLessThan(res.sppForTargetCosine);
    expect(res.varianceReductionFactor).toBeGreaterThan(4.0);
  });

  it("ships 5 calibrated studio material presets with valid ranges", () => {
    expect(MATERIAL_PRESETS).toHaveLength(5);
    for (const p of MATERIAL_PRESETS) {
      expect(p.roughness).toBeGreaterThanOrEqual(0.02);
      expect(p.roughness).toBeLessThanOrEqual(1.0);
      expect(p.ior).toBeGreaterThanOrEqual(1.0);
      expect(CAUCHY_PRESETS[p.opticalMaterial]).toBeDefined();
    }
  });
});
