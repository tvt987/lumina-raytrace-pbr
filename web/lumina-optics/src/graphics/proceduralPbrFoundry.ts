import * as THREE from 'three';

export interface DisposableResource {
  dispose(): void;
}

export class DisposableRegistry {
  private readonly resources = new Set<DisposableResource>();
  private trackedTextures = 0;

  public track<T extends DisposableResource>(resource: T): T {
    if (!this.resources.has(resource)) {
      this.resources.add(resource);
      if (resource instanceof THREE.Texture) {
        this.trackedTextures += 1;
      }
    }
    return resource;
  }

  public trackMany(items: readonly DisposableResource[]): void {
    for (const item of items) {
      this.track(item);
    }
  }

  public get count(): number {
    return this.resources.size;
  }

  public get textureCount(): number {
    return this.trackedTextures;
  }

  public disposeAll(): void {
    for (const res of this.resources) {
      res.dispose();
    }
    this.resources.clear();
    this.trackedTextures = 0;
  }
}

export interface PbrTextureStack {
  readonly id: string;
  readonly size: number;
  readonly map: THREE.DataTexture;
  readonly normalMap: THREE.DataTexture;
  readonly roughnessMap: THREE.DataTexture;
  readonly metalnessMap?: THREE.DataTexture;
  readonly emissiveMap?: THREE.DataTexture;
  setRepeat(rx: number, ry: number): PbrTextureStack;
  dispose(): void;
}

export interface PbrGeneratorOptions {
  readonly size?: 256 | 512;
  readonly seed?: number;
  readonly repeatX?: number;
  readonly repeatY?: number;
  readonly normalStrength?: number;
  readonly registry?: DisposableRegistry;
}

export type BrushedMetalPreset =
  | 'fluted-bronze'
  | 'champagne-gold'
  | 'brushed-titanium'
  | 'anodized-obsidian';

function hash2DPeriodic(ix: number, iy: number, period: number, seed: number): number {
  const x = ((ix % period) + period) % period;
  const y = ((iy % period) + period) % period;
  let h = (x * 374761393 + y * 668265263 + seed * 1442695041) | 0;
  h = ((h ^ (h >>> 13)) * 1274126177) | 0;
  h = h ^ (h >>> 16);
  return (h >>> 0) / 4294967295;
}

function fade(t: number): number {
  return t * t * t * (t * (t * 6 - 15) + 10);
}

function valueNoisePeriodic(u: number, v: number, freq: number, seed: number): number {
  const period = Math.max(1, Math.round(freq));
  const fx = u * period;
  const fy = v * period;
  const x0 = Math.floor(fx);
  const y0 = Math.floor(fy);
  const tx = fade(fx - x0);
  const ty = fade(fy - y0);

  const v00 = hash2DPeriodic(x0, y0, period, seed);
  const v10 = hash2DPeriodic(x0 + 1, y0, period, seed);
  const v01 = hash2DPeriodic(x0, y0 + 1, period, seed);
  const v11 = hash2DPeriodic(x0 + 1, y0 + 1, period, seed);

  const nx0 = v00 + (v10 - v00) * tx;
  const nx1 = v01 + (v11 - v01) * tx;
  return nx0 + (nx1 - nx0) * ty;
}

function fbmPeriodic(
  u: number,
  v: number,
  baseFreq: number,
  octaves: number,
  seed: number,
  gain = 0.5,
): number {
  let sum = 0;
  let amp = 0.5;
  let norm = 0;
  let freq = baseFreq;
  for (let i = 0; i < octaves; i++) {
    sum += amp * valueNoisePeriodic(u, v, freq, seed + i * 97);
    norm += amp;
    freq *= 2;
    amp *= gain;
  }
  return norm > 0 ? sum / norm : 0;
}

function clampByte(v: number): number {
  const n = Math.round(v * 255);
  return n < 0 ? 0 : n > 255 ? 255 : n;
}

function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function createRgbaBuffer(size: number): Uint8Array<ArrayBuffer> {
  return new Uint8Array(new ArrayBuffer(size * size * 4));
}

function buildNormalBufferFromHeight(
  height: Float32Array,
  size: number,
  strength: number,
): Uint8Array<ArrayBuffer> {
  const out = createRgbaBuffer(size);
  const mask = size - 1;
  const isPow2 = (size & mask) === 0;
  // Rule 2: Cap normal strength <= 0.65 for clean machined surfaces without aliasing
  const capped = Math.min(0.65, Math.max(0.05, strength));
  const sample = (x: number, y: number): number => {
    const wx = isPow2 ? x & mask : ((x % size) + size) % size;
    const wy = isPow2 ? y & mask : ((y % size) + size) % size;
    return height[wy * size + wx];
  };

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const tl = sample(x - 1, y - 1);
      const t = sample(x, y - 1);
      const tr = sample(x + 1, y - 1);
      const l = sample(x - 1, y);
      const r = sample(x + 1, y);
      const bl = sample(x - 1, y + 1);
      const b = sample(x, y + 1);
      const br = sample(x + 1, y + 1);

      const dx = (tr + 2 * r + br - (tl + 2 * l + bl)) * capped;
      const dy = (bl + 2 * b + br - (tl + 2 * t + tr)) * capped;
      const nx = -dx;
      const ny = -dy;
      const nz = 1.0;
      const invLen = 1.0 / Math.hypot(nx, ny, nz);

      const idx = (y * size + x) * 4;
      out[idx] = clampByte(nx * invLen * 0.5 + 0.5);
      out[idx + 1] = clampByte(ny * invLen * 0.5 + 0.5);
      out[idx + 2] = clampByte(nz * invLen * 0.5 + 0.5);
      out[idx + 3] = 255;
    }
  }
  return out;
}

function wrapDataTexture(
  data: Uint8Array<ArrayBuffer>,
  size: number,
  colorSpace: THREE.ColorSpace,
  repeatX: number,
  repeatY: number,
): THREE.DataTexture {
  const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat, THREE.UnsignedByteType);
  tex.colorSpace = colorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.generateMipmaps = true;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

function finalizePbrStack(
  id: string,
  size: number,
  albedoRgba: Uint8Array<ArrayBuffer>,
  height: Float32Array,
  roughRgba: Uint8Array<ArrayBuffer>,
  options: PbrGeneratorOptions,
  metalRgba?: Uint8Array<ArrayBuffer>,
  emissiveRgba?: Uint8Array<ArrayBuffer>,
): PbrTextureStack {
  const repeatX = options.repeatX ?? 1;
  const repeatY = options.repeatY ?? 1;
  const normalStrength = Math.min(0.65, options.normalStrength ?? 0.55);

  const normalRgba = buildNormalBufferFromHeight(height, size, normalStrength);
  const map = wrapDataTexture(albedoRgba, size, THREE.SRGBColorSpace, repeatX, repeatY);
  const normalMap = wrapDataTexture(normalRgba, size, THREE.NoColorSpace, repeatX, repeatY);
  const roughnessMap = wrapDataTexture(roughRgba, size, THREE.NoColorSpace, repeatX, repeatY);
  const metalnessMap = metalRgba
    ? wrapDataTexture(metalRgba, size, THREE.NoColorSpace, repeatX, repeatY)
    : undefined;
  const emissiveMap = emissiveRgba
    ? wrapDataTexture(emissiveRgba, size, THREE.SRGBColorSpace, repeatX, repeatY)
    : undefined;

  const allTex: THREE.DataTexture[] = [map, normalMap, roughnessMap];
  if (metalnessMap) allTex.push(metalnessMap);
  if (emissiveMap) allTex.push(emissiveMap);

  if (options.registry) {
    options.registry.trackMany(allTex);
  }

  const stack: PbrTextureStack = {
    id,
    size,
    map,
    normalMap,
    roughnessMap,
    metalnessMap,
    emissiveMap,
    setRepeat(rx: number, ry: number): PbrTextureStack {
      for (const tex of allTex) {
        tex.repeat.set(rx, ry);
      }
      return stack;
    },
    dispose(): void {
      for (const tex of allTex) {
        tex.dispose();
      }
    },
  };
  return stack;
}

// 1. Precision M6-Threaded Optical Breadboard (Zeiss Matte-Black Anodized Steel)
export interface OpticalBreadboardOptions extends PbrGeneratorOptions {
  readonly holesPerTile?: number;
}

export function createOpticalBreadboardPbr(
  options: OpticalBreadboardOptions = {},
): PbrTextureStack {
  const size = options.size ?? 512;
  const seed = options.seed ?? 707;
  const holes = options.holesPerTile ?? 8;

  const albedo = createRgbaBuffer(size);
  const rough = createRgbaBuffer(size);
  const metal = createRgbaBuffer(size);
  const height = new Float32Array(size * size);

  for (let y = 0; y < size; y++) {
    const v = y / size;
    const lv = ((v * holes) % 1) - 0.5;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const lu = ((u * holes) % 1) - 0.5;
      const dist = Math.hypot(lu, lv);

      const brush = fbmPeriodic(u * 2, v * 14, 6, 3, seed, 0.5);
      const isHole = dist < 0.125;
      const isChamfer = !isHole && dist < 0.185;
      // Subtle laser-etched 25mm metric coordinate ruling lines
      const gridLine = Math.abs(lu) > 0.486 || Math.abs(lv) > 0.486 ? 1.0 : 0.0;

      const idx = (y * size + x) * 4;
      if (isHole) {
        albedo[idx] = clampByte(0.025);
        albedo[idx + 1] = clampByte(0.028);
        albedo[idx + 2] = clampByte(0.034);
        albedo[idx + 3] = 255;
        rough[idx] = rough[idx + 1] = rough[idx + 2] = clampByte(0.86);
        rough[idx + 3] = 255;
        metal[idx] = metal[idx + 1] = metal[idx + 2] = clampByte(0.22);
        metal[idx + 3] = 255;
        height[y * size + x] = 0.06;
      } else if (isChamfer) {
        albedo[idx] = clampByte(0.54);
        albedo[idx + 1] = clampByte(0.57);
        albedo[idx + 2] = clampByte(0.62);
        albedo[idx + 3] = 255;
        rough[idx] = rough[idx + 1] = rough[idx + 2] = clampByte(0.24);
        rough[idx + 3] = 255;
        metal[idx] = metal[idx + 1] = metal[idx + 2] = clampByte(0.94);
        metal[idx + 3] = 255;
        height[y * size + x] = 0.32 + ((dist - 0.125) / 0.06) * 0.5;
      } else {
        const tone = 0.115 + brush * 0.032 + gridLine * 0.04;
        albedo[idx] = clampByte(tone);
        albedo[idx + 1] = clampByte(tone * 1.04);
        albedo[idx + 2] = clampByte(tone * 1.11);
        albedo[idx + 3] = 255;
        const rb = clampByte(0.36 + brush * 0.11 - gridLine * 0.06);
        rough[idx] = rough[idx + 1] = rough[idx + 2] = rb;
        rough[idx + 3] = 255;
        const mb = clampByte(0.8);
        metal[idx] = metal[idx + 1] = metal[idx + 2] = mb;
        metal[idx + 3] = 255;
        height[y * size + x] = 0.84 + (brush - 0.5) * 0.04 - gridLine * 0.06;
      }
    }
  }

  return finalizePbrStack(
    'optical-breadboard',
    size,
    albedo,
    height,
    rough,
    { normalStrength: 0.62, ...options },
    metal,
  );
}

// 2. Machined Brushed Metals (Anodized Obsidian, Champagne Gold, Brushed Titanium, Bronze)
export interface BrushedMetalOptions extends PbrGeneratorOptions {
  readonly preset?: BrushedMetalPreset;
  readonly flutedRibs?: number;
}

export function createBrushedMetalPbr(options: BrushedMetalOptions = {}): PbrTextureStack {
  const size = options.size ?? 256;
  const seed = options.seed ?? 303;
  const preset = options.preset ?? 'brushed-titanium';
  const flutedRibs = options.flutedRibs ?? (preset === 'fluted-bronze' ? 20 : 0);

  const palettes: Record<
    BrushedMetalPreset,
    { base: readonly [number, number, number]; metal: number; roughBase: number }
  > = {
    'fluted-bronze': { base: [0.64, 0.49, 0.32], metal: 0.92, roughBase: 0.28 },
    'champagne-gold': { base: [0.86, 0.72, 0.42], metal: 0.95, roughBase: 0.22 },
    'brushed-titanium': { base: [0.68, 0.71, 0.75], metal: 0.94, roughBase: 0.25 },
    'anodized-obsidian': { base: [0.16, 0.18, 0.23], metal: 0.86, roughBase: 0.32 },
  };

  const cfg = palettes[preset];
  const albedo = createRgbaBuffer(size);
  const rough = createRgbaBuffer(size);
  const metal = createRgbaBuffer(size);
  const height = new Float32Array(size * size);

  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const streak = fbmPeriodic(u * 10, v * 0.35, 8, 3, seed, 0.52);
      const fine = valueNoisePeriodic(u * 36, v * 1.5, 4, seed + 41);
      const flute = flutedRibs > 0 ? 0.5 + 0.5 * Math.cos(u * flutedRibs * Math.PI * 2) : 0.5;
      const patina = fbmPeriodic(u, v, 4, 2, seed + 83, 0.5);

      const shade = 0.88 + streak * 0.16 + (flute - 0.5) * 0.12 - (1 - patina) * 0.05;
      const idx = (y * size + x) * 4;
      albedo[idx] = clampByte(cfg.base[0] * shade);
      albedo[idx + 1] = clampByte(cfg.base[1] * shade);
      albedo[idx + 2] = clampByte(cfg.base[2] * shade);
      albedo[idx + 3] = 255;

      const rg = clamp01(cfg.roughBase + (streak - 0.5) * 0.12 + (fine - 0.5) * 0.07);
      const rb = clampByte(rg);
      rough[idx] = rb;
      rough[idx + 1] = rb;
      rough[idx + 2] = rb;
      rough[idx + 3] = 255;

      const mb = clampByte(clamp01(cfg.metal - (1 - patina) * 0.06));
      metal[idx] = mb;
      metal[idx + 1] = mb;
      metal[idx + 2] = mb;
      metal[idx + 3] = 255;

      height[y * size + x] = clamp01(0.45 + flute * 0.38 + (streak - 0.5) * 0.14);
    }
  }

  return finalizePbrStack(
    `brushed-metal-${preset}`,
    size,
    albedo,
    height,
    rough,
    { normalStrength: 0.52, ...options },
    metal,
  );
}

// 3. Carbon Twill Composite (Optical Bench Chassis & Isolation Skirt)
export function createCarbonTwillPbr(options: PbrGeneratorOptions = {}): PbrTextureStack {
  const size = options.size ?? 256;
  const albedo = createRgbaBuffer(size);
  const rough = createRgbaBuffer(size);
  const metal = createRgbaBuffer(size);
  const height = new Float32Array(size * size);

  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const tx = Math.floor(u * 32);
      const ty = Math.floor(v * 32);
      const diag = (tx + ty) % 4 < 2;
      const fx = (u * 32) % 1;
      const fy = (v * 32) % 1;
      const crown = diag ? Math.sin(fx * Math.PI) : Math.sin(fy * Math.PI);
      const sheen = (diag ? 0.34 : 0.72) * (0.65 + 0.35 * crown);
      const lum = lerp(0.07, 0.21, sheen);

      const idx = (y * size + x) * 4;
      albedo[idx] = clampByte(lum);
      albedo[idx + 1] = clampByte(lum * 1.03);
      albedo[idx + 2] = clampByte(lum * 1.08);
      albedo[idx + 3] = 255;

      const rb = clampByte(lerp(0.22, 0.46, 1 - sheen));
      rough[idx] = rough[idx + 1] = rough[idx + 2] = rb;
      rough[idx + 3] = 255;

      const mb = clampByte(0.28 + sheen * 0.3);
      metal[idx] = metal[idx + 1] = metal[idx + 2] = mb;
      metal[idx + 3] = 255;

      height[y * size + x] = 0.35 + crown * 0.5;
    }
  }

  return finalizePbrStack(
    'carbon-twill',
    size,
    albedo,
    height,
    rough,
    { normalStrength: 0.48, ...options },
    metal,
  );
}

// 4. 24-Patch Calibrated Lambertian ColorChecker Photometric Reference Card
const COLORCHECKER_24: ReadonlyArray<readonly [number, number, number]> = [
  // Row 1 (Natural)
  [0.45, 0.32, 0.26], [0.76, 0.58, 0.51], [0.38, 0.48, 0.62], [0.34, 0.42, 0.26], [0.52, 0.5, 0.69], [0.4, 0.74, 0.67],
  // Row 2 (Chromatic)
  [0.84, 0.49, 0.17], [0.31, 0.36, 0.65], [0.76, 0.35, 0.39], [0.37, 0.24, 0.42], [0.62, 0.74, 0.25], [0.88, 0.64, 0.18],
  // Row 3 (Primaries)
  [0.22, 0.24, 0.59], [0.27, 0.58, 0.29], [0.69, 0.21, 0.24], [0.91, 0.78, 0.12], [0.73, 0.34, 0.58], [0.08, 0.52, 0.65],
  // Row 4 (Neutral Grayscale Ramp)
  [0.95, 0.95, 0.94], [0.78, 0.78, 0.78], [0.62, 0.62, 0.62], [0.47, 0.47, 0.47], [0.33, 0.33, 0.34], [0.19, 0.19, 0.2],
];

export function createColorCheckerPbr(options: PbrGeneratorOptions = {}): PbrTextureStack {
  const size = options.size ?? 256;
  const albedo = createRgbaBuffer(size);
  const rough = createRgbaBuffer(size);
  const height = new Float32Array(size * size);

  const cols = 6;
  const rows = 4;
  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const inMargin = u < 0.05 || u > 0.95 || v < 0.07 || v > 0.93;
      const grain = valueNoisePeriodic(u * 28, v * 28, 4, 911) * 0.025;
      const idx = (y * size + x) * 4;

      if (inMargin) {
        albedo[idx] = clampByte(0.08 + grain);
        albedo[idx + 1] = clampByte(0.085 + grain);
        albedo[idx + 2] = clampByte(0.095 + grain);
        albedo[idx + 3] = 255;
        rough[idx] = rough[idx + 1] = rough[idx + 2] = clampByte(0.84);
        rough[idx + 3] = 255;
        height[y * size + x] = 0.7;
      } else {
        const nu = (u - 0.05) / 0.9;
        const nv = (v - 0.07) / 0.86;
        const cx = Math.min(cols - 1, Math.floor(nu * cols));
        const cy = Math.min(rows - 1, Math.floor(nv * rows));
        const lu = (nu * cols) % 1;
        const lv = (nv * rows) % 1;
        const isBorder = lu < 0.08 || lu > 0.92 || lv < 0.09 || lv > 0.91;

        if (isBorder) {
          albedo[idx] = clampByte(0.075);
          albedo[idx + 1] = clampByte(0.08);
          albedo[idx + 2] = clampByte(0.09);
          albedo[idx + 3] = 255;
          rough[idx] = rough[idx + 1] = rough[idx + 2] = clampByte(0.82);
          rough[idx + 3] = 255;
          height[y * size + x] = 0.65;
        } else {
          const patch = COLORCHECKER_24[cy * cols + cx];
          albedo[idx] = clampByte(clamp01(patch[0] + grain - 0.01));
          albedo[idx + 1] = clampByte(clamp01(patch[1] + grain - 0.01));
          albedo[idx + 2] = clampByte(clamp01(patch[2] + grain - 0.01));
          albedo[idx + 3] = 255;
          rough[idx] = rough[idx + 1] = rough[idx + 2] = clampByte(0.9);
          rough[idx + 3] = 255;
          height[y * size + x] = 0.5;
        }
      }
    }
  }

  return finalizePbrStack('colorchecker-24', size, albedo, height, rough, {
    normalStrength: 0.35,
    ...options,
  });
}

// 5. Frosted Calibration Target Screen (Optical Reticle + Nanometer Vernier Scale)
export function createFrostedTargetPbr(options: PbrGeneratorOptions = {}): PbrTextureStack {
  const size = options.size ?? 256;
  const albedo = createRgbaBuffer(size);
  const rough = createRgbaBuffer(size);
  const height = new Float32Array(size * size);

  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const frost = fbmPeriodic(u * 4, v * 4, 8, 3, 515, 0.5);
      const centerX = Math.abs(u - 0.5) < 0.004;
      const centerY = Math.abs(v - 0.5) < 0.004;
      const tickX = Math.abs(((u * 12) % 1) - 0.5) > 0.46 && Math.abs(v - 0.5) < 0.06;
      const tickY = Math.abs(((v * 10) % 1) - 0.5) > 0.46 && Math.abs(u - 0.5) < 0.05;
      const border = u < 0.03 || u > 0.97 || v < 0.04 || v > 0.96;
      const reticle = centerX || centerY || tickX || tickY;

      const idx = (y * size + x) * 4;
      if (border) {
        albedo[idx] = clampByte(0.14);
        albedo[idx + 1] = clampByte(0.16);
        albedo[idx + 2] = clampByte(0.2);
        albedo[idx + 3] = 255;
        rough[idx] = rough[idx + 1] = rough[idx + 2] = clampByte(0.45);
        rough[idx + 3] = 255;
        height[y * size + x] = 0.72;
      } else if (reticle) {
        albedo[idx] = clampByte(0.75);
        albedo[idx + 1] = clampByte(0.62);
        albedo[idx + 2] = clampByte(0.36);
        albedo[idx + 3] = 255;
        rough[idx] = rough[idx + 1] = rough[idx + 2] = clampByte(0.5);
        rough[idx + 3] = 255;
        height[y * size + x] = 0.42;
      } else {
        const base = 0.24 + frost * 0.08;
        albedo[idx] = clampByte(base * 0.96);
        albedo[idx + 1] = clampByte(base * 1.0);
        albedo[idx + 2] = clampByte(base * 1.08);
        albedo[idx + 3] = 255;
        rough[idx] = rough[idx + 1] = rough[idx + 2] = clampByte(0.72 + frost * 0.14);
        rough[idx + 3] = 255;
        height[y * size + x] = 0.5 + (frost - 0.5) * 0.12;
      }
    }
  }

  return finalizePbrStack('frosted-calibration-target', size, albedo, height, rough, {
    normalStrength: 0.38,
    ...options,
  });
}
