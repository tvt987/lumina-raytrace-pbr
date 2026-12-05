import * as THREE from 'three';

interface EnvPanelSpec {
  readonly position: readonly [number, number, number];
  readonly lookAt: readonly [number, number, number];
  readonly size: readonly [number, number];
  readonly colorHex: string;
  readonly intensity: number;
}

function buildPmremFromStudioScene(
  pmrem: THREE.PMREMGenerator,
  zenithHex: string,
  horizonHex: string,
  groundHex: string,
  panels: readonly EnvPanelSpec[],
  sigma = 0.025,
): THREE.WebGLRenderTarget {
  const envScene = new THREE.Scene();
  const disposables: Array<{ dispose(): void }> = [];

  const domeGeo = new THREE.SphereGeometry(48, 28, 18);
  const domeMat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    uniforms: {
      uZenith: { value: new THREE.Color(zenithHex) },
      uHorizon: { value: new THREE.Color(horizonHex) },
      uGround: { value: new THREE.Color(groundHex) },
    },
    vertexShader: `
      varying vec3 vWorldDir;
      void main() {
        vWorldDir = normalize(position);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform vec3 uZenith;
      uniform vec3 uHorizon;
      uniform vec3 uGround;
      varying vec3 vWorldDir;
      void main() {
        float h = vWorldDir.y;
        vec3 col = h >= 0.0
          ? mix(uHorizon, uZenith, pow(clamp(h, 0.0, 1.0), 0.55))
          : mix(uHorizon * 0.72, uGround, pow(clamp(-h, 0.0, 1.0), 0.45));
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
  const dome = new THREE.Mesh(domeGeo, domeMat);
  envScene.add(dome);
  disposables.push(domeGeo, domeMat);

  const planeGeo = new THREE.PlaneGeometry(1, 1);
  disposables.push(planeGeo);

  for (const spec of panels) {
    const col = new THREE.Color(spec.colorHex).multiplyScalar(spec.intensity);
    const panelMat = new THREE.MeshBasicMaterial({
      color: col,
      side: THREE.DoubleSide,
      toneMapped: false,
    });
    const mesh = new THREE.Mesh(planeGeo, panelMat);
    mesh.position.set(spec.position[0], spec.position[1], spec.position[2]);
    mesh.scale.set(spec.size[0], spec.size[1], 1);
    mesh.lookAt(spec.lookAt[0], spec.lookAt[1], spec.lookAt[2]);
    envScene.add(mesh);
    disposables.push(panelMat);
  }

  const target = pmrem.fromScene(envScene, sigma);

  for (const item of disposables) {
    item.dispose();
  }
  return target;
}

export interface StudioPmremRig {
  readonly texture: THREE.Texture;
  applyToScene(scene: THREE.Scene, intensity?: number): void;
  dispose(): void;
}

class SinglePresetPMREM implements StudioPmremRig {
  private readonly target: THREE.WebGLRenderTarget;
  private readonly defaultIntensity: number;
  private isDisposed = false;

  public constructor(target: THREE.WebGLRenderTarget, defaultIntensity: number) {
    this.target = target;
    this.defaultIntensity = defaultIntensity;
  }

  public get texture(): THREE.Texture {
    return this.target.texture;
  }

  public applyToScene(scene: THREE.Scene, intensity = this.defaultIntensity): void {
    if (this.isDisposed) return;
    // Rule 10: Dirty-check scene.environment so we never re-bind/invalidate materials needlessly
    if (scene.environment !== this.target.texture) {
      scene.environment = this.target.texture;
    }
    scene.environmentIntensity = intensity;
  }

  public dispose(): void {
    if (this.isDisposed) return;
    this.isDisposed = true;
    this.target.dispose();
  }
}

/**
 * Zeiss Atelier Softbox PMREM: warm silk overhead diffuser + champagne key + cool optical rim.
 */
export class AtelierSoftboxPMREM extends SinglePresetPMREM {
  public constructor(renderer: THREE.WebGLRenderer) {
    const pmrem = new THREE.PMREMGenerator(renderer);
    const target = buildPmremFromStudioScene(
      pmrem,
      '#22252e',
      '#322f2a',
      '#141312',
      [
        { position: [0, 22, 2], lookAt: [0, 0, 0], size: [26, 8.0], colorHex: '#fff6e8', intensity: 5.2 },
        { position: [18, 10, 12], lookAt: [0, 1.5, 0], size: [12, 16], colorHex: '#ffdca8', intensity: 4.0 },
        { position: [-19, 9, -11], lookAt: [0, 1.5, 0], size: [11, 15], colorHex: '#b8dcff', intensity: 3.1 },
        { position: [0, -14, 10], lookAt: [0, 0, 0], size: [24, 14], colorHex: '#5c4d3e', intensity: 0.85 },
      ],
      0.024,
    );
    pmrem.dispose();
    super(target, 1.15);
  }
}

/**
 * Zeiss Obsidian Lab PMREM: high-contrast overhead optical linear bays + cyan/amber diagnostic rims.
 */
export class ObsidianLabPMREM extends SinglePresetPMREM {
  public constructor(renderer: THREE.WebGLRenderer) {
    const pmrem = new THREE.PMREMGenerator(renderer);
    const target = buildPmremFromStudioScene(
      pmrem,
      '#080d18',
      '#131d32',
      '#050810',
      [
        { position: [-7, 22, 0], lookAt: [-7, 0, 0], size: [3.6, 28], colorHex: '#dff5ff', intensity: 5.0 },
        { position: [7, 22, 0], lookAt: [7, 0, 0], size: [3.6, 28], colorHex: '#b8e6ff', intensity: 4.4 },
        { position: [-20, 7, -12], lookAt: [0, 1.5, 0], size: [18, 4.8], colorHex: '#38bdf8', intensity: 3.1 },
        { position: [20, 6, 12], lookAt: [0, 1.5, 0], size: [14, 4.2], colorHex: '#f5a623', intensity: 2.6 },
      ],
      0.02,
    );
    pmrem.dispose();
    super(target, 1.05);
  }
}
