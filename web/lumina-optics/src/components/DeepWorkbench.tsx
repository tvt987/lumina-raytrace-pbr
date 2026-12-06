import React, { useMemo, useState } from "react";
import {
  MATERIAL_PRESETS,
  evaluateAbsorptionSpectrum,
  evaluateBrdfSlice,
  evaluateDispersion,
  ggxMultiscatterCompensation,
  hexToLinearRgb,
  type AbsorptionResult,
  type BrdfSliceResult,
  type BvhBenchmarkInput,
  type BvhBenchmarkResult,
  type DispersionResult,
  type MonteCarloInput,
  type MonteCarloResult,
  type PbrMaterialState,
} from "../engine/opticsTwin";
import type { Dictionary, Locale } from "../i18n/translations";
import BrdfPrismTab from "./BrdfPrismTab";
import BvhMonteCarloTab from "./BvhMonteCarloTab";
import ShaderExportTab from "./ShaderExportTab";

export interface DeepWorkbenchProps {
  readonly material: PbrMaterialState;
  readonly onChangeMaterial: (patch: Partial<PbrMaterialState>) => void;
  readonly onSelectPreset: (presetId: string) => void;
  readonly brdf: BrdfSliceResult;
  readonly dispersion: DispersionResult;
  readonly absorption: AbsorptionResult;
  readonly bvhInput: BvhBenchmarkInput;
  readonly onChangeBvh: (patch: Partial<BvhBenchmarkInput>) => void;
  readonly bvh: BvhBenchmarkResult;
  readonly mcInput: MonteCarloInput;
  readonly onChangeMc: (patch: Partial<MonteCarloInput>) => void;
  readonly mc: MonteCarloResult;
  readonly locale: Locale;
  readonly dict: Dictionary;
}

export const DeepWorkbench: React.FC<DeepWorkbenchProps> = React.memo(({
  material,
  onChangeMaterial,
  onSelectPreset,
  brdf,
  dispersion,
  absorption,
  bvhInput,
  onChangeBvh,
  bvh,
  mcInput,
  onChangeMc,
  mc,
  locale,
  dict,
}) => {
  const [slotIds, setSlotIds] = useState<[string, string, string]>([
    "specular_gold",
    "crown_bk7",
    "cut_diamond",
  ]);

  const comparatorCards = useMemo(() => {
    const pathLengthMm = material.pathLengthMm ?? 35;
    return slotIds.map((id) => {
      const preset = MATERIAL_PRESETS.find((p) => p.id === id) ?? MATERIAL_PRESETS[0];
      const brdfRes = evaluateBrdfSlice({
        roughness: preset.roughness,
        metallic: preset.metalness,
        ior: preset.ior,
        incidentDeg: material.incidentDeg,
        albedo: hexToLinearRgb(preset.albedoHex),
        samples: 61,
      });
      const dispRes = evaluateDispersion({
        material: preset.opticalMaterial,
        incidentDeg: material.incidentDeg,
        prismApexDeg: material.prismApexDeg,
        samples: 19,
      });
      const absRes = evaluateAbsorptionSpectrum({
        material: preset.opticalMaterial,
        pathLengthMm,
        samples: 19,
      });
      const f0Scalar = preset.metalness > 0.5 ? 0.9 : brdfRes.f0Dielectric;
      const msBoost = ggxMultiscatterCompensation(preset.roughness, f0Scalar);

      return { preset, brdfRes, dispRes, absRes, msBoost };
    });
  }, [slotIds, material.incidentDeg, material.prismApexDeg, material.pathLengthMm]);

  const handleSlotChange = (slotIdx: 0 | 1 | 2, nextId: string) => {
    setSlotIds((prev) => {
      const copy: [string, string, string] = [prev[0], prev[1], prev[2]];
      copy[slotIdx] = nextId;
      return copy;
    });
  };

  return (
    <div className="deep-workbench-stack" data-testid="deep-workbench">
      <section id="lab-brdf" className="workbench-section">
        <BrdfPrismTab
          material={material}
          onChangeMaterial={onChangeMaterial}
          brdf={brdf}
          dispersion={dispersion}
          absorption={absorption}
          locale={locale}
          dict={dict.brdf}
        />
      </section>

      <section id="lab-bvh" className="workbench-section">
        <BvhMonteCarloTab
          bvhInput={bvhInput}
          onChangeBvh={onChangeBvh}
          bvh={bvh}
          mcInput={mcInput}
          onChangeMc={onChangeMc}
          mc={mc}
          dict={dict.bvh}
        />
      </section>

      {/* Module 5: 3-Material Preset Snapshot Comparator */}
      <section id="lab-compare" className="workbench-section panel">
        <div className="panel-header">
          <div>
            <h2 className="panel-title">{dict.comparator.title}</h2>
            <p className="panel-subtitle">{dict.comparator.subtitle}</p>
          </div>
          <span className="mono-tag text-gold">
            {`theta_i=${material.incidentDeg.toFixed(0)}° | d=${(material.pathLengthMm ?? 35).toFixed(0)}mm`}
          </span>
        </div>

        <div className="comparator-grid">
          {comparatorCards.map((card, idx) => (
            <div key={idx} className="compare-card">
              <div className="compare-card-head">
                <span className="swatch-dot" style={{ backgroundColor: card.preset.albedoHex }} />
                <select
                  className="compare-select"
                  aria-label={`${dict.comparator.slotLabel} ${idx + 1}`}
                  value={card.preset.id}
                  onChange={(e) => handleSlotChange(idx as 0 | 1 | 2, e.target.value)}
                >
                  {MATERIAL_PRESETS.map((p) => (
                    <option key={p.id} value={p.id}>
                      {locale === "vi" ? p.labelVi : p.labelEn}
                    </option>
                  ))}
                </select>
              </div>

              <dl className="compare-metrics">
                <div className="compare-row">
                  <dt>{dict.comparator.metricF0}</dt>
                  <dd className="mono-val text-gold">{card.brdfRes.f0Dielectric.toFixed(4)}</dd>
                </div>
                <div className="compare-row">
                  <dt>{dict.comparator.metricAlpha}</dt>
                  <dd className="mono-val">{card.brdfRes.alpha.toFixed(4)}</dd>
                </div>
                <div className="compare-row">
                  <dt>{dict.comparator.metricPeakNdf}</dt>
                  <dd className="mono-val text-cyan">{card.brdfRes.peakNdf.toFixed(2)}</dd>
                </div>
                <div className="compare-row">
                  <dt>{dict.comparator.metricAbbe}</dt>
                  <dd className="mono-val text-violet">{card.dispRes.abbeNumber.toFixed(1)}</dd>
                </div>
                <div className="compare-row">
                  <dt>{dict.comparator.metricBeerT}</dt>
                  <dd className="mono-val text-emerald">
                    {(card.absRes.transmittance550nm * 100).toFixed(2)}%
                  </dd>
                </div>
                <div className="compare-row">
                  <dt>{dict.comparator.metricAlbedo}</dt>
                  <dd className="mono-val">{card.brdfRes.hemisphericalAlbedoEst.toFixed(4)}</dd>
                </div>
                <div className="compare-row">
                  <dt>{dict.comparator.metricMsBoost}</dt>
                  <dd className="mono-val text-gold">{card.msBoost.toFixed(3)}x</dd>
                </div>
              </dl>

              <button
                type="button"
                className="pill-btn compare-apply-btn"
                onClick={() => onSelectPreset(card.preset.id)}
              >
                {dict.comparator.applyToBench}
              </button>
            </div>
          ))}
        </div>
      </section>

      <section id="lab-export" className="workbench-section">
        <ShaderExportTab
          material={material}
          brdf={brdf}
          dispersion={dispersion}
          absorption={absorption}
          dict={dict.exportTab}
        />
      </section>
    </div>
  );
});

DeepWorkbench.displayName = "DeepWorkbench";

export default DeepWorkbench;
