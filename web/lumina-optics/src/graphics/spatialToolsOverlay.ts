import * as THREE from 'three';

export type Vec3Tuple = readonly [number, number, number];

export interface ProjectedPoint2D {
  readonly x: number;
  readonly y: number;
  readonly visible: boolean;
  readonly behindCamera: boolean;
}

export function projectWorldToViewport(
  worldPos: Vec3Tuple,
  camera: THREE.Camera,
  viewportWidth: number,
  viewportHeight: number,
  scratch: THREE.Vector3,
  marginPx = 20,
): ProjectedPoint2D {
  scratch.set(worldPos[0], worldPos[1], worldPos[2]);
  scratch.project(camera);

  const behindCamera = scratch.z > 1 || scratch.z < -1;
  const x = (scratch.x * 0.5 + 0.5) * viewportWidth;
  const y = (-scratch.y * 0.5 + 0.5) * viewportHeight;
  const visible =
    !behindCamera &&
    x >= -marginPx &&
    x <= viewportWidth + marginPx &&
    y >= -marginPx &&
    y <= viewportHeight + marginPx;

  return { x, y, visible, behindCamera };
}

export interface CalloutAnchor {
  readonly id: string;
  readonly worldPos: Vec3Tuple;
  readonly title: string;
  readonly subtitle: string;
  readonly badge: string;
}

export interface ProjectedCalloutPin {
  readonly id: string;
  readonly anchorX: number;
  readonly anchorY: number;
  readonly cardX: number;
  readonly cardY: number;
  readonly role: 'hovered' | 'selected';
  readonly title: string;
  readonly subtitle: string;
  readonly badge: string;
}

export class HoverCalloutManager {
  private readonly scratch = new THREE.Vector3();

  public projectVisiblePins(
    anchors: readonly CalloutAnchor[],
    hoveredId: string | null,
    selectedId: string | null,
    camera: THREE.Camera,
    viewportWidth: number,
    viewportHeight: number,
  ): ProjectedCalloutPin[] {
    const out: ProjectedCalloutPin[] = [];
    const w = 188;
    const h = 50;
    const pad = 12;

    for (const anchor of anchors) {
      let role: 'hovered' | 'selected' | null = null;
      if (hoveredId === anchor.id) role = 'hovered';
      else if (selectedId === anchor.id) role = 'selected';
      if (!role) continue;

      const proj = projectWorldToViewport(
        anchor.worldPos,
        camera,
        viewportWidth,
        viewportHeight,
        this.scratch,
      );
      if (!proj.visible) continue;

      const cardX = Math.min(
        Math.max(proj.x + 16, pad),
        Math.max(pad, viewportWidth - w - pad),
      );
      const cardY = Math.min(
        Math.max(proj.y - h - 14, pad),
        Math.max(pad, viewportHeight - h - pad),
      );

      out.push({
        id: anchor.id,
        anchorX: proj.x,
        anchorY: proj.y,
        cardX,
        cardY,
        role,
        title: anchor.title,
        subtitle: anchor.subtitle,
        badge: anchor.badge,
      });
    }
    return out;
  }
}
