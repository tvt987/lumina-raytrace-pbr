import React, {
  Suspense,
  startTransition,
  useCallback,
  useDeferredValue,
  useEffect,
  useMemo,
  useState,
} from "react";
import {
  CAUCHY_PRESETS,
  MATERIAL_PRESETS,
  evaluateAbsorptionSpectrum,
  evaluateBrdfSlice,
  evaluateBvhBenchmark,
  evaluateDispersion,
  evaluateMonteCarloConvergence,
  hexToLinearRgb,
  type BvhBenchmarkInput,
  type MonteCarloInput,
  type OpticalMaterialId,
  type PbrMaterialState,
} from "./engine/opticsTwin";
import { TRANSLATIONS, type Locale } from "./i18n/translations";
import { GlobeIcon, PrismIcon } from "./components/Icons";
import { resolveStudioShortcut } from "./utils/studioMotion";
import type {
  LightingRigMode,
  OpticalCameraPreset,
  SpecimenId,
} from "./graphics/opticalBenchScene";

// Rule 5: Keep T=0 chunks <= 5 (index, react, three, graphics-aaa, workbench-deep)
const loadProjectDocsDrawer = () => import("./components/ProjectDocsDrawer");
const OpticalStudioStage = React.lazy(() => import("./graphics/OpticalStudioStage"));
const DeepWorkbench = React.lazy(() => import("./components/DeepWorkbench"));
const ProjectDocsDrawer = React.lazy(loadProjectDocsDrawer);

const CAMERA_PRESET_ORDER: OpticalCameraPreset[] = ["bench", "prism", "bvh", "top"];
const SPECIMEN_ORDER: SpecimenId[] = ["prism", "gold_knot", "titanium_ring", "colorchecker"];
const ALBEDO_SWATCHES = ["#F5B942", "#D6F6FF", "#EEF4FF", "#B7C7D8", "#6BC4D8", "#E99848"];

const INITIAL_MATERIAL: PbrMaterialState = {
  presetId: MATERIAL_PRESETS[0].id,
  name: MATERIAL_PRESETS[0].labelEn,
  albedoHex: MATERIAL_PRESETS[0].albedoHex,
  roughness: 0.22,
  metalness: 0.96,
  ior: 1.52,
  clearcoat: 0.15,
  transmission: 0.0,
  incidentDeg: 48,
  opticalMaterial: "crown_glass",
  prismApexDeg: 60,
  pathLengthMm: 35,
};

const INITIAL_BVH: BvhBenchmarkInput = {
  triangleCount: 1_000_000,
  cTrav: 1.0,
  cIsect: 1.5,
  maxLeafTris: 4,
  sceneSkew: 0.72,
  rayCoherence: 0.78,
};

const INITIAL_MC: MonteCarloInput = {
  roughness: 0.18,
  lightSolidAngleSr: 0.14,
  maxSpp: 4096,
  powerBeta: 2.0,
  targetRmse: 0.01,
};

export const App: React.FC = () => {
  const [locale, setLocale] = useState<Locale>("en");
  const [simPaused, setSimPaused] = useState<boolean>(false);
  const [cameraResetSeq, setCameraResetSeq] = useState<number>(0);
  const [showShortcuts, setShowShortcuts] = useState<boolean>(false);
  const [railCollapsed, setRailCollapsed] = useState<boolean>(false);

  // Live 3D Zeiss Optical Bench State
  const [cameraPreset, setCameraPreset] = useState<OpticalCameraPreset>("bench");
  const [lightingMode, setLightingMode] = useState<LightingRigMode>("atelier");
  const [selectedSpecimen, setSelectedSpecimen] = useState<SpecimenId>("prism");
  const [showBvh, setShowBvh] = useState<boolean>(false);
  const [showRays, setShowRays] = useState<boolean>(true);
  const [bvhHeatmap, setBvhHeatmap] = useState<boolean>(false);
  const [wipeEnabled, setWipeEnabled] = useState<boolean>(true);
  const [wipeX, setWipeX] = useState<number>(0.58);
  const [bvhMaxDepth, setBvhMaxDepth] = useState<number>(2);
  const [deepMounted, setDeepMounted] = useState<boolean>(false);
  const [docsMounted, setDocsMounted] = useState<boolean>(false);

  // Rule 5: Defer below-the-fold workbench-deep chunk after initial hero paint (<= 4 T=0 JS fetches)
  useEffect(() => {
    const id = window.setTimeout(() => {
      startTransition(() => setDeepMounted(true));
    }, 220);
    return () => window.clearTimeout(id);
  }, []);

  // Calibrated Optics & Raytracing Twin State (urgent slider values + deferred heavy physics)
  const [material, setMaterial] = useState<PbrMaterialState>(INITIAL_MATERIAL);
  const [bvhInput, setBvhInput] = useState<BvhBenchmarkInput>(INITIAL_BVH);
  const [mcInput, setMcInput] = useState<MonteCarloInput>(INITIAL_MC);

  const deferredMaterial = useDeferredValue(material);
  const deferredBvhInput = useDeferredValue(bvhInput);
  const deferredMcInput = useDeferredValue(mcInput);
  const deferredBvhMaxDepth = useDeferredValue(bvhMaxDepth);

  const dict = TRANSLATIONS[locale];
  const pathLengthMm = material.pathLengthMm ?? 35;
  const deferredPathLengthMm = deferredMaterial.pathLengthMm ?? 35;

  const brdf = useMemo(
    () =>
      evaluateBrdfSlice({
        roughness: deferredMaterial.roughness,
        metallic: deferredMaterial.metalness,
        ior: deferredMaterial.ior,
        incidentDeg: deferredMaterial.incidentDeg,
        albedo: hexToLinearRgb(deferredMaterial.albedoHex),
        samples: 91,
      }),
    [
      deferredMaterial.roughness,
      deferredMaterial.metalness,
      deferredMaterial.ior,
      deferredMaterial.incidentDeg,
      deferredMaterial.albedoHex,
    ],
  );

  const dispersion = useMemo(
    () =>
      evaluateDispersion({
        material: deferredMaterial.opticalMaterial,
        incidentDeg: deferredMaterial.incidentDeg,
        prismApexDeg: deferredMaterial.prismApexDeg,
        samples: 31,
      }),
    [deferredMaterial.opticalMaterial, deferredMaterial.incidentDeg, deferredMaterial.prismApexDeg],
  );

  const absorption = useMemo(
    () =>
      evaluateAbsorptionSpectrum({
        material: deferredMaterial.opticalMaterial,
        pathLengthMm: deferredPathLengthMm,
        samples: 31,
      }),
    [deferredMaterial.opticalMaterial, deferredPathLengthMm],
  );

  const bvh = useMemo(() => evaluateBvhBenchmark(deferredBvhInput), [deferredBvhInput]);
  const mc = useMemo(() => evaluateMonteCarloConvergence(deferredMcInput), [deferredMcInput]);

  const sahStrategy = bvh.strategies[2];

  const handlePatchMaterial = useCallback((patch: Partial<PbrMaterialState>) => {
    setMaterial((prev) => ({ ...prev, ...patch }));
  }, []);

  const handlePatchMaterialDeferred = useCallback((patch: Partial<PbrMaterialState>) => {
    startTransition(() => {
      setMaterial((prev) => ({ ...prev, ...patch }));
    });
  }, []);

  const handleChangeBvh = useCallback((patch: Partial<BvhBenchmarkInput>) => {
    startTransition(() => {
      setBvhInput((prev) => ({ ...prev, ...patch }));
    });
  }, []);

  const handleChangeMc = useCallback((patch: Partial<MonteCarloInput>) => {
    startTransition(() => {
      setMcInput((prev) => ({ ...prev, ...patch }));
    });
  }, []);

  const handleSelectPreset = useCallback(
    (presetId: string) => {
      const found = MATERIAL_PRESETS.find((p) => p.id === presetId);
      if (!found) return;
      startTransition(() => {
        setMaterial((prev) => ({
          ...prev,
          presetId: found.id,
          name: locale === "vi" ? found.labelVi : found.labelEn,
          albedoHex: found.albedoHex,
          roughness: found.roughness,
          metalness: found.metalness,
          ior: found.ior,
          clearcoat: found.clearcoat,
          transmission: found.transmission,
          opticalMaterial: found.opticalMaterial,
        }));
        if (found.transmission > 0.5) {
          setSelectedSpecimen("prism");
        } else if (found.id === "anodized_titanium") {
          setSelectedSpecimen("titanium_ring");
        } else {
          setSelectedSpecimen("gold_knot");
        }
      });
    },
    [locale],
  );

  const handleToggleLocale = useCallback(() => {
    setLocale((prevLocale) => {
      const nextLocale: Locale = prevLocale === "en" ? "vi" : "en";
      setMaterial((prevMat) => {
        const preset = MATERIAL_PRESETS.find((p) => p.id === prevMat.presetId);
        if (!preset) return prevMat;
        return {
          ...prevMat,
          name: nextLocale === "vi" ? preset.labelVi : preset.labelEn,
        };
      });
      return nextLocale;
    });
  }, []);

  const handleSelectSpecimen = useCallback((specimen: SpecimenId) => {
    setSelectedSpecimen(specimen);
    if (specimen === "prism") {
      setShowRays(true);
    }
  }, []);

  const handleCameraPreset = useCallback((preset: OpticalCameraPreset) => {
    setCameraPreset(preset);
    if (preset === "prism") {
      setSelectedSpecimen("prism");
      setShowRays(true);
    } else if (preset === "bvh") {
      setShowBvh(true);
      setBvhMaxDepth(3);
    }
  }, []);

  const handleResetCamera = useCallback(() => {
    setCameraPreset("bench");
    setCameraResetSeq((n) => n + 1);
  }, []);

  // Rule 12: Explicit smooth scroll ONLY inside navigation click handlers (never global CSS)
  const scrollToSection = (sectionId: string) => {
    const el = document.getElementById(sectionId);
    if (el) {
      el.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  };

  useEffect(() => {
    const onKeyDown = (ev: KeyboardEvent) => {
      const action = resolveStudioShortcut(ev, CAMERA_PRESET_ORDER.length);
      if (!action) return;
      if (action.type === "tab") {
        handleCameraPreset(CAMERA_PRESET_ORDER[action.index]);
      } else if (action.type === "togglePlay") {
        ev.preventDefault();
        setSimPaused((prev) => !prev);
      } else if (action.type === "resetCamera") {
        handleResetCamera();
      } else if (action.type === "toggleLocale") {
        handleToggleLocale();
      } else if (action.type === "toggleHelp") {
        ev.preventDefault();
        setShowShortcuts((prev) => !prev);
      } else if (action.type === "closeHelp") {
        setShowShortcuts(false);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [handleCameraPreset, handleResetCamera, handleToggleLocale]);

  return (
    <div className="app-shell">
      <header className="top-bar">
        <div className="top-bar-inner">
          <div className="brand-block">
            <div className="brand-emblem" aria-hidden="true">
              <PrismIcon size={20} />
            </div>
            <div className="brand-copy">
              <div className="brand-title-row">
                <h1>{dict.brandTitle}</h1>
                <span className="version-badge">{dict.versionBadge}</span>
                <span className="twin-badge">{dict.engineTwinBadge}</span>
              </div>
              <p className="brand-subtitle">{dict.brandSubtitle}</p>
            </div>
          </div>

          <nav className="anchor-nav" aria-label="Studio sections">
            <button type="button" className="nav-pill" onClick={() => scrollToSection("hero-bench")}>
              {dict.nav.bench}
            </button>
            <button type="button" className="nav-pill" onClick={() => scrollToSection("lab-brdf")}>
              {dict.nav.brdf}
            </button>
            <button type="button" className="nav-pill" onClick={() => scrollToSection("lab-bvh")}>
              {dict.nav.bvh}
            </button>
            <button type="button" className="nav-pill" onClick={() => scrollToSection("lab-compare")}>
              {dict.nav.compare}
            </button>
            <button type="button" className="nav-pill" onClick={() => scrollToSection("lab-export")}>
              {dict.nav.export}
            </button>
          </nav>

          <div className="header-telemetry">
            <div className="kpi-pill">
              <span>{dict.headerKpis.f0}</span>
              <strong className="text-gold">{brdf.f0Dielectric.toFixed(3)}</strong>
            </div>
            <div className="kpi-pill">
              <span>{dict.headerKpis.abbe}</span>
              <strong className="text-violet">{dispersion.abbeNumber.toFixed(1)}</strong>
            </div>
            <div className="kpi-pill">
              <span>{dict.headerKpis.beerT}</span>
              <strong className="text-emerald">{(absorption.transmittance550nm * 100).toFixed(0)}%</strong>
            </div>
            <div className="kpi-pill">
              <span>{dict.headerKpis.sahThroughput}</span>
              <strong className="text-cyan">{sahStrategy.mraysPerSec.toFixed(0)} M/s</strong>
            </div>
            <div className="kpi-pill">
              <span>{dict.headerKpis.misVrf}</span>
              <strong className="text-gold">{mc.varianceReductionFactor.toFixed(1)}x</strong>
            </div>

            <div className="header-utility-actions">
              {docsMounted ? (
                <Suspense
                  fallback={
                    <button
                      type="button"
                      className="docs-launcher-btn"
                      data-testid="project-docs-launcher"
                      aria-haspopup="dialog"
                      aria-expanded={false}
                    >
                      <span>{locale === "vi" ? "Tài Liệu" : "Docs"}</span>
                    </button>
                  }
                >
                  <ProjectDocsDrawer locale={locale} initialOpen />
                </Suspense>
              ) : (
                <button
                  type="button"
                  className="docs-launcher-btn"
                  data-testid="project-docs-launcher"
                  aria-haspopup="dialog"
                  aria-expanded={false}
                  aria-label={locale === "vi" ? "Mở tài liệu dự án" : "Open project documentation"}
                  onPointerEnter={() => {
                    void loadProjectDocsDrawer();
                  }}
                  onFocus={() => {
                    void loadProjectDocsDrawer();
                  }}
                  onClick={() => {
                    if (typeof window !== "undefined") {
                      window.dispatchEvent(
                        new CustomEvent("tvt:pause-bg-webgl", { detail: { paused: true } }),
                      );
                    }
                    void loadProjectDocsDrawer();
                    setDocsMounted(true);
                  }}
                >
                  <svg
                    width={14}
                    height={14}
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.8"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    aria-hidden="true"
                  >
                    <path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20" />
                    <path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z" />
                    <line x1="9" y1="7" x2="16" y2="7" />
                    <line x1="9" y1="11" x2="15" y2="11" />
                  </svg>
                  <span>{locale === "vi" ? "Tài Liệu" : "Docs"}</span>
                </button>
              )}

              <button
                type="button"
                className={`shortcut-trigger-btn ${showShortcuts ? "shortcut-trigger-active" : ""}`}
                aria-expanded={showShortcuts}
                aria-label={dict.shortcuts.title}
                onClick={() => setShowShortcuts((v) => !v)}
              >
                <span className="shortcut-kbd">?</span>
                <span>{dict.shortcuts.btnLabel}</span>
              </button>

              <button
                type="button"
                className="locale-toggle"
                onClick={handleToggleLocale}
                aria-label="Toggle language EN / VI"
              >
                <GlobeIcon size={14} />
                <span>{locale === "en" ? "EN / VI" : "VI / EN"}</span>
              </button>
            </div>
          </div>
        </div>
      </header>

      <main className="main-stage">
        {/* PERSISTENT ABOVE-THE-FOLD HERO 3D OPTICAL BENCH (>= 64% x 580px) */}
        <section
          id="hero-bench"
          className={`hero-studio-grid ${railCollapsed ? "hero-rail-collapsed" : ""}`}
        >
          <div className="hero-viewport-column">
            <div className="viewport-frame hero-viewport-frame">
              <Suspense fallback={<div className="stage-loading">{dict.loading}</div>}>
                <OpticalStudioStage
                  material={deferredMaterial}
                  bvhNodes={bvh.bvhTreeNodes}
                  bvhMaxDepth={deferredBvhMaxDepth}
                  cameraPreset={cameraPreset}
                  lightingMode={lightingMode}
                  selectedSpecimen={selectedSpecimen}
                  showBvh={showBvh}
                  showRays={showRays}
                  bvhHeatmap={bvhHeatmap}
                  wipeEnabled={wipeEnabled}
                  wipeX={wipeX}
                  paused={simPaused}
                  resetSignal={cameraResetSeq}
                  onChangeCameraPreset={handleCameraPreset}
                  onToggleLightingMode={() =>
                    setLightingMode((m) => (m === "atelier" ? "obsidian" : "atelier"))
                  }
                  onSelectSpecimen={handleSelectSpecimen}
                  onChangeWipeX={setWipeX}
                  onToggleWipe={() => setWipeEnabled((v) => !v)}
                  onToggleBvh={() => setShowBvh((v) => !v)}
                  onToggleHeatmap={() => setBvhHeatmap((v) => !v)}
                  onToggleRays={() => setShowRays((v) => !v)}
                  onTogglePause={() => setSimPaused((v) => !v)}
                  onResetCamera={handleResetCamera}
                  dict={dict.stage}
                />
              </Suspense>
            </div>

            {/* Live Photometric Telemetry Strip directly below persistent 3D bench */}
            <div className="readout-strip">
              <div className="readout-cell">
                <span className="readout-label">{dict.stage.readouts.f0Dielectric}</span>
                <strong className="readout-value text-gold">{brdf.f0Dielectric.toFixed(4)}</strong>
              </div>
              <div className="readout-cell">
                <span className="readout-label">{dict.stage.readouts.peakNdf}</span>
                <strong className="readout-value text-cyan">{brdf.peakNdf.toFixed(2)}</strong>
              </div>
              <div className="readout-cell">
                <span className="readout-label">{dict.stage.readouts.abbeNumber}</span>
                <strong className="readout-value text-violet">{dispersion.abbeNumber.toFixed(1)}</strong>
              </div>
              <div className="readout-cell">
                <span className="readout-label">{dict.stage.readouts.beerT550}</span>
                <strong className="readout-value text-emerald">
                  {(absorption.transmittance550nm * 100).toFixed(1)}%
                </strong>
              </div>
              <div className="readout-cell">
                <span className="readout-label">{dict.stage.readouts.tirStatus}</span>
                <strong className={`readout-value ${dispersion.tirCount > 0 ? "text-gold" : "text-emerald"}`}>
                  {dispersion.tirCount > 0
                    ? `${dict.stage.readouts.tirActive} (${dispersion.tirCount})`
                    : dict.stage.readouts.tirClear}
                </strong>
              </div>
              <div className="readout-cell">
                <span className="readout-label">{dict.stage.readouts.energyStatus}</span>
                <strong className={`readout-value ${brdf.energyConserving ? "text-emerald" : "text-gold"}`}>
                  {brdf.energyConserving ? dict.stage.readouts.energyPass : dict.stage.readouts.energyWarn}
                </strong>
              </div>
            </div>
          </div>

          {/* RIGHT DOCKED ZEISS OPTICAL CALIBRATION RAIL (Collapsible, Zero-Ellipsis EN/VI) */}
          <aside className="panel controls-rail" aria-label={dict.stage.controlsTitle}>
            <div className="rail-head">
              <h2 className="panel-title">{dict.stage.controlsTitle}</h2>
              <button
                type="button"
                className="mini-btn"
                onClick={() => setRailCollapsed((v) => !v)}
              >
                {railCollapsed ? dict.stage.expandRail : dict.stage.collapseRail}
              </button>
            </div>

            {!railCollapsed && (
              <div className="rail-body">
                <div className="control-section">
                  <span className="section-label">{dict.stage.specimenLabel}</span>
                  <div className="specimen-grid">
                    {SPECIMEN_ORDER.map((id) => (
                      <button
                        key={id}
                        type="button"
                        className={`preset-chip ${selectedSpecimen === id ? "preset-chip-active" : ""}`}
                        onClick={() => handleSelectSpecimen(id)}
                      >
                        <span>{dict.stage.specimens[id]}</span>
                      </button>
                    ))}
                  </div>
                </div>

                <div className="control-section">
                  <span className="section-label">{dict.stage.opticalMediumLabel}</span>
                  <div className="medium-grid">
                    {(Object.keys(CAUCHY_PRESETS) as Exclude<OpticalMaterialId, "custom">[]).map((key) => {
                      const p = CAUCHY_PRESETS[key];
                      const shortName =
                        locale === "vi"
                          ? key === "crown_glass"
                            ? "BK7 Crown"
                            : key === "flint_glass"
                              ? "SF11 Flint"
                              : key === "sapphire"
                                ? "Sapphire"
                                : key === "diamond"
                                  ? "Kim Cương"
                                  : "Thạch Anh"
                          : key === "crown_glass"
                            ? "BK7 Crown"
                            : key === "flint_glass"
                              ? "SF11 Flint"
                              : key === "sapphire"
                                ? "Sapphire"
                                : key === "diamond"
                                  ? "Diamond"
                                  : "Fused Silica";
                      return (
                        <button
                          key={key}
                          type="button"
                          className={`mini-btn ${material.opticalMaterial === key ? "mini-btn-cyan" : ""}`}
                          onClick={() =>
                            handlePatchMaterialDeferred({
                              opticalMaterial: key,
                              ior: Number(p.a.toFixed(2)),
                            })
                          }
                        >
                          {shortName}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="control-section">
                  <span className="section-label">{dict.stage.presetsLabel}</span>
                  <div className="preset-grid">
                    {MATERIAL_PRESETS.slice(0, 4).map((preset) => (
                      <button
                        key={preset.id}
                        type="button"
                        className={`preset-chip ${material.presetId === preset.id ? "preset-chip-active" : ""}`}
                        onClick={() => handleSelectPreset(preset.id)}
                      >
                        <span className="swatch-dot" style={{ backgroundColor: preset.albedoHex }} />
                        <span>{locale === "vi" ? preset.labelVi : preset.labelEn}</span>
                      </button>
                    ))}
                  </div>
                </div>

                <div className="control-section">
                  <div className="slider-head">
                    <span className="section-label">{dict.stage.albedoLabel}</span>
                    <span className="mono-val">{material.albedoHex}</span>
                  </div>
                  <div className="swatch-row">
                    {ALBEDO_SWATCHES.map((hex) => (
                      <button
                        key={hex}
                        type="button"
                        aria-label={`Albedo ${hex}`}
                        className={`swatch-btn ${material.albedoHex.toUpperCase() === hex ? "swatch-btn-active" : ""}`}
                        style={{ backgroundColor: hex }}
                        onClick={() => handlePatchMaterial({ albedoHex: hex })}
                      />
                    ))}
                  </div>
                </div>

                <div className="sliders-stack">
                  <label className="slider-row">
                    <div className="slider-head">
                      <span>{dict.stage.incidentDeg}</span>
                      <span className="mono-val text-gold">{material.incidentDeg.toFixed(0)}°</span>
                    </div>
                    <input
                      type="range"
                      min={10}
                      max={78}
                      step={1}
                      value={material.incidentDeg}
                      onChange={(e) => handlePatchMaterial({ incidentDeg: parseFloat(e.target.value) })}
                    />
                  </label>

                  <label className="slider-row">
                    <div className="slider-head">
                      <span>{dict.stage.roughness}</span>
                      <span className="mono-val text-gold">{material.roughness.toFixed(2)}</span>
                    </div>
                    <input
                      type="range"
                      min={0.04}
                      max={0.95}
                      step={0.01}
                      value={material.roughness}
                      onChange={(e) => handlePatchMaterial({ roughness: parseFloat(e.target.value) })}
                    />
                  </label>

                  <label className="slider-row">
                    <div className="slider-head">
                      <span>{dict.stage.metalness}</span>
                      <span className="mono-val text-cyan">{material.metalness.toFixed(2)}</span>
                    </div>
                    <input
                      type="range"
                      min={0.0}
                      max={1.0}
                      step={0.01}
                      value={material.metalness}
                      onChange={(e) => handlePatchMaterial({ metalness: parseFloat(e.target.value) })}
                    />
                  </label>

                  <label className="slider-row">
                    <div className="slider-head">
                      <span>{dict.stage.ior}</span>
                      <span className="mono-val text-violet">{material.ior.toFixed(2)}</span>
                    </div>
                    <input
                      type="range"
                      min={1.05}
                      max={2.45}
                      step={0.01}
                      value={material.ior}
                      onChange={(e) => handlePatchMaterial({ ior: parseFloat(e.target.value) })}
                    />
                  </label>

                  <label className="slider-row">
                    <div className="slider-head">
                      <span>{dict.stage.pathLengthMm}</span>
                      <span className="mono-val text-emerald">{pathLengthMm.toFixed(0)} mm</span>
                    </div>
                    <input
                      type="range"
                      min={5}
                      max={250}
                      step={5}
                      value={pathLengthMm}
                      onChange={(e) => handlePatchMaterial({ pathLengthMm: parseFloat(e.target.value) })}
                    />
                  </label>

                  <label className="slider-row">
                    <div className="slider-head">
                      <span>{dict.stage.wipeSplit}</span>
                      <span className="mono-val text-gold">{Math.round(wipeX * 100)}%</span>
                    </div>
                    <input
                      type="range"
                      min={12}
                      max={88}
                      step={1}
                      value={Math.round(wipeX * 100)}
                      onChange={(e) => {
                        setWipeEnabled(true);
                        setWipeX(parseFloat(e.target.value) / 100);
                      }}
                    />
                  </label>

                  <label className="slider-row">
                    <div className="slider-head">
                      <span>{dict.stage.bvhDepthLabel}</span>
                      <span className="mono-val text-cyan">0..{bvhMaxDepth}</span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={3}
                      step={1}
                      value={bvhMaxDepth}
                      onChange={(e) => setBvhMaxDepth(parseInt(e.target.value, 10))}
                    />
                  </label>
                </div>
              </div>
            )}
          </aside>
        </section>

        {/* BELOW-THE-FOLD DEEP PHOTOMETRIC WORKBENCH (ONE SINGLE LAZY CHUNK, DEFERRED!) */}
        {deepMounted && (
          <Suspense fallback={<div className="tab-suspense">{dict.loading}</div>}>
            <DeepWorkbench
              material={deferredMaterial}
              onChangeMaterial={handlePatchMaterialDeferred}
              onSelectPreset={handleSelectPreset}
              brdf={brdf}
              dispersion={dispersion}
              absorption={absorption}
              bvhInput={deferredBvhInput}
              onChangeBvh={handleChangeBvh}
              bvh={bvh}
              mcInput={deferredMcInput}
              onChangeMc={handleChangeMc}
              mc={mc}
              locale={locale}
              dict={dict}
            />
          </Suspense>
        )}
      </main>

      <footer className="app-footer">
        <span>{dict.footerLeft}</span>
        <span className="footer-right">{dict.footerRight}</span>
      </footer>

      {showShortcuts && (
        <aside
          className="shortcut-legend-popover"
          role="dialog"
          aria-label={dict.shortcuts.title}
          data-testid="shortcut-legend"
        >
          <div className="shortcut-legend-head">
            <span>{dict.shortcuts.title}</span>
            <button
              type="button"
              className="shortcut-close-btn"
              onClick={() => setShowShortcuts(false)}
              aria-label={dict.shortcuts.close}
            >
              ESC
            </button>
          </div>
          <ul className="shortcut-legend-list">
            <li>
              <kbd className="shortcut-kbd">1-4</kbd>
              <span>{dict.shortcuts.cameras}</span>
            </li>
            <li>
              <kbd className="shortcut-kbd">Space</kbd>
              <span>{dict.shortcuts.playPause}</span>
            </li>
            <li>
              <kbd className="shortcut-kbd">R</kbd>
              <span>{dict.shortcuts.resetCam}</span>
            </li>
            <li>
              <kbd className="shortcut-kbd">L</kbd>
              <span>{dict.shortcuts.locale}</span>
            </li>
            <li>
              <kbd className="shortcut-kbd">?</kbd>
              <span>{dict.shortcuts.legend}</span>
            </li>
          </ul>
        </aside>
      )}
    </div>
  );
};

export default App;
