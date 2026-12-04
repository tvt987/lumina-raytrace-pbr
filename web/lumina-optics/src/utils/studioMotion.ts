export interface RafLifecycleState {
  hidden: boolean;
  inViewport: boolean;
  userPaused: boolean;
  reducedMotion: boolean;
}

export interface FpsWindowState {
  frames: number;
  windowStartMs: number;
  lastFps: number;
  lastFrameMs: number;
}

export type StudioShortcutAction =
  | { type: "tab"; index: number }
  | { type: "togglePlay" }
  | { type: "resetCamera" }
  | { type: "toggleLocale" }
  | { type: "toggleHelp" }
  | { type: "closeHelp" };

export interface ShortcutKeyEventLike {
  key: string;
  code?: string;
  ctrlKey?: boolean;
  metaKey?: boolean;
  altKey?: boolean;
  target?: EventTarget | null;
}

export const MAX_FRAME_DT_SEC = 0.05;
export const FPS_THROTTLE_MS = 500;

export function clampFrameDelta(
  nowMs: number,
  lastMs: number | null,
  maxDtSec: number = MAX_FRAME_DT_SEC,
): number {
  if (lastMs === null || !Number.isFinite(nowMs) || !Number.isFinite(lastMs)) {
    return 0;
  }
  const rawSec = (nowMs - lastMs) / 1000;
  if (rawSec <= 0) return 0;
  return Math.min(rawSec, maxDtSec);
}

export function expDampAlpha(rate: number, dtSec: number): number {
  if (dtSec <= 0 || rate <= 0) return 0;
  return 1 - Math.exp(-rate * dtSec);
}

export function shouldRunRenderLoop(state: RafLifecycleState): boolean {
  return !state.hidden && state.inViewport && !state.userPaused && !state.reducedMotion;
}

export function createFpsWindow(nowMs: number): FpsWindowState {
  return {
    frames: 0,
    windowStartMs: nowMs,
    lastFps: 60,
    lastFrameMs: 16.7,
  };
}

export function recordFpsFrame(
  win: FpsWindowState,
  nowMs: number,
  throttleMs: number = FPS_THROTTLE_MS,
): string | null {
  win.frames += 1;
  const elapsed = nowMs - win.windowStartMs;
  if (elapsed < throttleMs) {
    return null;
  }
  const fps = Math.max(1, Math.min(240, Math.round((win.frames * 1000) / elapsed)));
  const frameMs = elapsed / Math.max(1, win.frames);
  win.lastFps = fps;
  win.lastFrameMs = frameMs;
  win.frames = 0;
  win.windowStartMs = nowMs;
  return `${fps} FPS | ${frameMs.toFixed(1)} ms`;
}

export function isEditableTarget(target: EventTarget | null | undefined): boolean {
  if (!target || typeof target !== "object") return false;
  const el = target as {
    tagName?: unknown;
    isContentEditable?: unknown;
    getAttribute?: (name: string) => string | null;
  };
  if (el.isContentEditable === true) return true;
  if (typeof el.getAttribute === "function") {
    const attr = el.getAttribute("contenteditable");
    if (attr === "" || attr === "true" || attr === "plaintext-only") return true;
  }
  if (typeof el.tagName === "string") {
    const tag = el.tagName.toUpperCase();
    if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return true;
  }
  return false;
}

export function resolveStudioShortcut(
  ev: ShortcutKeyEventLike,
  tabCount: number,
): StudioShortcutAction | null {
  if (ev.ctrlKey || ev.metaKey || ev.altKey) return null;
  if (isEditableTarget(ev.target)) return null;

  const key = ev.key;
  if (key === "Escape") return { type: "closeHelp" };
  if (key === "?") return { type: "toggleHelp" };
  if (key === " " || ev.code === "Space") return { type: "togglePlay" };
  if (key === "r" || key === "R") return { type: "resetCamera" };
  if (key === "l" || key === "L") return { type: "toggleLocale" };
  if (key.length === 1 && key >= "1" && key <= "9") {
    const idx = Number.parseInt(key, 10) - 1;
    if (idx >= 0 && idx < tabCount) {
      return { type: "tab", index: idx };
    }
  }
  return null;
}
