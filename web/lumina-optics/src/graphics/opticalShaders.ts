import * as THREE from 'three';

export interface OpticalBrdfWipeOptions {
  readonly baseColor: string;
  readonly roughness: number;
  readonly metalness: number;
  readonly ior: number;
  readonly anisotropy?: number;
  readonly subsurface?: number;
}

const OPTICAL_BRDF_VERT = /* glsl */ `
  varying vec3 vWorldPos;
  varying vec3 vWorldNormal;
  varying vec2 vUv;

  void main() {
    vUv = uv;
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vWorldPos = wp.xyz;
    vWorldNormal = normalize(mat3(modelMatrix) * normal);
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

const OPTICAL_BRDF_FRAG = /* glsl */ `
  precision highp float;

  uniform vec3 uBaseColor;
  uniform float uRoughness;
  uniform float uMetalness;
  uniform float uIor;
  uniform float uAnisotropy;
  uniform float uSubsurface;
  uniform float uWipeX;
  uniform float uWipeEnabled;
  uniform float uHeatmapMix;
  uniform float uLabMode;
  uniform float uTime;
  uniform vec2 uResolution;
  uniform vec3 uKeyDir;
  uniform vec3 uKeyColor;
  uniform vec3 uRimDir;
  uniform vec3 uRimColor;
  uniform vec3 uCausticTint;

  varying vec3 vWorldPos;
  varying vec3 vWorldNormal;
  varying vec2 vUv;

  const float PI = 3.14159265359;

  float D_GGX(float ndoth, float alpha) {
    float a2 = alpha * alpha;
    float d = ndoth * ndoth * (a2 - 1.0) + 1.0;
    return a2 / max(PI * d * d, 1e-5);
  }

  float G1_Smith(float ndotx, float alpha) {
    float a2 = alpha * alpha;
    return (2.0 * ndotx) / (ndotx + sqrt(a2 + (1.0 - a2) * ndotx * ndotx) + 1e-5);
  }

  vec3 F_Schlick(float vdoth, vec3 f0) {
    float c = clamp(1.0 - vdoth, 0.0, 1.0);
    float c5 = c * c * c * c * c;
    return f0 + (vec3(1.0) - f0) * c5;
  }

  vec3 turboHeat(float t) {
    float x = clamp(t, 0.0, 1.0);
    vec3 c0 = vec3(0.08, 0.16, 0.45);
    vec3 c1 = vec3(0.11, 0.72, 0.78);
    vec3 c2 = vec3(0.96, 0.68, 0.14);
    vec3 c3 = vec3(0.95, 0.22, 0.18);
    if (x < 0.33) return mix(c0, c1, x / 0.33);
    if (x < 0.66) return mix(c1, c2, (x - 0.33) / 0.33);
    return mix(c2, c3, (x - 0.66) / 0.34);
  }

  vec3 studioEnvSample(vec3 dir, float rough, float labMode) {
    float up = clamp(dir.y * 0.5 + 0.5, 0.0, 1.0);
    vec3 ground = mix(vec3(0.06, 0.07, 0.09), vec3(0.03, 0.05, 0.09), labMode);
    vec3 horizon = mix(vec3(0.24, 0.22, 0.20), vec3(0.10, 0.16, 0.26), labMode);
    vec3 zenith = mix(vec3(0.32, 0.34, 0.38), vec3(0.12, 0.22, 0.36), labMode);
    vec3 sky = up > 0.5
      ? mix(horizon, zenith, (up - 0.5) * 2.0)
      : mix(ground, horizon, up * 2.0);

    float sharp = mix(28.0, 3.0, rough);
    float stripA = pow(max(0.0, dot(dir, normalize(vec3(0.2, 0.94, 0.24)))), sharp);
    float stripB = pow(max(0.0, dot(dir, normalize(vec3(-0.72, 0.52, -0.45)))), sharp * 0.7);
    float stripC = pow(max(0.0, dot(dir, normalize(vec3(0.75, 0.42, 0.52)))), sharp * 0.65);

    vec3 warmStrip = mix(vec3(1.55, 1.44, 1.24), vec3(1.15, 1.48, 1.72), labMode);
    vec3 coolRim = mix(vec3(0.72, 0.92, 1.25), vec3(0.25, 0.88, 1.35), labMode);
    vec3 amberKick = mix(vec3(1.25, 0.88, 0.46), vec3(1.45, 0.82, 0.24), labMode);

    return sky + warmStrip * stripA + coolRim * stripB * 0.72 + amberKick * stripC * 0.62;
  }

  void main() {
    vec3 N = normalize(vWorldNormal);
    vec3 V = normalize(cameraPosition - vWorldPos);
    vec3 L1 = normalize(uKeyDir);
    vec3 L2 = normalize(uRimDir);

    float brushLine = sin(vUv.x * 220.0 + sin(vUv.y * 42.0) * 1.4) * 0.5 + 0.5;
    float rBase = clamp(uRoughness + (brushLine - 0.5) * 0.06 * uAnisotropy, 0.03, 0.98);
    float alpha = rBase * rBase;

    float f0Diel = pow((max(uIor, 1.0) - 1.0) / (max(uIor, 1.0) + 1.0), 2.0);
    vec3 F0 = mix(vec3(f0Diel), uBaseColor, uMetalness);

    float ndotv = max(dot(N, V), 0.002);

    vec3 H1 = normalize(V + L1);
    float ndotl1 = max(dot(N, L1), 0.0);
    float ndoth1 = max(dot(N, H1), 0.0);
    float vdoth1 = max(dot(V, H1), 0.0);
    float D1 = D_GGX(ndoth1, alpha);
    float G1 = G1_Smith(ndotv, alpha) * G1_Smith(max(ndotl1, 0.002), alpha);
    vec3 F1 = F_Schlick(vdoth1, F0);
    vec3 spec1 = (D1 * G1 * F1) / max(4.0 * ndotv * max(ndotl1, 0.002), 1e-4);
    vec3 diff1 = ((vec3(1.0) - F1) * (1.0 - uMetalness) * uBaseColor) / PI;

    vec3 H2 = normalize(V + L2);
    float ndotl2 = max(dot(N, L2), 0.0);
    float ndoth2 = max(dot(N, H2), 0.0);
    float vdoth2 = max(dot(V, H2), 0.0);
    float D2 = D_GGX(ndoth2, alpha);
    float G2 = G1_Smith(ndotv, alpha) * G1_Smith(max(ndotl2, 0.002), alpha);
    vec3 F2 = F_Schlick(vdoth2, F0);
    vec3 spec2 = (D2 * G2 * F2) / max(4.0 * ndotv * max(ndotl2, 0.002), 1e-4);

    vec3 R = reflect(-V, N);
    vec3 envSpec = studioEnvSample(R, rBase, uLabMode);
    vec3 envDiff = studioEnvSample(N, 0.92, uLabMode);
    vec3 Fview = F_Schlick(ndotv, F0);

    float singleScatterLoss = mix(1.0, 0.56, rBase * rBase);
    vec3 singleScatter =
      (diff1 + spec1 * singleScatterLoss) * uKeyColor * ndotl1 * 1.45 +
      spec2 * singleScatterLoss * uRimColor * ndotl2 * 0.65 +
      envSpec * Fview * 0.42 * singleScatterLoss +
      envDiff * (1.0 - uMetalness) * uBaseColor * 0.24;

    float eAvg = clamp(1.0 - 0.31 * rBase * rBase * (1.0 - 0.25 * rBase), 0.55, 1.0);
    vec3 msBoost = vec3(1.0) + F0 * ((1.0 / eAvg) - 1.0);
    float wrap = max(0.0, (dot(N, L1) + 0.45) / 1.45);
    vec3 sssGlow = uSubsurface * uBaseColor * vec3(1.15, 0.72, 0.32) * pow(wrap, 1.6) * 0.72;
    float causticBounce = max(0.0, dot(N, normalize(vec3(-0.7, -0.25, 0.5)))) * 0.24;

    vec3 misMultiBounce =
      (diff1 + spec1 * msBoost) * uKeyColor * ndotl1 * 1.85 +
      spec2 * msBoost * uRimColor * ndotl2 * 1.1 +
      envSpec * Fview * msBoost * (0.95 + 0.12 * sin(uTime * 0.4 + vWorldPos.x)) +
      envDiff * (1.0 - uMetalness) * uBaseColor * 0.42 +
      sssGlow +
      uCausticTint * causticBounce * (0.4 + 0.6 * uMetalness);

    float screenX = gl_FragCoord.x / max(uResolution.x, 1.0);
    float isMis = uWipeEnabled > 0.5 ? step(uWipeX, screenX) : 1.0;
    vec3 color = mix(singleScatter, misMultiBounce, isMis);

    if (uHeatmapMix > 0.01) {
      float curvatureCost = clamp(0.28 + 0.52 * (1.0 - ndotv) + 0.22 * abs(sin(vWorldPos.x * 5.0 + vWorldPos.z * 5.0)), 0.0, 1.0);
      vec3 heat = turboHeat(curvatureCost);
      color = mix(color, heat * 1.25, uHeatmapMix * 0.84);
    }

    color = (color * (2.51 * color + 0.03)) / (color * (2.43 * color + 0.59) + 0.14);
    color = pow(clamp(color, 0.0, 1.0), vec3(1.0 / 2.2));

    if (uWipeEnabled > 0.5) {
      float distPx = abs(gl_FragCoord.x - uWipeX * uResolution.x);
      float bar = 1.0 - smoothstep(0.75, 1.6, distPx);
      color = mix(color, vec3(0.98, 0.75, 0.30), bar * 0.92);
    }

    gl_FragColor = vec4(color, 1.0);
  }
`;

export function createOpticalBrdfWipeMaterial(options: OpticalBrdfWipeOptions): THREE.ShaderMaterial {
  const mat = new THREE.ShaderMaterial({
    vertexShader: OPTICAL_BRDF_VERT,
    fragmentShader: OPTICAL_BRDF_FRAG,
    uniforms: {
      uBaseColor: { value: new THREE.Color(options.baseColor) },
      uRoughness: { value: options.roughness },
      uMetalness: { value: options.metalness },
      uIor: { value: options.ior },
      uAnisotropy: { value: options.anisotropy ?? 0.65 },
      uSubsurface: { value: options.subsurface ?? 0.0 },
      uWipeX: { value: 0.48 },
      uWipeEnabled: { value: 1.0 },
      uHeatmapMix: { value: 0.0 },
      uLabMode: { value: 0.0 },
      uTime: { value: 0.0 },
      uResolution: { value: new THREE.Vector2(1000, 620) },
      uKeyDir: { value: new THREE.Vector3(-0.52, 0.76, 0.42).normalize() },
      uKeyColor: { value: new THREE.Color('#fff1dc') },
      uRimDir: { value: new THREE.Vector3(0.68, 0.38, -0.62).normalize() },
      uRimColor: { value: new THREE.Color('#6dd5fa') },
      uCausticTint: { value: new THREE.Color('#f5a623') },
    },
  });
  mat.userData.tvtCustomShader = 'OpticalBrdfWipeGLSL';
  return mat;
}

const PRISM_DISPERSION_FRAG = /* glsl */ `
  precision highp float;

  uniform float uIor;
  uniform float uDispersionStrength;
  uniform float uTirRatio;
  uniform vec3 uBeerRgb;
  uniform float uWipeX;
  uniform float uWipeEnabled;
  uniform float uHeatmapMix;
  uniform float uLabMode;
  uniform float uTime;
  uniform vec2 uResolution;

  varying vec3 vWorldPos;
  varying vec3 vWorldNormal;
  varying vec2 vUv;

  void main() {
    vec3 N = normalize(vWorldNormal);
    vec3 V = normalize(cameraPosition - vWorldPos);
    float ndotv = clamp(abs(dot(N, V)), 0.0, 1.0);

    float f0 = pow((max(uIor, 1.01) - 1.0) / (max(uIor, 1.01) + 1.0), 2.0);
    float fresnel = f0 + (1.0 - f0) * pow(1.0 - ndotv, 5.0);

    vec3 refrR = refract(-V, N, 1.0 / max(uIor - 0.025 * uDispersionStrength, 1.02));
    vec3 refrG = refract(-V, N, 1.0 / max(uIor, 1.02));
    vec3 refrB = refract(-V, N, 1.0 / max(uIor + 0.032 * uDispersionStrength, 1.02));

    float bandR = 0.5 + 0.5 * sin(refrR.x * 7.5 + refrR.y * 5.0 + 0.4);
    float bandG = 0.5 + 0.5 * sin(refrG.x * 7.8 + refrG.y * 5.2 + 1.2);
    float bandB = 0.5 + 0.5 * sin(refrB.x * 8.2 + refrB.y * 5.6 + 2.1);

    vec3 spectralRefract = vec3(
      0.24 + 0.72 * pow(bandR, 1.8),
      0.26 + 0.70 * pow(bandG, 1.8),
      0.34 + 0.78 * pow(bandB, 1.6)
    ) * uBeerRgb;

    vec3 Lkey = normalize(vec3(-0.48, 0.80, 0.36));
    vec3 Lrim = normalize(vec3(0.65, 0.42, -0.58));
    vec3 H1 = normalize(V + Lkey);
    vec3 H2 = normalize(V + Lrim);
    float spec1 = pow(max(dot(N, H1), 0.0), 160.0) * 2.2;
    float spec2 = pow(max(dot(N, H2), 0.0), 96.0) * 1.15;

    float edgeGlow = pow(1.0 - ndotv, 2.6);
    vec3 rainbowEdge = vec3(
      0.55 + 0.45 * sin(vWorldPos.y * 6.5 + 0.0),
      0.55 + 0.45 * sin(vWorldPos.y * 6.5 + 2.1),
      0.55 + 0.45 * sin(vWorldPos.y * 6.5 + 4.2)
    ) * edgeGlow * (0.55 + 0.65 * uDispersionStrength);

    vec3 tirFlash = vec3(1.15, 0.68, 0.16) * uTirRatio * (0.35 + 0.65 * edgeGlow) *
      (0.85 + 0.15 * sin(uTime * 3.0 + vWorldPos.x * 6.0));

    vec3 singleCol = vec3(0.08, 0.14, 0.22) * uBeerRgb + vec3(0.82, 0.90, 1.0) * fresnel * 1.15 + vec3(spec1 * 0.95);
    vec3 misCol = spectralRefract * 0.42 + rainbowEdge * 1.15 + tirFlash +
      mix(vec3(0.88, 0.94, 1.0), vec3(0.45, 0.88, 1.0), uLabMode) * fresnel * 1.55 +
      vec3(1.0, 0.97, 0.90) * spec1 * 1.35 + vec3(0.32, 0.84, 1.0) * spec2 * 1.1;

    float screenX = gl_FragCoord.x / max(uResolution.x, 1.0);
    float isMis = uWipeEnabled > 0.5 ? step(uWipeX, screenX) : 1.0;
    vec3 col = mix(singleCol, misCol, isMis);

    if (uHeatmapMix > 0.01) {
      col = mix(col, vec3(0.95, 0.36, 0.18), uHeatmapMix * 0.65);
    }

    col = (col * (2.51 * col + 0.03)) / (col * (2.43 * col + 0.59) + 0.14);
    col = pow(clamp(col, 0.0, 1.0), vec3(1.0 / 2.2));

    if (uWipeEnabled > 0.5) {
      float distPx = abs(gl_FragCoord.x - uWipeX * uResolution.x);
      float bar = 1.0 - smoothstep(0.75, 1.6, distPx);
      col = mix(col, vec3(0.98, 0.75, 0.30), bar * 0.92);
    }

    // Crystal-clear optical glass interior + razor-sharp Fresnel/specular facet edges
    float alphaOut = clamp(0.14 + fresnel * 0.74 + uTirRatio * 0.28 + spec1 * 0.45 + edgeGlow * 0.28, 0.16, 0.92);
    gl_FragColor = vec4(col, alphaOut);
  }
`;

export function createPrismDispersionMaterial(): THREE.ShaderMaterial {
  const mat = new THREE.ShaderMaterial({
    vertexShader: OPTICAL_BRDF_VERT,
    fragmentShader: PRISM_DISPERSION_FRAG,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    uniforms: {
      uIor: { value: 1.52 },
      uDispersionStrength: { value: 0.75 },
      uTirRatio: { value: 0.0 },
      uBeerRgb: { value: new THREE.Vector3(0.94, 0.97, 0.92) },
      uWipeX: { value: 0.48 },
      uWipeEnabled: { value: 1.0 },
      uHeatmapMix: { value: 0.0 },
      uLabMode: { value: 0.0 },
      uTime: { value: 0.0 },
      uResolution: { value: new THREE.Vector2(1000, 620) },
    },
  });
  mat.userData.tvtCustomShader = 'PrismDispersionGLSL';
  return mat;
}

const SPECTRAL_CAUSTIC_VERT = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const SPECTRAL_CAUSTIC_FRAG = /* glsl */ `
  precision highp float;

  uniform float uSpreadNorm;
  uniform float uTirRatio;
  uniform vec3 uBeerRgb;
  uniform float uWipeX;
  uniform float uWipeEnabled;
  uniform float uTime;
  uniform vec2 uResolution;
  uniform float uIntensity;

  varying vec2 vUv;

  vec3 spectralPalette(float t) {
    vec3 c = vec3(
      smoothstep(0.48, 0.78, t) + (1.0 - smoothstep(0.0, 0.22, t)) * 0.58,
      smoothstep(0.14, 0.42, t) * (1.0 - smoothstep(0.72, 0.96, t)),
      1.0 - smoothstep(0.32, 0.58, t)
    );
    return clamp(c, 0.0, 1.0);
  }

  void main() {
    float x = vUv.x;
    float y = (vUv.y - 0.5) * 2.0;

    float fanHalfWidth = mix(0.14, 0.62, clamp(uSpreadNorm, 0.0, 1.0)) * (0.25 + 0.75 * x);
    float bandT = clamp((y / max(fanHalfWidth, 0.06)) * 0.5 + 0.5, 0.0, 1.0);
    float inFan = exp(-pow(max(0.0, abs(y) - fanHalfWidth) / 0.14, 2.0));
    float longitudinal = smoothstep(0.0, 0.14, x) * (1.0 - smoothstep(0.75, 1.0, x));
    float shimmer = 0.90 + 0.10 * sin(x * 18.0 - uTime * 2.2 + y * 10.0);

    vec3 rainbow = spectralPalette(bandT) * uBeerRgb;
    vec3 monoSpot = vec3(0.95, 0.92, 0.85) * 0.65;

    float screenX = gl_FragCoord.x / max(uResolution.x, 1.0);
    float isMis = uWipeEnabled > 0.5 ? step(uWipeX, screenX) : 1.0;

    float transmitFactor = clamp(1.0 - uTirRatio * 0.88, 0.12, 1.0);
    vec3 caustic = mix(monoSpot, rainbow * 1.45, isMis) * inFan * longitudinal * shimmer * transmitFactor;
    vec3 tirSpill = vec3(1.0, 0.64, 0.18) * uTirRatio * exp(-pow(x * 3.8, 2.0) - pow(y * 2.6, 2.0)) * 0.9;

    vec3 outCol = (caustic + tirSpill) * uIntensity;
    float alpha = clamp(max(outCol.r, max(outCol.g, outCol.b)) * 0.92, 0.0, 0.92);

    if (alpha < 0.015) discard;
    gl_FragColor = vec4(outCol, alpha);
  }
`;

export function createSpectralCausticFloorMaterial(intensity = 1.0): THREE.ShaderMaterial {
  const mat = new THREE.ShaderMaterial({
    vertexShader: SPECTRAL_CAUSTIC_VERT,
    fragmentShader: SPECTRAL_CAUSTIC_FRAG,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    uniforms: {
      uSpreadNorm: { value: 0.45 },
      uTirRatio: { value: 0.0 },
      uBeerRgb: { value: new THREE.Vector3(0.94, 0.97, 0.92) },
      uWipeX: { value: 0.48 },
      uWipeEnabled: { value: 1.0 },
      uTime: { value: 0.0 },
      uResolution: { value: new THREE.Vector2(1000, 620) },
      uIntensity: { value: intensity },
    },
  });
  mat.userData.tvtCustomShader = 'SpectralCausticFloorGLSL';
  return mat;
}

const VOLUMETRIC_BEAM_VERT = /* glsl */ `
  attribute vec3 aBeamColor;
  varying vec2 vUv;
  varying vec3 vColor;
  varying vec3 vWorldNormal;
  varying vec3 vWorldPos;

  void main() {
    vUv = uv;
    vColor = aBeamColor;
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vWorldPos = wp.xyz;
    vWorldNormal = normalize(mat3(modelMatrix) * normal);
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

const VOLUMETRIC_BEAM_FRAG = /* glsl */ `
  precision highp float;

  uniform float uTime;
  uniform float uWipeX;
  uniform float uWipeEnabled;
  uniform vec2 uResolution;

  varying vec2 vUv;
  varying vec3 vColor;
  varying vec3 vWorldNormal;
  varying vec3 vWorldPos;

  void main() {
    vec3 V = normalize(cameraPosition - vWorldPos);
    float core = pow(clamp(abs(dot(normalize(vWorldNormal), V)), 0.15, 1.0), 1.15);
    float pulse = 0.86 + 0.14 * sin(vUv.x * 24.0 - uTime * 3.8);
    float endFade = smoothstep(0.0, 0.04, vUv.x) * (1.0 - smoothstep(0.94, 1.0, vUv.x));

    float screenX = gl_FragCoord.x / max(uResolution.x, 1.0);
    float isMis = uWipeEnabled > 0.5 ? step(uWipeX, screenX) : 1.0;
    float gain = mix(0.82, 1.28, isMis);

    vec3 col = vColor * (0.65 + 0.75 * core) * pulse * gain;
    float alpha = clamp((0.45 + 0.55 * core) * endFade, 0.0, 0.96);
    gl_FragColor = vec4(col, alpha);
  }
`;

export function createDarkroomVolumetricBeamMaterial(): THREE.ShaderMaterial {
  const mat = new THREE.ShaderMaterial({
    vertexShader: VOLUMETRIC_BEAM_VERT,
    fragmentShader: VOLUMETRIC_BEAM_FRAG,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uTime: { value: 0.0 },
      uWipeX: { value: 0.48 },
      uWipeEnabled: { value: 1.0 },
      uResolution: { value: new THREE.Vector2(1000, 620) },
    },
  });
  mat.userData.tvtCustomShader = 'DarkroomVolumetricBeamGLSL';
  return mat;
}

const BACKDROP_VERT = /* glsl */ `
  varying vec3 vWorldPos;
  varying vec2 vUv;
  void main() {
    vUv = uv;
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vWorldPos = wp.xyz;
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

const BACKDROP_FRAG = /* glsl */ `
  precision highp float;

  uniform float uLabMode;
  uniform float uWipeX;
  uniform float uWipeEnabled;
  uniform vec2 uResolution;

  varying vec3 vWorldPos;
  varying vec2 vUv;

  void main() {
    float h = clamp((vWorldPos.y + 2.0) / 8.5, 0.0, 1.0);

    vec3 atelierLow = vec3(0.18, 0.17, 0.19);
    vec3 atelierMid = vec3(0.32, 0.28, 0.26);
    vec3 atelierTop = vec3(0.19, 0.18, 0.20);
    vec3 colAtelier = h < 0.45
      ? mix(atelierLow, atelierMid, h / 0.45)
      : mix(atelierMid, atelierTop, (h - 0.45) / 0.55);

    vec3 labLow = vec3(0.018, 0.032, 0.068);
    vec3 labMid = vec3(0.036, 0.075, 0.145);
    vec3 labTop = vec3(0.012, 0.025, 0.058);
    vec3 colLab = h < 0.45
      ? mix(labLow, labMid, h / 0.45)
      : mix(labMid, labTop, (h - 0.45) / 0.55);

    vec3 base = mix(colAtelier, colLab, uLabMode);

    float ribs = 0.94 + 0.06 * cos(vWorldPos.x * 16.0);
    base *= ribs;

    float wash = exp(-pow(vWorldPos.x * 0.22, 2.0) - pow((vWorldPos.y - 2.4) * 0.42, 2.0));
    vec3 washTint = mix(vec3(0.42, 0.30, 0.16), vec3(0.06, 0.32, 0.54), uLabMode);
    base += washTint * wash * 0.85;

    float horizonLine = exp(-pow((vWorldPos.y - 0.18) * 12.0, 2.0));
    vec3 stripTint = mix(vec3(0.68, 0.44, 0.16), vec3(0.10, 0.65, 0.98), uLabMode);
    base += stripTint * horizonLine * 0.38;

    float screenX = gl_FragCoord.x / max(uResolution.x, 1.0);
    if (uWipeEnabled > 0.5) {
      float isMis = step(uWipeX, screenX);
      base *= mix(0.86, 1.06, isMis);
      float distPx = abs(gl_FragCoord.x - uWipeX * uResolution.x);
      float bar = 1.0 - smoothstep(0.75, 1.6, distPx);
      base = mix(base, vec3(0.98, 0.75, 0.30), bar * 0.85);
    }

    gl_FragColor = vec4(base, 1.0);
  }
`;

export function createOpticalWipeBackdropMaterial(): THREE.ShaderMaterial {
  const mat = new THREE.ShaderMaterial({
    vertexShader: BACKDROP_VERT,
    fragmentShader: BACKDROP_FRAG,
    side: THREE.BackSide,
    depthWrite: true,
    uniforms: {
      uLabMode: { value: 0.0 },
      uWipeX: { value: 0.48 },
      uWipeEnabled: { value: 1.0 },
      uResolution: { value: new THREE.Vector2(1000, 620) },
    },
  });
  mat.userData.tvtCustomShader = 'OpticalWipeBackdropGLSL';
  return mat;
}
