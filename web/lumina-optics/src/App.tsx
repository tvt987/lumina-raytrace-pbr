import React, { Suspense, useCallback, useEffect, useMemo, useState } from "react";
import {
  MATERIAL_PRESETS,
  evaluateBrdfSlice,
  evaluateBvhBenchmark,
  evaluateDispersion,
  evaluateMonteCarloConvergence,
  hexToLinearRgb,
  type BvhBenchmarkInput,
  type MonteCarloInput,
  type PbrMaterialState,
} from "./engine/opticsTwin";
import { TRANSLATIONS, type Locale } from "./i18n/translations";
import { ApertureIcon, CodeExportIcon, CubeBvhIcon, GlobeIcon, PrismIcon } from "./components/Icons";
import { resolveStudioShortcut } from "./utils/studioMotion";

const StageTab = React.lazy(() => import("./components/StageTab"));
const BrdfPrismTab = React.lazy(() => import("./components/BrdfPrismTab"));
const BvhMonteCarloTab = React.lazy(() => import("./components/BvhMonteCarloTab"));
const ShaderExportTab = React.lazy(() => import("./components/ShaderExportTab"));

type WorkbenchTab = "stage" | "brdf" | "bvh" | "export";
const WORKBENCH_TABS: WorkbenchTab[] = ["stage", "brdf", "bvh", "export"];

const INITIAL_MATERIAL: PbrMaterialState = {
  presetId: MATERIAL_PRESETS[0].id,
  name: MATERIAL_PRESETS[0].labelEn,
  albedoHex: MATERIAL_PRESETS[0].albedoHex,
  roughness: MATERIAL_PRESETS[0].roughness,
  metalness: MATERIAL_PRESETS[0].metalness,
  ior: MATERIAL_PRESETS[0].ior,
  clearcoat: MATERIAL_PRESETS[0].clearcoat,
  transmission: MATERIAL_PRESETS[0].transmission,
  incidentDeg: 42,
  opticalMaterial: MATERIAL_PRESETS[0].opticalMaterial,
  prismApexDeg: 60,
};

const INITIAL_BVH: BvhBenchmarkInput = {
  triangleCount: 1_000_000,
  cTrav: 1.0,
  cIsect: 1.5,
  maxLeafTris: 4,
  sceneSkew: 0.68,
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
  const [activeTab, setActiveTab] = useState<WorkbenchTab>("stage");
  const [simPaused, setSimPaused] = useState<boolean>(false);
  const [cameraResetSeq, setCameraResetSeq] = useState<number>(0);
  const [showShortcuts, setShowShortcuts] = useState<boolean>(false);
  const [material, setMaterial] = useState<PbrMaterialState>(INITIAL_MATERIAL);
  const [bvhInput, setBvhInput] = useState<BvhBenchmarkInput>(INITIAL_BVH);
  const [mcInput, setMcInput] = useState<MonteCarloInput>(INITIAL_MC);

  const dict = TRANSLATIONS[locale];

  const brdf = useMemo(
    () =>
      evaluateBrdfSlice({
        roughness: material.roughness,
        metallic: material.metalness,
        ior: material.ior,
        incidentDeg: material.incidentDeg,
        albedo: hexToLinearRgb(material.albedoHex),
        samples: 91,
      }),
    [material.roughness, material.metalness, material.ior, material.incidentDeg, material.albedoHex],
  );

  const dispersion = useMemo(
    () =>
      evaluateDispersion({
        material: material.opticalMaterial,
        incidentDeg: material.incidentDeg,
        prismApexDeg: material.prismApexDeg,
        samples: 31,
      }),
    [material.opticalMaterial, material.incidentDeg, material.prismApexDeg],
  );

  const bvh = useMemo(() => evaluateBvhBenchmark(bvhInput), [bvhInput]);
  const mc = useMemo(() => evaluateMonteCarloConvergence(mcInput), [mcInput]);

  const sahStrategy = bvh.strategies[2];

  const handlePatchMaterial = (patch: Partial<PbrMaterialState>) => {
    setMaterial((prev) => ({ ...prev, ...patch }));
  };

  const handleSelectPreset = (presetId: string) => {
    const found = MATERIAL_PRESETS.find((p) => p.id === presetId);
    if (!found) return;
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
  };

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

  // Wave 9 VIP Pro Studio Keyboard Shortcuts (1-4 tabs, Space play/pause, R reset camera, L EN/VI, ? legend)
  useEffect(() => {
    const onKeyDown = (ev: KeyboardEvent) => {
      const action = resolveStudioShortcut(ev, WORKBENCH_TABS.length);
      if (!action) return;
      if (action.type === "tab") {
        setActiveTab(WORKBENCH_TABS[action.index]);
      } else if (action.type === "togglePlay") {
        ev.preventDefault();
        setSimPaused((prev) => !prev);
      } else if (action.type === "resetCamera") {
        setCameraResetSeq((n) => n + 1);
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
  }, [handleToggleLocale]);

  const tabItems: { id: WorkbenchTab; label: string; icon: React.ReactNode }[] = [
    { id: "stage", label: dict.tabs.stage, icon: <ApertureIcon size={15} /> },
    { id: "brdf", label: dict.tabs.brdf, icon: <PrismIcon size={15} /> },
    { id: "bvh", label: dict.tabs.bvh, icon: <CubeBvhIcon size={15} /> },
    { id: "export", label: dict.tabs.export, icon: <CodeExportIcon size={15} /> },
  ];

  return (
    <div className="app-shell">
      <header className="top-bar">
        <div className="top-bar-inner">
          <div className="brand-block">
            <div className="brand-emblem" aria-hidden="true">
              <PrismIcon size={22} />
            </div>
            <div className="brand-copy">
              <div className="brand-title-row">
                <h1>{dict.brandTitle}</h1>
                <span className="version-badge">{dict.versionBadge}</span>
              </div>
              <p className="brand-subtitle">{dict.brandSubtitle}</p>
            </div>
          </div>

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
              <span>{dict.headerKpis.sahThroughput}</span>
              <strong className="text-cyan">{sahStrategy.mraysPerSec.toFixed(1)} Mrays/s</strong>
            </div>
            <div className="kpi-pill">
              <span>{dict.headerKpis.misVrf}</span>
              <strong className="text-emerald">{mc.varianceReductionFactor.toFixed(1)}x</strong>
            </div>

            <div className="header-utility-actions">
              <button
                type="button"
                className={`shortcut-trigger-btn ${showShortcuts ? "shortcut-trigger-active" : ""}`}
                aria-expanded={showShortcuts}
                aria-label={dict.shortcuts.title}
                onClick={() => setShowShortcuts((v) => !v)}
                title="?"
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

        <nav className="tab-nav" aria-label="Workbench tabs">
          <div className="tab-nav-inner" role="tablist">
            {tabItems.map((tab) => (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={activeTab === tab.id}
                className={`tab-btn ${activeTab === tab.id ? "tab-btn-active" : ""}`}
                onClick={() => setActiveTab(tab.id)}
              >
                {tab.icon}
                <span>{tab.label}</span>
              </button>
            ))}
          </div>
        </nav>
      </header>

      <main className="main-stage">
        <Suspense fallback={<div className="tab-suspense">{dict.loading}</div>}>
          {activeTab === "stage" && (
            <StageTab
              material={material}
              onChangeMaterial={handlePatchMaterial}
              onSelectPreset={handleSelectPreset}
              brdf={brdf}
              bvh={bvh}
              locale={locale}
              dict={dict.stage}
              loadingLabel={dict.loading}
              paused={simPaused}
              onTogglePause={() => setSimPaused((v) => !v)}
              cameraResetSeq={cameraResetSeq}
              onResetCamera={() => setCameraResetSeq((n) => n + 1)}
            />
          )}
          {activeTab === "brdf" && (
            <BrdfPrismTab
              material={material}
              onChangeMaterial={handlePatchMaterial}
              brdf={brdf}
              dispersion={dispersion}
              locale={locale}
              dict={dict.brdf}
            />
          )}
          {activeTab === "bvh" && (
            <BvhMonteCarloTab
              bvhInput={bvhInput}
              onChangeBvh={(patch) => setBvhInput((prev) => ({ ...prev, ...patch }))}
              bvh={bvh}
              mcInput={mcInput}
              onChangeMc={(patch) => setMcInput((prev) => ({ ...prev, ...patch }))}
              mc={mc}
              dict={dict.bvh}
            />
          )}
          {activeTab === "export" && (
            <ShaderExportTab material={material} brdf={brdf} dict={dict.exportTab} />
          )}
        </Suspense>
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
              <span>{dict.shortcuts.tabs}</span>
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
