import { describe, expect, it } from "vitest";
import {
  generateExportArtifact,
  generateGlsl450Shader,
  generateUsdMaterialX,
  generateWgslShader,
} from "../shaderExport";
import { MATERIAL_PRESETS, type PbrMaterialState } from "../opticsTwin";
import { TRANSLATIONS } from "../../i18n/translations";

const SAMPLE_MATERIAL: PbrMaterialState = {
  presetId: "cut_diamond",
  name: "Cut Diamond Prism",
  albedoHex: "#EEF4FF",
  roughness: 0.04,
  metalness: 0.0,
  ior: 2.42,
  clearcoat: 1.0,
  transmission: 0.95,
  incidentDeg: 48,
  opticalMaterial: "diamond",
  prismApexDeg: 60,
  pathLengthMm: 35,
};

describe("Shader & OpenUSD MaterialX Exporters", () => {
  it("generates valid GLSL 450 Core Cook-Torrance GGX + Cauchy fragment shader", () => {
    const art = generateGlsl450Shader(SAMPLE_MATERIAL);
    expect(art.format).toBe("glsl");
    expect(art.filename).toBe("lumina_cut_diamond_ggx.frag.glsl");
    expect(art.code).toContain("#version 450 core");
    expect(art.code).toContain("float D_GGX(");
    expect(art.code).toContain("float G_Smith(");
    expect(art.code).toContain("vec3 F_Schlick(");
    expect(art.code).toContain("float cauchyIOR(");
    expect(art.code).toContain("const float IOR            = 2.4200;");
  });

  it("generates valid WebGPU WGSL PBR fragment module", () => {
    const art = generateWgslShader(SAMPLE_MATERIAL);
    expect(art.format).toBe("wgsl");
    expect(art.filename).toBe("lumina_cut_diamond_ggx.wgsl");
    expect(art.code).toContain("@fragment");
    expect(art.code).toContain("fn d_ggx(");
    expect(art.code).toContain("fn g1_smith(");
    expect(art.code).toContain("fn f_schlick(");
    expect(art.code).toContain("2.4200");
  });

  it("generates valid OpenUSD + MaterialX (.usda) artifact with Cauchy metadata", () => {
    const art = generateUsdMaterialX(SAMPLE_MATERIAL);
    expect(art.format).toBe("usd");
    expect(art.filename).toBe("lumina_cut_diamond_materialx.usda");
    expect(art.code).toContain("#usda 1.0");
    expect(art.code).toContain("UsdPreviewSurface");
    expect(art.code).toContain("ND_standard_surface_surfaceshader");
    expect(art.code).toContain("float inputs:ior = 2.4200");
    expect(art.code).toContain("lumina:cauchyABC");
  });

  it("dispatches all three formats cleanly through generateExportArtifact", () => {
    expect(generateExportArtifact("glsl", SAMPLE_MATERIAL).format).toBe("glsl");
    expect(generateExportArtifact("wgsl", SAMPLE_MATERIAL).format).toBe("wgsl");
    expect(generateExportArtifact("usd", SAMPLE_MATERIAL).format).toBe("usd");
  });

  it("updates exported constants dynamically across all 5 studio presets", () => {
    for (const preset of MATERIAL_PRESETS) {
      const state: PbrMaterialState = {
        presetId: preset.id,
        name: preset.labelEn,
        albedoHex: preset.albedoHex,
        roughness: preset.roughness,
        metalness: preset.metalness,
        ior: preset.ior,
        clearcoat: preset.clearcoat,
        transmission: preset.transmission,
        incidentDeg: 40,
        opticalMaterial: preset.opticalMaterial,
        prismApexDeg: 60,
      };
      const glsl = generateGlsl450Shader(state);
      expect(glsl.code).toContain(preset.roughness.toFixed(4));
      expect(glsl.code).toContain(preset.metalness.toFixed(4));
    }
  });
});

describe("Bilingual EN / VI Translation Integrity & Zero-Emoji Policy", () => {
  it("provides complete EN and VI dictionaries with identical top-level keys", () => {
    expect(Object.keys(TRANSLATIONS.en).sort()).toEqual(Object.keys(TRANSLATIONS.vi).sort());
    expect(Object.keys(TRANSLATIONS.en.nav).sort()).toEqual(Object.keys(TRANSLATIONS.vi.nav).sort());
    expect(Object.keys(TRANSLATIONS.en.stage.cameraPresets)).toEqual(["bench", "prism", "bvh", "top"]);
    expect(Object.keys(TRANSLATIONS.vi.stage.cameraPresets)).toEqual(["bench", "prism", "bvh", "top"]);
  });

  it("contains zero emoji codepoints in both EN and VI translations", () => {
    const emojiPattern = /\p{Extended_Pictographic}/u;
    expect(emojiPattern.test(JSON.stringify(TRANSLATIONS.en))).toBe(false);
    expect(emojiPattern.test(JSON.stringify(TRANSLATIONS.vi))).toBe(false);
  });

  it("differentiates EN and VI copy across studio navigation and specimens", () => {
    expect(TRANSLATIONS.en.nav.bench).not.toBe(TRANSLATIONS.vi.nav.bench);
    expect(TRANSLATIONS.en.nav.brdf).not.toBe(TRANSLATIONS.vi.nav.brdf);
    expect(TRANSLATIONS.en.nav.compare).not.toBe(TRANSLATIONS.vi.nav.compare);
    expect(TRANSLATIONS.en.stage.specimens.prism).not.toBe(TRANSLATIONS.vi.stage.specimens.prism);
  });
});
