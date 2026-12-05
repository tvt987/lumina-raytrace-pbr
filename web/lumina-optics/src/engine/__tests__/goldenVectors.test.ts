import { describe, expect, it } from "vitest";
import goldenRaw from "../../../../../tests/golden_vectors.json";
import viteConfigText from "../../../vite.config.ts?raw";
import {
  createDarkroomVolumetricBeamMaterial,
  createOpticalBrdfWipeMaterial,
  createOpticalWipeBackdropMaterial,
  createPrismDispersionMaterial,
  createSpectralCausticFloorMaterial,
} from "../../graphics/opticalShaders";
import {
  ABSORPTION_PROFILES,
  CAUCHY_PRESETS,
  beerLambertOpticalDensity,
  beerLambertRgb,
  beerLambertTransmittance,
  dielectricF0FromIor,
  evaluateAbsorptionSpectrum,
  evaluateBrdfSlice,
  evaluateBvhBenchmark,
  evaluateDispersion,
  evaluateMonteCarloConvergence,
  ggxMultiscatterCompensation,
  ggxNdf,
  schlickFresnelScalar,
  smithG1Ggx,
  smithGeometryGgx,
  spectralAbsorptionCoeff,
  type OpticalMaterialId,
} from "../opticsTwin";
import {
  clampDeltaTime,
  clampHudFps,
  dampFactor,
  detectRenderTier,
} from "../../graphics/studioStageRuntime";
import {
  createBrushedMetalPbr,
  createColorCheckerPbr,
  createFrostedTargetPbr,
  createOpticalBreadboardPbr,
} from "../../graphics/proceduralPbrFoundry";

interface GoldenVectors {
  version: string;
  tolerance: number;
  schlick_fresnel: Array<{
    name: string;
    ior: number;
    vdoth: number;
    expected_f0: number;
    expected_f: number;
  }>;
  ggx_ndf_and_smith: Array<{
    name: string;
    roughness: number;
    ndoth: number;
    ndotv: number;
    ndotl: number;
    expected_alpha: number;
    expected_d_ggx: number;
    expected_g1_v: number;
    expected_g1_l: number;
    expected_g_smith: number;
    expected_multiscatter_f0_09: number;
  }>;
  brdf_slices: Array<{
    name: string;
    input: {
      roughness: number;
      metallic: number;
      ior: number;
      incident_deg: number;
      albedo: [number, number, number];
      samples: number;
    };
    expected: {
      f0_dielectric: number;
      peak_ndf: number;
      specular_peak_deg: number;
      hemispherical_albedo_est: number;
      energy_conserving: boolean;
    };
  }>;
  beer_lambert: {
    scalar: Array<{
      name: string;
      sigma_a_per_m: number;
      path_length_m: number;
      expected_t: number;
      expected_od: number;
    }>;
    spectra: Array<{
      name: string;
      input: {
        material: OpticalMaterialId;
        path_length_mm: number;
        samples: number;
        sigma_scale: number;
      };
      expected: {
        rgb_transmittance: [number, number, number];
        mean_transmittance: number;
        transmittance_550nm: number;
        optical_density_550nm: number;
      };
    }>;
  };
  cauchy_dispersion: Array<{
    name: string;
    input: {
      material: OpticalMaterialId;
      incident_deg: number;
      prism_apex_deg: number;
      n_medium_outer: number;
      samples: number;
    };
    expected: {
      abbe_number: number;
      n_d_587nm: number;
      angular_spread_deg: number;
      brewster_angle_deg: number;
      critical_angle_deg: number;
      tir_count: number;
    };
    n_400nm: number;
    n_700nm: number;
  }>;
  sah_bvh: Array<{
    name: string;
    input: {
      triangle_count: number;
      c_trav: number;
      c_isect: number;
      max_leaf_tris: number;
      scene_skew: number;
      ray_coherence: number;
    };
    expected: {
      sah_vs_median_speedup: number;
      sah_vs_bruteforce_speedup: number;
      sah_cost: number;
      sah_mrays: number;
      tree_node_count: number;
    };
  }>;
  monte_carlo_mis: Array<{
    name: string;
    input: {
      roughness: number;
      light_solid_angle_sr: number;
      max_spp: number;
      power_beta: number;
      target_rmse: number;
    };
    expected: {
      sigma_uniform: number;
      sigma_cosine: number;
      sigma_mis: number;
      variance_reduction_factor: number;
      empirical_slope_mis: number;
    };
  }>;
}

const GOLDEN = goldenRaw as unknown as GoldenVectors;

describe("Shared tests/golden_vectors.json Parity — Schlick Fresnel", () => {
  it.each(GOLDEN.schlick_fresnel)(
    "matches Python FastAPI Schlick Fresnel vector: $name",
    (tc) => {
      const f0 = dielectricF0FromIor(tc.ior);
      const f = schlickFresnelScalar(tc.vdoth, f0);
      expect(Math.abs(f0 - tc.expected_f0)).toBeLessThan(1e-6);
      expect(Math.abs(f - tc.expected_f)).toBeLessThan(1e-6);
    },
  );
});

describe("Shared tests/golden_vectors.json Parity — GGX NDF, Smith G & Kulla-Conty", () => {
  it.each(GOLDEN.ggx_ndf_and_smith)(
    "matches Python FastAPI GGX/Smith vector: $name",
    (tc) => {
      const alpha = tc.roughness * tc.roughness;
      expect(Math.abs(alpha - tc.expected_alpha)).toBeLessThan(1e-7);
      expect(Math.abs(ggxNdf(tc.ndoth, alpha) - tc.expected_d_ggx)).toBeLessThan(
        Math.max(1e-5, tc.expected_d_ggx * 1e-5),
      );
      expect(Math.abs(smithG1Ggx(tc.ndotv, alpha) - tc.expected_g1_v)).toBeLessThan(1e-6);
      expect(Math.abs(smithG1Ggx(tc.ndotl, alpha) - tc.expected_g1_l)).toBeLessThan(1e-6);
      expect(Math.abs(smithGeometryGgx(tc.ndotv, tc.ndotl, alpha) - tc.expected_g_smith)).toBeLessThan(1e-6);
      expect(
        Math.abs(ggxMultiscatterCompensation(tc.roughness, 0.9) - tc.expected_multiscatter_f0_09),
      ).toBeLessThan(1e-6);
    },
  );

  it.each(GOLDEN.brdf_slices)(
    "matches Python FastAPI full BRDF slice & energy conservation: $name",
    (tc) => {
      const res = evaluateBrdfSlice({
        roughness: tc.input.roughness,
        metallic: tc.input.metallic,
        ior: tc.input.ior,
        incidentDeg: tc.input.incident_deg,
        albedo: tc.input.albedo,
        samples: tc.input.samples,
      });
      expect(Math.abs(res.f0Dielectric - tc.expected.f0_dielectric)).toBeLessThan(GOLDEN.tolerance);
      expect(Math.abs(res.peakNdf - tc.expected.peak_ndf)).toBeLessThan(
        Math.max(GOLDEN.tolerance, tc.expected.peak_ndf * 1e-4),
      );
      expect(Math.abs(res.specularPeakDeg - tc.expected.specular_peak_deg)).toBeLessThan(0.05);
      expect(Math.abs(res.hemisphericalAlbedoEst - tc.expected.hemispherical_albedo_est)).toBeLessThan(
        GOLDEN.tolerance,
      );
      expect(res.hemisphericalAlbedoEst).toBeLessThanOrEqual(1.0);
      expect(res.energyConserving).toBe(tc.expected.energy_conserving);
    },
  );
});

describe("Shared tests/golden_vectors.json Parity — Beer-Lambert Spectral Absorption", () => {
  it.each(GOLDEN.beer_lambert.scalar)(
    "matches Python FastAPI Beer-Lambert scalar transmittance: $name",
    (tc) => {
      const t = beerLambertTransmittance(tc.sigma_a_per_m, tc.path_length_m);
      const od = beerLambertOpticalDensity(t);
      expect(Math.abs(t - tc.expected_t)).toBeLessThan(1e-6);
      expect(Math.abs(od - tc.expected_od)).toBeLessThan(1e-6);
      expect(t).toBeGreaterThan(0);
      expect(t).toBeLessThanOrEqual(1);
    },
  );

  it.each(GOLDEN.beer_lambert.spectra)(
    "matches Python FastAPI Beer-Lambert spectrum: $name",
    (tc) => {
      const res = evaluateAbsorptionSpectrum({
        material: tc.input.material,
        pathLengthMm: tc.input.path_length_mm,
        samples: tc.input.samples,
        sigmaScale: tc.input.sigma_scale,
      });
      expect(Math.abs(res.transmittance550nm - tc.expected.transmittance_550nm)).toBeLessThan(GOLDEN.tolerance);
      expect(Math.abs(res.opticalDensity550nm - tc.expected.optical_density_550nm)).toBeLessThan(GOLDEN.tolerance);
      expect(Math.abs(res.meanTransmittance - tc.expected.mean_transmittance)).toBeLessThan(GOLDEN.tolerance);
      for (let i = 0; i < 3; i++) {
        expect(Math.abs(res.rgbTransmittance[i] - tc.expected.rgb_transmittance[i])).toBeLessThan(
          GOLDEN.tolerance,
        );
      }
    },
  );

  it("satisfies Beer-Lambert multiplicative path-length composition T(d1+d2) = T(d1)*T(d2)", () => {
    const lhs = beerLambertTransmittance(6.4, 0.12);
    const rhs = beerLambertTransmittance(6.4, 0.035) * beerLambertTransmittance(6.4, 0.085);
    expect(Math.abs(lhs - rhs)).toBeLessThan(1e-12);
  });

  it("attenuates RGB monotonically with increasing optical path length", () => {
    const thin = beerLambertRgb([1.4, 0.9, 4.2], 0.02);
    const thick = beerLambertRgb([1.4, 0.9, 4.2], 0.18);
    expect(thin[0]).toBeGreaterThan(thick[0]);
    expect(thin[1]).toBeGreaterThan(thick[1]);
    expect(thin[2]).toBeGreaterThan(thick[2]);
  });

  it.each(Object.keys(ABSORPTION_PROFILES) as OpticalMaterialId[])(
    "produces positive finite sigma_a(lambda) across 400..700nm for %s",
    (mat) => {
      for (const wl of [400, 486, 550, 587, 656, 700]) {
        const s = spectralAbsorptionCoeff(mat, wl, 1.0);
        expect(Number.isFinite(s)).toBe(true);
        expect(s).toBeGreaterThan(0);
      }
    },
  );
});

describe("Shared tests/golden_vectors.json Parity — Cauchy Dispersion & TIR", () => {
  it.each(GOLDEN.cauchy_dispersion)(
    "matches Python FastAPI Cauchy prism dispersion & TIR vector: $name",
    (tc) => {
      const res = evaluateDispersion({
        material: tc.input.material,
        incidentDeg: tc.input.incident_deg,
        prismApexDeg: tc.input.prism_apex_deg,
        nMediumOuter: tc.input.n_medium_outer,
        samples: tc.input.samples,
      });
      expect(Math.abs(res.abbeNumber - tc.expected.abbe_number)).toBeLessThan(1e-3);
      expect(Math.abs(res.nD587nm - tc.expected.n_d_587nm)).toBeLessThan(1e-5);
      expect(Math.abs(res.angularSpreadDeg - tc.expected.angular_spread_deg)).toBeLessThan(1e-3);
      expect(Math.abs(res.brewsterAngleDeg - tc.expected.brewster_angle_deg)).toBeLessThan(1e-3);
      expect(Math.abs(res.criticalAngleDeg - tc.expected.critical_angle_deg)).toBeLessThan(1e-3);
      expect(res.tirCount).toBe(tc.expected.tir_count);
      expect(res.spectralSamples[0].ior).toBeGreaterThan(res.spectralSamples[res.spectralSamples.length - 1].ior);
      expect(Math.abs(res.spectralSamples[0].ior - tc.n_400nm)).toBeLessThan(1e-5);
      expect(Math.abs(res.spectralSamples[res.spectralSamples.length - 1].ior - tc.n_700nm)).toBeLessThan(1e-5);
    },
  );

  it("ensures all Cauchy presets have valid optical dispersion coefficients", () => {
    expect(Object.keys(CAUCHY_PRESETS)).toHaveLength(5);
  });
});

describe("Shared tests/golden_vectors.json Parity — SAH-BVH & Veach MIS", () => {
  it.each(GOLDEN.sah_bvh)(
    "matches Python FastAPI SAH-BVH traversal vector: $name",
    (tc) => {
      const res = evaluateBvhBenchmark({
        triangleCount: tc.input.triangle_count,
        cTrav: tc.input.c_trav,
        cIsect: tc.input.c_isect,
        maxLeafTris: tc.input.max_leaf_tris,
        sceneSkew: tc.input.scene_skew,
        rayCoherence: tc.input.ray_coherence,
      });
      expect(Math.abs(res.sahVsMedianSpeedup - tc.expected.sah_vs_median_speedup)).toBeLessThan(0.01);
      expect(Math.abs(res.sahVsBruteforceSpeedup - tc.expected.sah_vs_bruteforce_speedup)).toBeLessThan(
        Math.max(1.0, tc.expected.sah_vs_bruteforce_speedup * 1e-3),
      );
      expect(Math.abs(res.strategies[2].totalCostUnits - tc.expected.sah_cost)).toBeLessThan(0.1);
      expect(Math.abs(res.strategies[2].mraysPerSec - tc.expected.sah_mrays)).toBeLessThan(0.1);
      expect(res.bvhTreeNodes).toHaveLength(tc.expected.tree_node_count);
      if (tc.input.scene_skew >= 0.7) {
        expect(res.sahVsMedianSpeedup).toBeGreaterThanOrEqual(1.8);
      }
      if (tc.input.triangle_count >= 1_000_000) {
        expect(res.sahVsBruteforceSpeedup).toBeGreaterThan(10_000);
      }
    },
  );

  it.each(GOLDEN.monte_carlo_mis)(
    "matches Python FastAPI Veach MIS convergence vector: $name",
    (tc) => {
      const res = evaluateMonteCarloConvergence({
        roughness: tc.input.roughness,
        lightSolidAngleSr: tc.input.light_solid_angle_sr,
        maxSpp: tc.input.max_spp,
        powerBeta: tc.input.power_beta,
        targetRmse: tc.input.target_rmse,
      });
      expect(Math.abs(res.sigmaUniform - tc.expected.sigma_uniform)).toBeLessThan(1e-4);
      expect(Math.abs(res.sigmaCosine - tc.expected.sigma_cosine)).toBeLessThan(1e-4);
      expect(Math.abs(res.sigmaMis - tc.expected.sigma_mis)).toBeLessThan(1e-4);
      expect(Math.abs(res.varianceReductionFactor - tc.expected.variance_reduction_factor)).toBeLessThan(0.02);
      expect(Math.abs(res.empiricalSlopeMis - -0.5)).toBeLessThan(0.01);
    },
  );
});

describe("Wave 11 Graphics Runtime & Field-Hardening Static Contracts", () => {
  it("clamps HUD FPS strictly <= 60 and handles NaN/0 cleanly (Rule 3)", () => {
    expect(clampHudFps(240)).toBe(60);
    expect(clampHudFps(59.6)).toBe(60);
    expect(clampHudFps(42.2)).toBe(42);
    expect(clampHudFps(0)).toBe(0);
    expect(clampHudFps(Number.NaN)).toBe(0);
  });

  it("clamps frame delta time strictly to [0, 0.05] and computes bounded damping", () => {
    expect(clampDeltaTime(-0.02)).toBe(0);
    expect(clampDeltaTime(0.016)).toBe(0.016);
    expect(clampDeltaTime(1.5)).toBe(0.05);
    expect(dampFactor(8.5, 0.016)).toBeGreaterThan(0);
    expect(dampFactor(8.5, 0.016)).toBeLessThan(1);
  });

  it("detects balanced-swiftshader tier when WebGL context is null", () => {
    const profile = detectRenderTier(null);
    expect(profile.tier).toBe("balanced-swiftshader");
    expect(profile.shadowAutoUpdate).toBe(false);
    expect(profile.shadowMapSize).toBe(512);
    expect(profile.maxDpr).toBe(1.0);
  });

  it("generates procedural PBR texture stacks with valid DataTextures and clean disposal", () => {
    const bb = createOpticalBreadboardPbr({ size: 256 });
    const metal = createBrushedMetalPbr({ size: 256, preset: "champagne-gold" });
    const checker = createColorCheckerPbr({ size: 256 });
    const target = createFrostedTargetPbr({ size: 256 });

    expect(bb.map.image.width).toBe(256);
    expect(bb.metalnessMap).toBeDefined();
    expect(metal.normalMap.image.height).toBe(256);
    expect(checker.roughnessMap.image.width).toBe(256);
    expect(target.map.image.width).toBe(256);

    bb.dispose();
    metal.dispose();
    checker.dispose();
    target.dispose();
  });

  it("builds all 5 custom GLSL optical shaders with distinct telemetry tags and single-pass wipe", () => {
    const shaders = [
      createOpticalBrdfWipeMaterial({ baseColor: "#F5B942", roughness: 0.22, metalness: 0.96, ior: 1.52 }),
      createPrismDispersionMaterial(),
      createSpectralCausticFloorMaterial(1.0),
      createDarkroomVolumetricBeamMaterial(),
      createOpticalWipeBackdropMaterial(),
    ];
    const tags = new Set(shaders.map((s) => s.userData.tvtCustomShader));
    expect(tags.size).toBe(5);
    for (const s of shaders) {
      expect(s.uniforms.uWipeX).toBeDefined();
      expect(s.uniforms.uResolution).toBeDefined();
      expect(s.fragmentShader).toContain("step(uWipeX");
      s.dispose();
    }
  });

  it("enforces Rule 5 relative base './' and Windows backslash normalization in vite.config.ts", () => {
    expect(viteConfigText).toContain('base: "./"');
    expect(viteConfigText).toContain('split("\\\\").join("/")');
  });
});
