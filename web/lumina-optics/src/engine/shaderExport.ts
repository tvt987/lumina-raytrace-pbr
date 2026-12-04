/**
 * Production Shader & Scene-Description Exporter
 * Generates calibrated GLSL 450, WebGPU WGSL, and OpenUSD / MaterialX (.usda) artifacts
 * directly from the active PBR Material Calibration Stage parameters.
 */

import {
  CAUCHY_PRESETS,
  dielectricF0FromIor,
  hexToLinearRgb,
  type PbrMaterialState,
} from "./opticsTwin";

export type ExportFormat = "glsl" | "wgsl" | "usd";

export interface ExportArtifact {
  format: ExportFormat;
  filename: string;
  mimeType: string;
  code: string;
}

function fmt(n: number, digits = 4): string {
  return n.toFixed(digits);
}

export function generateGlsl450Shader(mat: PbrMaterialState): ExportArtifact {
  const [r, g, b] = hexToLinearRgb(mat.albedoHex);
  const f0 = dielectricF0FromIor(mat.ior);
  const cauchy = CAUCHY_PRESETS[mat.opticalMaterial];

  const code = `#version 450 core
// Lumina Raytrace PBR v3.0 — Calibrated Cook-Torrance GGX + Cauchy Dispersion Shader
// Preset: ${mat.name} | Optical Medium: ${cauchy.label}

layout(location = 0) in vec3 vWorldPos;
layout(location = 1) in vec3 vNormal;
layout(location = 2) in vec3 vViewDir;

layout(location = 0) out vec4 fragColor;

layout(std140, binding = 0) uniform LightParams {
    vec3 uLightDir;
    vec3 uLightRadiance;
};

const float PI = 3.14159265359;
const vec3  BASE_ALBEDO    = vec3(${fmt(r)}, ${fmt(g)}, ${fmt(b)});
const float ROUGHNESS      = ${fmt(mat.roughness)};
const float METALNESS      = ${fmt(mat.metalness)};
const float IOR            = ${fmt(mat.ior)};
const float CLEARCOAT      = ${fmt(mat.clearcoat)};
const float TRANSMISSION   = ${fmt(mat.transmission)};
const float F0_DIELECTRIC  = ${fmt(f0, 5)};
const vec3  CAUCHY_ABC     = vec3(${fmt(cauchy.a, 4)}, ${fmt(cauchy.b, 5)}, ${fmt(cauchy.c, 5)});

float D_GGX(float NdotH, float alpha) {
    float a2 = alpha * alpha;
    float denom = (NdotH * NdotH) * (a2 - 1.0) + 1.0;
    return a2 / max(PI * denom * denom, 1e-7);
}

float G1_SmithGGX(float NdotX, float alpha) {
    float a2 = alpha * alpha;
    return (2.0 * NdotX) / (NdotX + sqrt(a2 + (1.0 - a2) * NdotX * NdotX) + 1e-7);
}

float G_Smith(float NdotV, float NdotL, float alpha) {
    return G1_SmithGGX(NdotV, alpha) * G1_SmithGGX(NdotL, alpha);
}

vec3 F_Schlick(float VdotH, vec3 F0) {
    float c = clamp(1.0 - VdotH, 0.0, 1.0);
    float c5 = c * c * c * c * c;
    return F0 + (vec3(1.0) - F0) * c5;
}

float cauchyIOR(float lambdaUm) {
    float l2 = lambdaUm * lambdaUm;
    return CAUCHY_ABC.x + CAUCHY_ABC.y / l2 + CAUCHY_ABC.z / (l2 * l2);
}

void main() {
    vec3 N = normalize(vNormal);
    vec3 V = normalize(vViewDir);
    vec3 L = normalize(uLightDir);
    vec3 H = normalize(V + L);

    float NdotV = max(dot(N, V), 1e-4);
    float NdotL = max(dot(N, L), 1e-4);
    float NdotH = max(dot(N, H), 0.0);
    float VdotH = max(dot(V, H), 0.0);

    float alpha = max(ROUGHNESS, 0.02) * max(ROUGHNESS, 0.02);
    vec3  F0    = mix(vec3(F0_DIELECTRIC), BASE_ALBEDO, METALNESS);

    float D = D_GGX(NdotH, alpha);
    float G = G_Smith(NdotV, NdotL, alpha);
    vec3  F = F_Schlick(VdotH, F0);

    vec3 specular = (D * G * F) / max(4.0 * NdotV * NdotL, 1e-5);
    vec3 kD = (vec3(1.0) - F) * (1.0 - METALNESS) * (1.0 - TRANSMISSION);
    vec3 diffuse = kD * BASE_ALBEDO / PI;

    // Clearcoat microfacet lobe (IOR 1.5, fixed crisp roughness 0.08)
    float Dc = D_GGX(NdotH, 0.0064);
    float Gc = G_Smith(NdotV, NdotL, 0.0064);
    float Fc = 0.04 + 0.96 * pow(1.0 - VdotH, 5.0);
    vec3  coat = vec3((Dc * Gc * Fc) / max(4.0 * NdotV * NdotL, 1e-5)) * CLEARCOAT;

    // Spectral Cauchy RGB refraction preview indices (650nm, 550nm, 450nm)
    vec3 iorRGB = vec3(cauchyIOR(0.650), cauchyIOR(0.550), cauchyIOR(0.450));
    vec3 refractTint = mix(vec3(1.0), iorRGB / IOR, TRANSMISSION * 0.25);

    vec3 Lo = ((diffuse + specular) * refractTint + coat) * uLightRadiance * NdotL;
    vec3 mapped = Lo / (Lo + vec3(1.0));
    fragColor = vec4(pow(mapped, vec3(1.0 / 2.2)), 1.0);
}
`;

  return {
    format: "glsl",
    filename: `lumina_${mat.presetId}_ggx.frag.glsl`,
    mimeType: "text/plain;charset=utf-8",
    code,
  };
}

export function generateWgslShader(mat: PbrMaterialState): ExportArtifact {
  const [r, g, b] = hexToLinearRgb(mat.albedoHex);
  const f0 = dielectricF0FromIor(mat.ior);
  const cauchy = CAUCHY_PRESETS[mat.opticalMaterial];

  const code = `// Lumina Raytrace PBR v3.0 — WebGPU WGSL Cook-Torrance GGX Material Module
// Preset: ${mat.name} | Cauchy Medium: ${cauchy.label}

struct MaterialUniforms {
    baseAlbedo: vec3<f32>,
    roughness: f32,
    metalness: f32,
    ior: f32,
    clearcoat: f32,
    transmission: f32,
};

struct FragmentInput {
    @location(0) worldPos: vec3<f32>,
    @location(1) normal: vec3<f32>,
    @location(2) viewDir: vec3<f32>,
};

@group(0) @binding(0) var<uniform> uLightDir: vec3<f32>;
@group(0) @binding(1) var<uniform> uLightRadiance: vec3<f32>;

const PI: f32 = 3.14159265359;
const CALIBRATED_MAT = MaterialUniforms(
    vec3<f32>(${fmt(r)}, ${fmt(g)}, ${fmt(b)}),
    ${fmt(mat.roughness)},
    ${fmt(mat.metalness)},
    ${fmt(mat.ior)},
    ${fmt(mat.clearcoat)},
    ${fmt(mat.transmission)},
);
const F0_DIELECTRIC: f32 = ${fmt(f0, 5)};

fn d_ggx(ndoth: f32, alpha: f32) -> f32 {
    let a2 = alpha * alpha;
    let denom = ndoth * ndoth * (a2 - 1.0) + 1.0;
    return a2 / max(PI * denom * denom, 1e-7);
}

fn g1_smith(ndotx: f32, alpha: f32) -> f32 {
    let a2 = alpha * alpha;
    return (2.0 * ndotx) / (ndotx + sqrt(a2 + (1.0 - a2) * ndotx * ndotx) + 1e-7);
}

fn f_schlick(vdoth: f32, f0: vec3<f32>) -> vec3<f32> {
    let c = clamp(1.0 - vdoth, 0.0, 1.0);
    let c5 = c * c * c * c * c;
    return f0 + (vec3<f32>(1.0) - f0) * c5;
}

@fragment
fn fs_main(in: FragmentInput) -> @location(0) vec4<f32> {
    let n = normalize(in.normal);
    let v = normalize(in.viewDir);
    let l = normalize(uLightDir);
    let h = normalize(v + l);

    let ndotv = max(dot(n, v), 1e-4);
    let ndotl = max(dot(n, l), 1e-4);
    let ndoth = max(dot(n, h), 0.0);
    let vdoth = max(dot(v, h), 0.0);

    let alpha = CALIBRATED_MAT.roughness * CALIBRATED_MAT.roughness;
    let f0 = mix(vec3<f32>(F0_DIELECTRIC), CALIBRATED_MAT.baseAlbedo, CALIBRATED_MAT.metalness);

    let d = d_ggx(ndoth, alpha);
    let g = g1_smith(ndotv, alpha) * g1_smith(ndotl, alpha);
    let f = f_schlick(vdoth, f0);

    let spec = (d * g * f) / max(4.0 * ndotv * ndotl, 1e-5);
    let kd = (vec3<f32>(1.0) - f) * (1.0 - CALIBRATED_MAT.metalness) * (1.0 - CALIBRATED_MAT.transmission);
    let diff = kd * CALIBRATED_MAT.baseAlbedo / PI;

    let coat_f = 0.04 + 0.96 * pow(1.0 - vdoth, 5.0);
    let coat = vec3<f32>((d_ggx(ndoth, 0.0064) * g1_smith(ndotv, 0.0064) * g1_smith(ndotl, 0.0064) * coat_f)
        / max(4.0 * ndotv * ndotl, 1e-5)) * CALIBRATED_MAT.clearcoat;

    let radiance = (diff + spec + coat) * uLightRadiance * ndotl;
    let aces = radiance / (radiance + vec3<f32>(1.0));
    return vec4<f32>(pow(aces, vec3<f32>(1.0 / 2.2)), 1.0);
}
`;

  return {
    format: "wgsl",
    filename: `lumina_${mat.presetId}_ggx.wgsl`,
    mimeType: "text/plain;charset=utf-8",
    code,
  };
}

export function generateUsdMaterialX(mat: PbrMaterialState): ExportArtifact {
  const [r, g, b] = hexToLinearRgb(mat.albedoHex);
  const f0 = dielectricF0FromIor(mat.ior);
  const cauchy = CAUCHY_PRESETS[mat.opticalMaterial];
  const safeName = mat.presetId.replace(/[^a-zA-Z0-9_]/g, "_");

  const code = `#usda 1.0
(
    doc = "Lumina Raytrace PBR v3.0 — Calibrated OpenUSD + MaterialX Standard Surface"
    defaultPrim = "LuminaStage"
    metersPerUnit = 1.0
    upAxis = "Y"
)

def Xform "LuminaStage"
{
    def Scope "Materials"
    {
        def Material "Mat_${safeName}"
        {
            token outputs:surface.connect = </LuminaStage/Materials/Mat_${safeName}/UsdPreviewSurface.outputs:surface>
            token outputs:mtlx:surface.connect = </LuminaStage/Materials/Mat_${safeName}/MtlxStandardSurface.outputs:out>

            def Shader "UsdPreviewSurface"
            {
                uniform token info:id = "UsdPreviewSurface"
                color3f inputs:diffuseColor = (${fmt(r)}, ${fmt(g)}, ${fmt(b)})
                float inputs:roughness = ${fmt(mat.roughness)}
                float inputs:metallic = ${fmt(mat.metalness)}
                float inputs:ior = ${fmt(mat.ior)}
                float inputs:clearcoat = ${fmt(mat.clearcoat)}
                float inputs:clearcoatRoughness = 0.0800
                float inputs:opacity = ${fmt(1.0 - mat.transmission * 0.85)}
                token outputs:surface
            }

            def Shader "MtlxStandardSurface"
            {
                uniform token info:id = "ND_standard_surface_surfaceshader"
                color3f inputs:base_color = (${fmt(r)}, ${fmt(g)}, ${fmt(b)})
                float inputs:base = 1.0000
                float inputs:metalness = ${fmt(mat.metalness)}
                float inputs:specular = 1.0000
                float inputs:specular_roughness = ${fmt(mat.roughness)}
                float inputs:specular_IOR = ${fmt(mat.ior)}
                float inputs:coat = ${fmt(mat.clearcoat)}
                float inputs:coat_roughness = 0.0800
                float inputs:transmission = ${fmt(mat.transmission)}
                custom float lumina:f0Dielectric = ${fmt(f0, 5)}
                custom string lumina:cauchyMedium = "${cauchy.label}"
                custom double3 lumina:cauchyABC = (${fmt(cauchy.a, 4)}, ${fmt(cauchy.b, 5)}, ${fmt(cauchy.c, 5)})
                token outputs:out
            }
        }
    }
}
`;

  return {
    format: "usd",
    filename: `lumina_${safeName}_materialx.usda`,
    mimeType: "text/plain;charset=utf-8",
    code,
  };
}

export function generateExportArtifact(format: ExportFormat, mat: PbrMaterialState): ExportArtifact {
  switch (format) {
    case "glsl":
      return generateGlsl450Shader(mat);
    case "wgsl":
      return generateWgslShader(mat);
    case "usd":
      return generateUsdMaterialX(mat);
  }
}
