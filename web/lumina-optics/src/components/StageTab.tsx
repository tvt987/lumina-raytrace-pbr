import React, { Suspense, useEffect, useState } from "react";
import {
  MATERIAL_PRESETS,
  type BrdfSliceResult,
  type BvhBenchmarkResult,
  type PbrMaterialState,
} from "../engine/opticsTwin";
import type { Dictionary, Locale } from "../i18n/translations";
import type { CameraPreset, SpecimenGeometry } from "./ThreePbrStage";

const ThreePbrStage = React.lazy(() => import("./ThreePbrStage"));

interface StageTabProps {
  material: PbrMaterialState;
  onChangeMaterial: (patch: Partial<PbrMaterialState>) => void;
  onSelectPreset: (presetId: string) => void;
  brdf: BrdfSliceResult;
  bvh: BvhBenchmarkResult;
  locale: Locale;
  dict: Dictionary["stage"];
  loadingLabel: string;
  paused?: boolean;
  onTogglePause?: () => void;
  cameraResetSeq?: number;
  onResetCamera?: () => void;
}

const ALBEDO_SWATCHES = ["#F5B942", "#D6F6FF", "#EEF4FF", "#1E2438", "#6BC4D8", "#C8644B", "#A855F7"];

export const StageTab: React.FC<StageTabProps> = ({
  material,
  onChangeMaterial,
  onSelectPreset,
  brdf,
  bvh,
  locale,
  dict,
  loadingLabel,
  paused = false,
  onTogglePause,
  cameraResetSeq = 0,
  onResetCamera,
}) => {
  const [cameraPreset, setCameraPreset] = useState<CameraPreset>("studio");
  const [geometry, setGeometry] = useState<SpecimenGeometry>("sphere");
  const [showBvh, setShowBvh] = useState(true);
  const [showRays, setShowRays] = useState(true);
  const [autoOrbit, setAutoOrbit] = useState(true);
  const [bvhMaxDepth, setBvhMaxDepth] = useState(2);

  useEffect(() => {
    if (cameraResetSeq > 0) {
      setCameraPreset("studio");
      setAutoOrbit(true);
    }
  }, [cameraResetSeq]);

  const visibleNodeCount = bvh.bvhTreeNodes.filter((n) => n.depth <= bvhMaxDepth).length;

  const handleCameraSwitch = (preset: CameraPreset) => {
    setCameraPreset(preset);
    if (preset === "prism") {
      setGeometry("prism");
      setShowRays(true);
      setAutoOrbit(false);
    } else if (preset === "bvh") {
      setShowBvh(true);
      setBvhMaxDepth(3);
    }
  };

  return (
    <div className="stage-layout">
      <section className="panel viewport-panel">
        <div className="panel-header">
          <div>
            <h2 className="panel-title">{dict.viewportTitle}</h2>
            <p className="panel-subtitle">{dict.viewportSubtitle}</p>
          </div>
          <div className="camera-btn-group" role="group" aria-label="Camera presets">
            {(["studio", "bvh", "prism"] as CameraPreset[]).map((preset) => (
              <button
                key={preset}
                type="button"
                className={`pill-btn ${cameraPreset === preset ? "pill-btn-active" : ""}`}
                onClick={() => handleCameraSwitch(preset)}
              >
                {dict.cameraPresets[preset]}
              </button>
            ))}
            {onTogglePause && (
              <button
                type="button"
                className={`pill-btn ${paused ? "pill-btn-active" : ""}`}
                aria-pressed={paused}
                onClick={onTogglePause}
                title="Space"
              >
                {paused ? dict.btnPlay : dict.btnPause}
              </button>
            )}
            <button
              type="button"
              className="pill-btn"
              onClick={() => {
                setCameraPreset("studio");
                setAutoOrbit(true);
                onResetCamera?.();
              }}
              title="R"
            >
              {dict.btnResetCam}
            </button>
          </div>
        </div>

        <div className="viewport-toolbar">
          <div className="toolbar-group">
            <span className="toolbar-label">{dict.geometryLabel}</span>
            {(["sphere", "prism", "torusknot"] as SpecimenGeometry[]).map((g) => (
              <button
                key={g}
                type="button"
                className={`mini-btn ${geometry === g ? "mini-btn-cyan" : ""}`}
                onClick={() => setGeometry(g)}
              >
                {dict.geometries[g]}
              </button>
            ))}
          </div>

          <div className="toolbar-group">
            <span className="toolbar-label">{dict.overlaysLabel}</span>
            <button
              type="button"
              className={`mini-btn ${showBvh ? "mini-btn-gold" : ""}`}
              onClick={() => setShowBvh((v) => !v)}
              aria-pressed={showBvh}
            >
              {dict.showBvh}
            </button>
            <button
              type="button"
              className={`mini-btn ${showRays ? "mini-btn-violet" : ""}`}
              onClick={() => setShowRays((v) => !v)}
              aria-pressed={showRays}
            >
              {dict.showRays}
            </button>
            <button
              type="button"
              className={`mini-btn ${autoOrbit ? "mini-btn-cyan" : ""}`}
              onClick={() => setAutoOrbit((v) => !v)}
              aria-pressed={autoOrbit}
            >
              {dict.autoOrbit}
            </button>
          </div>
        </div>

        <div className="viewport-frame">
          <Suspense fallback={<div className="stage-loading">{loadingLabel}</div>}>
            <ThreePbrStage
              material={material}
              bvhNodes={bvh.bvhTreeNodes}
              cameraPreset={cameraPreset}
              geometry={geometry}
              showBvh={showBvh}
              showRays={showRays}
              autoOrbit={autoOrbit}
              bvhMaxDepth={bvhMaxDepth}
              paused={paused}
              resetSignal={cameraResetSeq}
              dict={dict}
            />
          </Suspense>
        </div>

        <div className="readout-strip">
          <div className="readout-cell">
            <span className="readout-label">{dict.readouts.f0Dielectric}</span>
            <strong className="readout-value text-gold">{brdf.f0Dielectric.toFixed(4)}</strong>
          </div>
          <div className="readout-cell">
            <span className="readout-label">{dict.readouts.peakNdf}</span>
            <strong className="readout-value text-cyan">{brdf.peakNdf.toFixed(2)}</strong>
          </div>
          <div className="readout-cell">
            <span className="readout-label">{dict.readouts.fresnelGrazing}</span>
            <strong className="readout-value text-violet">
              {(brdf.fresnelAtGrazing * 100).toFixed(1)}%
            </strong>
          </div>
          <div className="readout-cell">
            <span className="readout-label">{dict.readouts.bvhNodes}</span>
            <strong className="readout-value">{showBvh ? `${visibleNodeCount} / 15` : "OFF"}</strong>
          </div>
          <div className="readout-cell">
            <span className="readout-label">{dict.readouts.energyStatus}</span>
            <strong className={`readout-value ${brdf.energyConserving ? "text-emerald" : "text-gold"}`}>
              {brdf.energyConserving ? dict.readouts.energyPass : dict.readouts.energyWarn}
            </strong>
          </div>
        </div>
      </section>

      <aside className="panel controls-panel">
        <div className="panel-header compact">
          <h2 className="panel-title">{dict.controlsTitle}</h2>
          <span className="mono-tag">{material.name}</span>
        </div>

        <div className="control-section">
          <span className="section-label">{dict.presetsLabel}</span>
          <div className="preset-grid">
            {MATERIAL_PRESETS.map((preset) => (
              <button
                key={preset.id}
                type="button"
                className={`preset-chip ${material.presetId === preset.id ? "preset-chip-active" : ""}`}
                onClick={() => onSelectPreset(preset.id)}
              >
                <span className="swatch-dot" style={{ backgroundColor: preset.albedoHex }} />
                <span>{locale === "vi" ? preset.labelVi : preset.labelEn}</span>
              </button>
            ))}
          </div>
        </div>

        <div className="control-section">
          <div className="slider-head">
            <span className="section-label">{dict.albedoLabel}</span>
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
                onClick={() => onChangeMaterial({ albedoHex: hex })}
              />
            ))}
          </div>
        </div>

        <div className="sliders-stack">
          <label className="slider-row">
            <div className="slider-head">
              <span>{dict.roughness}</span>
              <span className="mono-val text-gold">{material.roughness.toFixed(2)}</span>
            </div>
            <input
              type="range"
              min={0.02}
              max={1.0}
              step={0.01}
              value={material.roughness}
              onChange={(e) => onChangeMaterial({ roughness: parseFloat(e.target.value) })}
            />
          </label>

          <label className="slider-row">
            <div className="slider-head">
              <span>{dict.metalness}</span>
              <span className="mono-val text-cyan">{material.metalness.toFixed(2)}</span>
            </div>
            <input
              type="range"
              min={0.0}
              max={1.0}
              step={0.01}
              value={material.metalness}
              onChange={(e) => onChangeMaterial({ metalness: parseFloat(e.target.value) })}
            />
          </label>

          <label className="slider-row">
            <div className="slider-head">
              <span>{dict.ior}</span>
              <span className="mono-val text-violet">{material.ior.toFixed(2)}</span>
            </div>
            <input
              type="range"
              min={1.0}
              max={2.5}
              step={0.01}
              value={material.ior}
              onChange={(e) => onChangeMaterial({ ior: parseFloat(e.target.value) })}
            />
          </label>

          <label className="slider-row">
            <div className="slider-head">
              <span>{dict.clearcoat}</span>
              <span className="mono-val">{material.clearcoat.toFixed(2)}</span>
            </div>
            <input
              type="range"
              min={0.0}
              max={1.0}
              step={0.01}
              value={material.clearcoat}
              onChange={(e) => onChangeMaterial({ clearcoat: parseFloat(e.target.value) })}
            />
          </label>

          <label className="slider-row">
            <div className="slider-head">
              <span>{dict.transmission}</span>
              <span className="mono-val text-cyan">{material.transmission.toFixed(2)}</span>
            </div>
            <input
              type="range"
              min={0.0}
              max={1.0}
              step={0.01}
              value={material.transmission}
              onChange={(e) => onChangeMaterial({ transmission: parseFloat(e.target.value) })}
            />
          </label>

          <label className="slider-row">
            <div className="slider-head">
              <span>{dict.incidentDeg}</span>
              <span className="mono-val text-gold">{material.incidentDeg.toFixed(0)} deg</span>
            </div>
            <input
              type="range"
              min={5}
              max={80}
              step={1}
              value={material.incidentDeg}
              onChange={(e) => onChangeMaterial({ incidentDeg: parseFloat(e.target.value) })}
            />
          </label>

          <label className="slider-row">
            <div className="slider-head">
              <span>{dict.bvhDepthLabel}</span>
              <span className="mono-val text-violet">Depth 0..{bvhMaxDepth}</span>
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
      </aside>
    </div>
  );
};

export default StageTab;
