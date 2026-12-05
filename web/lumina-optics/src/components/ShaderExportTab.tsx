import React, { useMemo, useState } from "react";
import {
  CAUCHY_PRESETS,
  type AbsorptionResult,
  type BrdfSliceResult,
  type DispersionResult,
  type PbrMaterialState,
} from "../engine/opticsTwin";
import { generateExportArtifact, type ExportFormat } from "../engine/shaderExport";
import type { Dictionary } from "../i18n/translations";
import { CopyIcon, DownloadIcon } from "./Icons";

interface ShaderExportTabProps {
  material: PbrMaterialState;
  brdf: BrdfSliceResult;
  dispersion: DispersionResult;
  absorption: AbsorptionResult;
  dict: Dictionary["exportTab"];
}

export const ShaderExportTab: React.FC<ShaderExportTabProps> = ({
  material,
  brdf,
  dispersion,
  absorption,
  dict,
}) => {
  const [format, setFormat] = useState<ExportFormat>("glsl");
  const [copied, setCopied] = useState(false);

  const artifact = useMemo(() => generateExportArtifact(format, material), [format, material]);
  const lines = useMemo(() => artifact.code.split("\n"), [artifact.code]);
  const cauchy = CAUCHY_PRESETS[material.opticalMaterial];

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(artifact.code);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      setCopied(false);
    }
  };

  const handleDownload = () => {
    const blob = new Blob([artifact.code], { type: artifact.mimeType });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = artifact.filename;
    anchor.click();
    URL.revokeObjectURL(url);
  };

  const handleDownloadSpecJson = () => {
    const spec = {
      studio: "Lumina Raytrace PBR — Wave 11 Photometric Spec",
      material,
      brdf: {
        f0Dielectric: brdf.f0Dielectric,
        alpha: brdf.alpha,
        peakNdf: brdf.peakNdf,
        hemisphericalAlbedoEst: brdf.hemisphericalAlbedoEst,
        energyConserving: brdf.energyConserving,
      },
      dispersion: {
        abbeNumber: dispersion.abbeNumber,
        nD587nm: dispersion.nD587nm,
        angularSpreadDeg: dispersion.angularSpreadDeg,
        brewsterAngleDeg: dispersion.brewsterAngleDeg,
        criticalAngleDeg: dispersion.criticalAngleDeg,
        tirCount: dispersion.tirCount,
      },
      absorption: {
        pathLengthMm: absorption.pathLengthMm,
        transmittance550nm: absorption.transmittance550nm,
        opticalDensity550nm: absorption.opticalDensity550nm,
        rgbTransmittance: absorption.rgbTransmittance,
      },
    };
    const blob = new Blob([JSON.stringify(spec, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = `lumina_${material.presetId}_photometric_spec.json`;
    anchor.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="export-layout">
      <section className="panel code-panel">
        <div className="panel-header">
          <div>
            <h2 className="panel-title">{dict.title}</h2>
            <p className="panel-subtitle">{dict.subtitle}</p>
          </div>
          <div className="export-actions">
            <button type="button" className="action-btn" onClick={handleCopy}>
              <CopyIcon size={15} />
              <span>{copied ? dict.copiedBtn : dict.copyBtn}</span>
            </button>
            <button type="button" className="action-btn action-btn-gold" onClick={handleDownload}>
              <DownloadIcon size={15} />
              <span>{dict.downloadBtn}</span>
            </button>
            <button type="button" className="action-btn" onClick={handleDownloadSpecJson}>
              <span>{dict.downloadSpecBtn}</span>
            </button>
            <button type="button" className="action-btn" onClick={() => window.print()}>
              <span>{dict.printPdfBtn}</span>
            </button>
          </div>
        </div>

        <div className="format-tab-row" role="tablist" aria-label="Shader export format">
          {(
            [
              { id: "glsl", label: dict.glslLabel },
              { id: "wgsl", label: dict.wgslLabel },
              { id: "usd", label: dict.usdLabel },
            ] as const
          ).map((item) => (
            <button
              key={item.id}
              type="button"
              role="tab"
              aria-selected={format === item.id}
              className={`pill-btn ${format === item.id ? "pill-btn-active" : ""}`}
              onClick={() => setFormat(item.id)}
            >
              {item.label}
            </button>
          ))}
        </div>

        <div className="code-frame" role="region" aria-label={artifact.filename}>
          <div className="code-frame-bar">
            <span className="mono-tag text-gold">{artifact.filename}</span>
            <span className="mono-tag">{`${lines.length} LOC // LIVE SYNC`}</span>
          </div>
          <pre className="code-pre scroll-contain">
            <code>
              {lines.map((line, idx) => (
                <div key={idx} className="code-line">
                  <span className="line-num">{String(idx + 1).padStart(3, " ")}</span>
                  <span className="line-text">{line || " "}</span>
                </div>
              ))}
            </code>
          </pre>
        </div>
      </section>

      <aside className="panel provenance-panel">
        <div className="panel-header compact">
          <h2 className="panel-title">{dict.provenanceTitle}</h2>
        </div>

        <dl className="provenance-list">
          <div className="prov-row">
            <dt>{dict.provenanceItems.preset}</dt>
            <dd className="text-gold">{material.name}</dd>
          </div>
          <div className="prov-row">
            <dt>{dict.provenanceItems.f0}</dt>
            <dd className="mono-val text-cyan">{brdf.f0Dielectric.toFixed(5)}</dd>
          </div>
          <div className="prov-row">
            <dt>{dict.provenanceItems.medium}</dt>
            <dd>{cauchy.label}</dd>
          </div>
          <div className="prov-row">
            <dt>{dict.provenanceItems.absorption}</dt>
            <dd className="mono-val text-emerald">
              {`${(absorption.transmittance550nm * 100).toFixed(2)}% (OD ${absorption.opticalDensity550nm.toFixed(3)})`}
            </dd>
          </div>
          <div className="prov-row">
            <dt>{dict.provenanceItems.energy}</dt>
            <dd className="text-emerald">
              {`albedo=${brdf.hemisphericalAlbedoEst.toFixed(4)} (${brdf.energyConserving ? "PASS" : "CLAMP"})`}
            </dd>
          </div>
          <div className="prov-row">
            <dt>{dict.provenanceItems.target}</dt>
            <dd className="mono-val text-violet">{artifact.filename}</dd>
          </div>
        </dl>

        <div className="notes-box">
          <h3 className="notes-title">{dict.pipelineNotesTitle}</h3>
          <ul className="notes-list">
            {dict.pipelineNotes.map((note, idx) => (
              <li key={idx}>{note}</li>
            ))}
          </ul>
        </div>
      </aside>
    </div>
  );
};

export default ShaderExportTab;
