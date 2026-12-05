import React, { useMemo } from "react";
import {
  CAUCHY_PRESETS,
  type AbsorptionResult,
  type BrdfSliceResult,
  type DispersionResult,
  type OpticalMaterialId,
  type PbrMaterialState,
} from "../engine/opticsTwin";
import type { Dictionary, Locale } from "../i18n/translations";

interface BrdfPrismTabProps {
  material: PbrMaterialState;
  onChangeMaterial: (patch: Partial<PbrMaterialState>) => void;
  brdf: BrdfSliceResult;
  dispersion: DispersionResult;
  absorption: AbsorptionResult;
  locale: Locale;
  dict: Dictionary["brdf"];
}

export const BrdfPrismTab: React.FC<BrdfPrismTabProps> = ({
  material,
  onChangeMaterial,
  brdf,
  dispersion,
  absorption,
  locale,
  dict,
}) => {
  const pathLengthMm = material.pathLengthMm ?? 35;

  const polarData = useMemo(() => {
    const cx = 210;
    const cy = 198;
    const maxR = 158;

    const maxSpec = Math.max(
      0.25,
      ...brdf.slice.map((p) => Math.log10(1 + p.specularLuma * 24)),
    );
    const maxDiff = Math.max(0.2, ...brdf.slice.map((p) => p.diffuseLuma));

    const toPolar = (deg: number, radius: number) => {
      const rad = ((deg - 90) * Math.PI) / 180;
      return `${(cx + Math.cos(rad) * radius).toFixed(1)},${(cy + Math.sin(rad) * radius).toFixed(1)}`;
    };

    const specPoints = brdf.slice.map((p) => {
      const norm = Math.log10(1 + p.specularLuma * 24) / maxSpec;
      return toPolar(p.viewDeg, Math.max(4, norm * maxR));
    });
    const diffPoints = brdf.slice.map((p) => {
      const norm = (p.diffuseLuma / Math.max(maxDiff, 0.35)) * 0.42;
      return toPolar(p.viewDeg, Math.max(2, norm * maxR));
    });
    const fresnelPoints = brdf.slice.map((p) => toPolar(p.viewDeg, p.fresnelLuma * (maxR * 0.78)));

    const incRad = ((-material.incidentDeg - 90) * Math.PI) / 180;
    const reflRad = ((material.incidentDeg - 90) * Math.PI) / 180;

    return {
      cx,
      cy,
      maxR,
      specPolygon: `${cx},${cy} ${specPoints.join(" ")} ${cx},${cy}`,
      diffPolygon: `${cx},${cy} ${diffPoints.join(" ")} ${cx},${cy}`,
      fresnelPolyline: fresnelPoints.join(" "),
      incX: cx + Math.cos(incRad) * (maxR + 14),
      incY: cy + Math.sin(incRad) * (maxR + 14),
      reflX: cx + Math.cos(reflRad) * (maxR + 12),
      reflY: cy + Math.sin(reflRad) * (maxR + 12),
    };
  }, [brdf, material.incidentDeg]);

  const sliceChart = useMemo(() => {
    const padL = 44;
    const padR = 40;
    const padT = 18;
    const padB = 30;
    const w = 440;
    const h = 210;
    const innerW = w - padL - padR;
    const innerH = h - padT - padB;

    const maxLogTotal = Math.max(
      0.5,
      ...brdf.slice.map((p) => Math.log10(1 + p.totalBrdf * 18)),
    );

    const xOf = (deg: number) => padL + ((deg + 88) / 176) * innerW;
    const yBrdf = (val: number) =>
      padT + innerH - (Math.log10(1 + val * 18) / maxLogTotal) * innerH;
    const yFresnel = (f: number) => padT + innerH - f * innerH;

    return {
      w,
      h,
      padL,
      padR,
      padT,
      padB,
      innerW,
      innerH,
      specLine: brdf.slice.map((p) => `${xOf(p.viewDeg).toFixed(1)},${yBrdf(p.specularLuma).toFixed(1)}`).join(" "),
      diffLine: brdf.slice.map((p) => `${xOf(p.viewDeg).toFixed(1)},${yBrdf(p.diffuseLuma).toFixed(1)}`).join(" "),
      fresnelLine: brdf.slice.map((p) => `${xOf(p.viewDeg).toFixed(1)},${yFresnel(p.fresnelLuma).toFixed(1)}`).join(" "),
      peakX: xOf(brdf.specularPeakDeg),
      xOf,
    };
  }, [brdf]);

  const prismGeometry = useMemo(() => {
    const apexX = 270;
    const apexY = 34;
    const sideLen = 195;
    const halfApex = (material.prismApexDeg * Math.PI) / 360;

    const leftBaseX = apexX - Math.sin(halfApex) * sideLen;
    const leftBaseY = apexY + Math.cos(halfApex) * sideLen;
    const rightBaseX = apexX + Math.sin(halfApex) * sideLen;
    const rightBaseY = leftBaseY;

    const hitX = apexX - Math.sin(halfApex) * (sideLen * 0.56);
    const hitY = apexY + Math.cos(halfApex) * (sideLen * 0.56);

    const n1x = -Math.cos(halfApex);
    const n1y = -Math.sin(halfApex);

    const theta1 = (material.incidentDeg * Math.PI) / 180;
    const dirSrcX = n1x * Math.cos(-theta1) - n1y * Math.sin(-theta1);
    const dirSrcY = n1x * Math.sin(-theta1) + n1y * Math.cos(-theta1);
    const srcX = hitX + dirSrcX * 160;
    const srcY = hitY + dirSrcY * 160;

    const indices = [0, 5, 10, 15, 20, 25, dispersion.spectralSamples.length - 1];
    const rays = indices
      .filter((i) => i >= 0 && i < dispersion.spectralSamples.length)
      .map((i) => {
        const s = dispersion.spectralSamples[i];
        const t2 = (s.refractedDeg * Math.PI) / 180;
        const inX = -n1x;
        const inY = -n1y;
        const rdx = inX * Math.cos(-t2) - inY * Math.sin(-t2);
        const rdy = inX * Math.sin(-t2) + inY * Math.cos(-t2);

        const fx = rightBaseX - apexX;
        const fy = rightBaseY - apexY;
        const det = rdx * -fy - rdy * -fx;
        let tHit = 110;
        if (Math.abs(det) > 1e-5) {
          const tVal = ((apexX - hitX) * -fy - (apexY - hitY) * -fx) / det;
          if (tVal > 10 && tVal < 250) tHit = tVal;
        }
        const exitX = hitX + rdx * tHit;
        const exitY = hitY + rdy * tHit;

        const n2x = Math.cos(halfApex);
        const n2y = -Math.sin(halfApex);

        let endX: number;
        let endY: number;
        if (s.tir || s.exitDeg === null) {
          const dotN = rdx * n2x + rdy * n2y;
          const refX = rdx - 2 * dotN * n2x;
          const refY = rdy - 2 * dotN * n2y;
          endX = exitX + refX * 80;
          endY = exitY + refY * 80;
        } else {
          const t4 = (s.exitDeg * Math.PI) / 180;
          const outX = n2x * Math.cos(t4) - n2y * Math.sin(t4);
          const outY = n2x * Math.sin(t4) + n2y * Math.cos(t4);
          endX = exitX + outX * 180;
          endY = exitY + outY * 180;
        }

        return {
          wl: s.wavelengthNm,
          hex: s.hexColor,
          tir: s.tir,
          exitX,
          exitY,
          endX,
          endY,
        };
      });

    return {
      polygon: `${apexX.toFixed(1)},${apexY.toFixed(1)} ${rightBaseX.toFixed(1)},${rightBaseY.toFixed(1)} ${leftBaseX.toFixed(1)},${leftBaseY.toFixed(1)}`,
      hitX,
      hitY,
      srcX,
      srcY,
      normA: { x: hitX + n1x * 44, y: hitY + n1y * 44 },
      normB: { x: hitX - n1x * 44, y: hitY - n1y * 44 },
      rays,
    };
  }, [dispersion.spectralSamples, material.incidentDeg, material.prismApexDeg]);

  // Beer-Lambert Spectral Transmittance Curve Chart (400..700nm)
  const beerChart = useMemo(() => {
    const w = 540;
    const h = 152;
    const padL = 44;
    const padR = 20;
    const padT = 16;
    const padB = 26;
    const innerW = w - padL - padR;
    const innerH = h - padT - padB;
    const xOf = (wl: number) => padL + ((wl - 400) / 300) * innerW;
    const yOf = (t: number) => padT + innerH - Math.max(0, Math.min(1, t)) * innerH;

    const line = absorption.samples
      .map((s) => `${xOf(s.wavelengthNm).toFixed(1)},${yOf(s.transmittance).toFixed(1)}`)
      .join(" ");
    const area = `${padL},${padT + innerH} ${line} ${w - padR},${padT + innerH}`;
    return { w, h, padL, padR, padT, padB, innerW, innerH, xOf, yOf, line, area };
  }, [absorption.samples]);

  const catalogRows = useMemo(() => {
    const picks = [0, 5, 10, 15, 20, 25, dispersion.spectralSamples.length - 1];
    return picks
      .filter((idx) => idx >= 0 && idx < dispersion.spectralSamples.length)
      .map((idx) => ({
        disp: dispersion.spectralSamples[idx],
        abs: absorption.samples[Math.min(idx, absorption.samples.length - 1)],
      }));
  }, [dispersion.spectralSamples, absorption.samples]);

  return (
    <div className="two-col-grid">
      {/* LEFT: Cook-Torrance GGX Microfacet BRDF */}
      <section className="panel">
        <div className="panel-header">
          <div>
            <h2 className="panel-title">{dict.ggxTitle}</h2>
            <p className="panel-subtitle">{dict.ggxSubtitle}</p>
          </div>
          <span className="mono-tag text-gold">
            {`r=${material.roughness.toFixed(2)} | m=${material.metalness.toFixed(2)}`}
          </span>
        </div>

        <div className="inline-controls-grid">
          <label className="slider-row">
            <div className="slider-head">
              <span>Roughness</span>
              <span className="mono-val text-gold">{material.roughness.toFixed(2)}</span>
            </div>
            <input
              type="range"
              min={0.04}
              max={1.0}
              step={0.01}
              value={material.roughness}
              onChange={(e) => onChangeMaterial({ roughness: parseFloat(e.target.value) })}
            />
          </label>

          <label className="slider-row">
            <div className="slider-head">
              <span>Metalness</span>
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
              <span>{dict.incidentAngle}</span>
              <span className="mono-val text-violet">{material.incidentDeg.toFixed(0)} deg</span>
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
        </div>

        <div className="chart-card">
          <div className="chart-head">
            <span className="chart-title">{dict.polarTitle}</span>
            <div className="legend-row">
              <span className="legend-item"><i className="swatch-line bg-gold" />{dict.legendSpecular}</span>
              <span className="legend-item"><i className="swatch-line bg-cyan" />{dict.legendDiffuse}</span>
              <span className="legend-item"><i className="swatch-line bg-violet" />{dict.legendFresnel}</span>
            </div>
          </div>
          <svg viewBox="0 0 420 222" className="optics-svg" role="img" aria-label={dict.polarTitle}>
            <rect width="420" height="222" fill="#0B0D12" rx="8" />
            {[0.25, 0.5, 0.75, 1.0].map((f) => (
              <path
                key={f}
                d={`M ${polarData.cx - polarData.maxR * f} ${polarData.cy} A ${polarData.maxR * f} ${polarData.maxR * f} 0 0 1 ${polarData.cx + polarData.maxR * f} ${polarData.cy}`}
                fill="none"
                stroke="#1E2433"
                strokeWidth="1"
              />
            ))}
            {[-60, -30, 0, 30, 60].map((deg) => {
              const rad = ((deg - 90) * Math.PI) / 180;
              const x2 = polarData.cx + Math.cos(rad) * polarData.maxR;
              const y2 = polarData.cy + Math.sin(rad) * polarData.maxR;
              return (
                <g key={deg}>
                  <line x1={polarData.cx} y1={polarData.cy} x2={x2} y2={y2} stroke="#1E2433" strokeDasharray={deg === 0 ? undefined : "3 3"} />
                  <text
                    x={polarData.cx + Math.cos(rad) * (polarData.maxR + 12)}
                    y={polarData.cy + Math.sin(rad) * (polarData.maxR + 12) + 3}
                    fill="#94A3B8"
                    fontSize="9.5"
                    fontFamily="ui-monospace, Consolas, monospace"
                    textAnchor="middle"
                  >
                    {deg === 0 ? "N" : `${deg > 0 ? "+" : ""}${deg}°`}
                  </text>
                </g>
              );
            })}
            <line x1={polarData.cx - polarData.maxR - 14} y1={polarData.cy} x2={polarData.cx + polarData.maxR + 14} y2={polarData.cy} stroke="#334155" strokeWidth="1.5" />
            <polygon points={polarData.diffPolygon} fill="rgba(56, 189, 248, 0.22)" stroke="#38BDF8" strokeWidth="1.4" />
            <polygon points={polarData.specPolygon} fill="rgba(245, 166, 35, 0.28)" stroke="#F5A623" strokeWidth="2" />
            <polyline points={polarData.fresnelPolyline} fill="none" stroke="#A855F7" strokeWidth="1.4" strokeDasharray="4 3" />
            <line x1={polarData.incX} y1={polarData.incY} x2={polarData.cx} y2={polarData.cy} stroke="#F8FAFC" strokeWidth="2" />
            <circle cx={polarData.incX} cy={polarData.incY} r="3.5" fill="#F8FAFC" />
            <line x1={polarData.cx} y1={polarData.cy} x2={polarData.reflX} y2={polarData.reflY} stroke="#F5A623" strokeWidth="1.3" strokeDasharray="5 3" />
          </svg>
        </div>

        <div className="chart-card">
          <div className="chart-head">
            <span className="chart-title">{dict.sliceTitle}</span>
            <span className="mono-tag">{`Peak ${brdf.specularPeakDeg.toFixed(1)}°`}</span>
          </div>
          <svg viewBox={`0 0 ${sliceChart.w} ${sliceChart.h}`} className="optics-svg" role="img" aria-label={dict.sliceTitle}>
            <rect width={sliceChart.w} height={sliceChart.h} fill="#0B0D12" rx="8" />
            {[0, 0.25, 0.5, 0.75, 1].map((f) => {
              const y = sliceChart.padT + sliceChart.innerH * f;
              return <line key={f} x1={sliceChart.padL} y1={y} x2={sliceChart.w - sliceChart.padR} y2={y} stroke="#1B2132" />;
            })}
            {[-60, -30, 0, 30, 60].map((deg) => {
              const x = sliceChart.xOf(deg);
              return (
                <g key={deg}>
                  <line x1={x} y1={sliceChart.padT} x2={x} y2={sliceChart.padT + sliceChart.innerH} stroke="#1B2132" />
                  <text x={x} y={sliceChart.h - 10} fill="#94A3B8" fontSize="9.5" fontFamily="ui-monospace, Consolas, monospace" textAnchor="middle">
                    {`${deg > 0 ? "+" : ""}${deg}°`}
                  </text>
                </g>
              );
            })}
            <line x1={sliceChart.peakX} y1={sliceChart.padT} x2={sliceChart.peakX} y2={sliceChart.padT + sliceChart.innerH} stroke="#F5A623" strokeOpacity="0.45" strokeDasharray="3 3" />
            <polyline points={sliceChart.diffLine} fill="none" stroke="#38BDF8" strokeWidth="1.8" />
            <polyline points={sliceChart.fresnelLine} fill="none" stroke="#A855F7" strokeWidth="1.6" strokeDasharray="4 2" />
            <polyline points={sliceChart.specLine} fill="none" stroke="#F5A623" strokeWidth="2.3" />
          </svg>
        </div>

        <div className="mini-kpi-grid">
          <div className="kpi-box">
            <span>{dict.metrics.alpha}</span>
            <strong className="text-gold">{brdf.alpha.toFixed(4)}</strong>
          </div>
          <div className="kpi-box">
            <span>{dict.metrics.peakAngle}</span>
            <strong className="text-cyan">{brdf.specularPeakDeg.toFixed(1)}°</strong>
          </div>
          <div className="kpi-box">
            <span>{dict.metrics.fresnelIncident}</span>
            <strong className="text-violet">{(brdf.fresnelAtIncident * 100).toFixed(2)}%</strong>
          </div>
          <div className="kpi-box">
            <span>{dict.metrics.albedoIntegral}</span>
            <strong className="text-emerald">{brdf.hemisphericalAlbedoEst.toFixed(4)}</strong>
          </div>
        </div>
      </section>

      {/* RIGHT: Snell / Cauchy Dispersion & Beer-Lambert Absorption */}
      <section className="panel">
        <div className="panel-header">
          <div>
            <h2 className="panel-title">{dict.prismTitle}</h2>
            <p className="panel-subtitle">{dict.prismSubtitle}</p>
          </div>
          <span className={`status-pill ${dispersion.tirCount > 0 ? "status-pill-warn" : "status-pill-ok"}`}>
            {dispersion.tirCount > 0 ? dict.metrics.tirActive : dict.metrics.tirClear}
          </span>
        </div>

        <div className="preset-grid compact-presets">
          {(Object.keys(CAUCHY_PRESETS) as Exclude<OpticalMaterialId, "custom">[]).map((key) => {
            const p = CAUCHY_PRESETS[key];
            return (
              <button
                key={key}
                type="button"
                className={`preset-chip ${material.opticalMaterial === key ? "preset-chip-active" : ""}`}
                onClick={() => onChangeMaterial({ opticalMaterial: key, ior: Number(p.a.toFixed(2)) })}
              >
                <span>{locale === "vi" ? p.labelVi : p.label.split(" (")[0]}</span>
              </button>
            );
          })}
        </div>

        <div className="inline-controls-grid">
          <label className="slider-row">
            <div className="slider-head">
              <span>{dict.prismApex}</span>
              <span className="mono-val text-cyan">{material.prismApexDeg.toFixed(0)}°</span>
            </div>
            <input
              type="range"
              min={25}
              max={75}
              step={1}
              value={material.prismApexDeg}
              onChange={(e) => onChangeMaterial({ prismApexDeg: parseFloat(e.target.value) })}
            />
          </label>

          <label className="slider-row">
            <div className="slider-head">
              <span>{dict.incidentAngle}</span>
              <span className="mono-val text-gold">{material.incidentDeg.toFixed(0)}°</span>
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
              <span>{dict.pathThickness}</span>
              <span className="mono-val text-emerald">{pathLengthMm.toFixed(0)} mm</span>
            </div>
            <input
              type="range"
              min={5}
              max={250}
              step={5}
              value={pathLengthMm}
              onChange={(e) => onChangeMaterial({ pathLengthMm: parseFloat(e.target.value) })}
            />
          </label>
        </div>

        <div className="chart-card">
          <div className="chart-head">
            <span className="chart-title">
              {`n(lam) = ${dispersion.cauchyA.toFixed(4)} + ${dispersion.cauchyB.toFixed(5)}/lam^2`}
            </span>
            <span className="mono-tag text-violet">{`Vd = ${dispersion.abbeNumber.toFixed(1)} | Fan ${dispersion.angularSpreadDeg.toFixed(2)}°`}</span>
          </div>
          <svg viewBox="0 0 540 232" className="optics-svg" role="img" aria-label={dict.prismTitle}>
            <rect width="540" height="232" fill="#0B0D12" rx="8" />
            <line x1={prismGeometry.normA.x} y1={prismGeometry.normA.y} x2={prismGeometry.normB.x} y2={prismGeometry.normB.y} stroke="#475569" strokeWidth="1" strokeDasharray="3 3" />
            <polygon points={prismGeometry.polygon} fill="rgba(56, 189, 248, 0.08)" stroke="#38BDF8" strokeWidth="1.8" />
            <line x1={prismGeometry.srcX} y1={prismGeometry.srcY} x2={prismGeometry.hitX} y2={prismGeometry.hitY} stroke="#F8FAFC" strokeWidth="2.8" />
            {prismGeometry.rays.map((ray) => (
              <g key={ray.wl}>
                <line x1={prismGeometry.hitX} y1={prismGeometry.hitY} x2={ray.exitX} y2={ray.exitY} stroke={ray.hex} strokeWidth="1.6" opacity="0.72" />
                <line x1={ray.exitX} y1={ray.exitY} x2={ray.endX} y2={ray.endY} stroke={ray.hex} strokeWidth={ray.tir ? "1.6" : "2.1"} strokeDasharray={ray.tir ? "4 3" : undefined} opacity="0.94" />
              </g>
            ))}
          </svg>
        </div>

        {/* Beer-Lambert Spectral Attenuation Plot */}
        <div className="chart-card">
          <div className="chart-head">
            <span className="chart-title">{dict.beerTitle}</span>
            <span className="mono-tag text-emerald">{`T550=${(absorption.transmittance550nm * 100).toFixed(1)}% | OD=${absorption.opticalDensity550nm.toFixed(3)}`}</span>
          </div>
          <svg viewBox={`0 0 ${beerChart.w} ${beerChart.h}`} className="optics-svg" role="img" aria-label={dict.beerTitle}>
            <rect width={beerChart.w} height={beerChart.h} fill="#0B0D12" rx="8" />
            {[0, 0.25, 0.5, 0.75, 1.0].map((v) => {
              const y = beerChart.yOf(v);
              return (
                <g key={v}>
                  <line x1={beerChart.padL} y1={y} x2={beerChart.w - beerChart.padR} y2={y} stroke="#1B2132" />
                  <text x={beerChart.padL - 6} y={y + 3} fill="#94A3B8" fontSize="8.5" fontFamily="ui-monospace, Consolas, monospace" textAnchor="end">
                    {`${Math.round(v * 100)}%`}
                  </text>
                </g>
              );
            })}
            {[400, 450, 500, 550, 600, 650, 700].map((wl) => {
              const x = beerChart.xOf(wl);
              return (
                <g key={wl}>
                  <line x1={x} y1={beerChart.padT} x2={x} y2={beerChart.padT + beerChart.innerH} stroke="#1B2132" />
                  <text x={x} y={beerChart.h - 8} fill="#94A3B8" fontSize="8.5" fontFamily="ui-monospace, Consolas, monospace" textAnchor="middle">
                    {`${wl}nm`}
                  </text>
                </g>
              );
            })}
            <polygon points={beerChart.area} fill="rgba(16, 185, 129, 0.16)" />
            <polyline points={beerChart.line} fill="none" stroke="#10B981" strokeWidth="2.2" />
            {absorption.samples
              .filter((_, i) => i % 5 === 0)
              .map((s) => (
                <circle key={s.wavelengthNm} cx={beerChart.xOf(s.wavelengthNm)} cy={beerChart.yOf(s.transmittance)} r="3" fill={s.hexColor} stroke="#0B0D12" strokeWidth="1" />
              ))}
          </svg>
        </div>

        <div className="table-scroll scroll-contain">
          <table className="data-table">
            <thead>
              <tr>
                <th>{dict.tableHeaders.wavelength}</th>
                <th>{dict.tableHeaders.ior}</th>
                <th>{dict.tableHeaders.refract}</th>
                <th>{dict.tableHeaders.deviation}</th>
                <th>{dict.tableHeaders.fresnelR}</th>
                <th>{dict.tableHeaders.transmittance}</th>
                <th>{dict.tableHeaders.status}</th>
              </tr>
            </thead>
            <tbody>
              {catalogRows.map(({ disp: row, abs }) => (
                <tr key={row.wavelengthNm}>
                  <td className="mono-cell">
                    <span className="spectral-chip" style={{ backgroundColor: row.hexColor }} />
                    {row.wavelengthNm.toFixed(0)} nm
                  </td>
                  <td className="mono-cell">{row.ior.toFixed(5)}</td>
                  <td className="mono-cell">{row.refractedDeg.toFixed(2)}°</td>
                  <td className="mono-cell">
                    {row.deviationDeg !== null ? `${row.deviationDeg.toFixed(2)}°` : "--"}
                  </td>
                  <td className="mono-cell">{(row.fresnelR * 100).toFixed(2)}%</td>
                  <td className="mono-cell text-emerald">{(abs.transmittance * 100).toFixed(1)}%</td>
                  <td className={row.tir ? "text-gold" : "text-emerald"}>
                    {row.tir ? "TIR" : "EXIT"}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
};

export default BrdfPrismTab;
