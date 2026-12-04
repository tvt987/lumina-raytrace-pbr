import { describe, expect, it } from "vitest";
import {
  clampFrameDelta,
  createFpsWindow,
  expDampAlpha,
  isEditableTarget,
  recordFpsFrame,
  resolveStudioShortcut,
  shouldRunRenderLoop,
} from "./studioMotion";
import { TRANSLATIONS } from "../i18n/translations";

function flattenKeys(obj: Record<string, unknown>, prefix = ""): string[] {
  const out: string[] = [];
  for (const [k, v] of Object.entries(obj)) {
    const next = prefix ? `${prefix}.${k}` : k;
    if (v && typeof v === "object" && !Array.isArray(v)) {
      out.push(...flattenKeys(v as Record<string, unknown>, next));
    } else {
      out.push(next);
    }
  }
  return out.sort();
}

describe("Wave 9 60/120Hz Darkroom PBR Stage Lifecycle & VIP Shortcuts (Lumina Optics)", () => {
  it("clamps real frame delta to 0.05s and resets cleanly to 0 on resume", () => {
    expect(clampFrameDelta(3000, null)).toBe(0);
    expect(clampFrameDelta(3016.67, 3000)).toBeCloseTo(0.01667, 4);
    expect(clampFrameDelta(3008.33, 3000)).toBeCloseTo(0.00833, 4);
    expect(clampFrameDelta(8500, 3000)).toBe(0.05);
    expect(clampFrameDelta(2900, 3000)).toBe(0);
  });

  it("keeps exponential orbit damping identical across 60Hz and 120Hz displays", () => {
    let a60 = 0;
    for (let i = 0; i < 60; i++) a60 += (1 - a60) * expDampAlpha(7.5, 1 / 60);
    let a120 = 0;
    for (let i = 0; i < 120; i++) a120 += (1 - a120) * expDampAlpha(7.5, 1 / 120);
    expect(Math.abs(a60 - a120)).toBeLessThan(1e-6);
  });

  it("pauses rAF on hidden tab, off-screen viewport, user pause, or reduced motion", () => {
    expect(shouldRunRenderLoop({ hidden: false, inViewport: true, userPaused: false, reducedMotion: false })).toBe(true);
    expect(shouldRunRenderLoop({ hidden: true, inViewport: true, userPaused: false, reducedMotion: false })).toBe(false);
    expect(shouldRunRenderLoop({ hidden: false, inViewport: false, userPaused: false, reducedMotion: false })).toBe(false);
    expect(shouldRunRenderLoop({ hidden: false, inViewport: true, userPaused: true, reducedMotion: false })).toBe(false);
    expect(shouldRunRenderLoop({ hidden: false, inViewport: true, userPaused: false, reducedMotion: true })).toBe(false);
  });

  it("throttles live FPS telemetry formatting to 500ms windows", () => {
    const win = createFpsWindow(0);
    for (let i = 1; i <= 29; i++) {
      expect(recordFpsFrame(win, i * 16.6667, 500)).toBeNull();
    }
    expect(recordFpsFrame(win, 500, 500)).toBe("60 FPS | 16.7 ms");
  });

  it("routes VIP shortcuts (1-4, Space, R, L, ?) while ignoring editable inputs", () => {
    expect(resolveStudioShortcut({ key: "1", target: null }, 4)).toEqual({ type: "tab", index: 0 });
    expect(resolveStudioShortcut({ key: "4", target: null }, 4)).toEqual({ type: "tab", index: 3 });
    expect(resolveStudioShortcut({ key: "5", target: null }, 4)).toBeNull();
    expect(resolveStudioShortcut({ key: " ", code: "Space", target: null }, 4)).toEqual({ type: "togglePlay" });
    expect(resolveStudioShortcut({ key: "r", target: null }, 4)).toEqual({ type: "resetCamera" });
    expect(resolveStudioShortcut({ key: "L", target: null }, 4)).toEqual({ type: "toggleLocale" });
    expect(resolveStudioShortcut({ key: "?", target: null }, 4)).toEqual({ type: "toggleHelp" });
    expect(resolveStudioShortcut({ key: "Escape", target: null }, 4)).toEqual({ type: "closeHelp" });

    expect(isEditableTarget({ tagName: "INPUT" } as unknown as EventTarget)).toBe(true);
    expect(resolveStudioShortcut({ key: "r", target: { tagName: "INPUT" } as unknown as EventTarget }, 4)).toBeNull();
    expect(resolveStudioShortcut({ key: " ", target: { tagName: "TEXTAREA" } as unknown as EventTarget }, 4)).toBeNull();
    expect(resolveStudioShortcut({ key: "l", target: { tagName: "SELECT" } as unknown as EventTarget }, 4)).toBeNull();
    expect(resolveStudioShortcut({ key: "2", target: { isContentEditable: true } as unknown as EventTarget }, 4)).toBeNull();
  });

  it("maintains EN/VI dictionary parity and zero UI emojis across all Wave 9 strings", () => {
    const enKeys = flattenKeys(TRANSLATIONS.en as unknown as Record<string, unknown>);
    const viKeys = flattenKeys(TRANSLATIONS.vi as unknown as Record<string, unknown>);
    expect(enKeys).toEqual(viKeys);
    const emojiRe = /[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u;
    expect(emojiRe.test(JSON.stringify(TRANSLATIONS))).toBe(false);
  });
});
