import React, { useMemo } from "react";
import {
  CAUCHY_PRESETS,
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
  locale: Locale;
  dict: Dictionary["brdf"];
}

export const BrdfPrismTab: React.FC<BrdfPrismTabProps> = ({
  material,
  onChangeMaterial,
  brdf,
  dispersion,
  locale,
  dict,
}) => {
  // Polar GGX Specular Lobe path construction
  const polarData = useMemo(() => {
    const cx = 210;
    const cy = 200;
    const maxR = 162;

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

  // Angular Cartesian Slice Chart (-88..+88 deg)
  const sliceChart = useMemo(() => {
    const padL = 44;
    const padR = 40;
    const padT = 18;
    const padB = 30;
    const w = 440;
    const h = 215;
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

    const specLine = brdf.slice
      .map((p) => `${xOf(p.viewDeg).toFixed(1)},${yBrdf(p.specularLuma).toFixed(1)}`)
      .join(" ");
    const diffLine = brdf.slice
      .map((p) => `${xOf(p.viewDeg).toFixed(1)},${yBrdf(p.diffuseLuma).toFixed(1)}`)
      .join(" ");
    const fresnelLine = brdf.slice
      .map((p) => `${xOf(p.viewDeg).toFixed(1)},${yFresnel(p.fresnelLuma).toFixed(1)}`)
      .join(" ");

    return {
      w,
      h,
      padL,
      padR,
      padT,
      padB,
      innerW,
      innerH,
      specLine,
      diffLine,
      fresnelLine,
      peakX: xOf(brdf.specularPeakDeg),
      xOf,
    };
  }, [brdf]);

  // Interactive Prism Optical Path SVG geometry
  const prismGeometry = useMemo(() => {
    const apexX = 270;
    const apexY = 38;
    const sideLen = 205;
    const halfApex = (material.prismApexDeg * Math.PI) / 360;

    const leftBaseX = apexX - Math.sin(halfApex) * sideLen;
    const leftBaseY = apexY + Math.cos(halfApex) * sideLen;
    const rightBaseX = apexX + Math.sin(halfApex) * sideLen;
    const rightBaseY = leftBaseY;

    // Hit point halfway down left face
    const hitX = apexX - Math.sin(halfApex) * (sideLen * 0.56);
    const hitY = apexY + Math.cos(halfApex) * (sideLen * 0.56);

    // Outward normal of left face: (-cos(halfApex), -sin(halfApex))
    const n1x = -Math.cos(halfApex);
    const n1y = -Math.sin(halfApex);

    // Incoming beam angle theta1 measured from outward normal toward base
    const theta1 = (material.incidentDeg * Math.PI) / 180;
    // Direction from hit toward source (rotate n1 counter-clockwise by -theta1)
    const dirSrcX = n1x * Math.cos(-theta1) - n1y * Math.sin(-theta1);
    const dirSrcY = n1x * Math.sin(-theta1) + n1y * Math.cos(-theta1);
    const srcX = hitX + dirSrcX * 165;
    const srcY = hitY + dirSrcY * 165;

    // Sample 7 representative wavelengths for crisp optical fan
    const indices = [0, 5, 10, 15, 20, 25, dispersion.spectralSamples.length - 1];
    const rays = indices
      .filter((i) => i >= 0 && i < dispersion.spectralSamples.length)
      .map((i) => {
        const s = dispersion.spectralSamples[i];
        const t2 = (s.refractedDeg * Math.PI) / 180;
        // Inward normal of left face = (-n1x, -n1y)
        const inX = -n1x;
        const inY = -n1y;
        // Refracted ray bends toward inward normal: rotate inward normal by -t2
        const rdx = inX * Math.cos(-t2) - inY * Math.sin(-t2);
        const rdy = inX * Math.sin(-t2) + inY * Math.cos(-t2);

        // Intersect with right face line from (apexX, apexY) to (rightBaseX, rightBaseY)
        const fx = rightBaseX - apexX;
        const fy = rightBaseY - apexY;
        const det = rdx * (-fy) - rdy * (-fx);
        const rhsX = apexX - hitX;
        const rhsY = apexY - hitY;
        let tHit = 115;
        if (Math.abs(det) > 1e-5) {
          const tVal = (rhsX * (-fy) - rhsY * (-fx)) / det;
          if (tVal > 10 && tVal < 260) tHit = tVal;
        }
        const exitX = hitX + rdx * tHit;
        const exitY = hitY + rdy * tHit;

        // Right face outward normal: (+cos(halfApex), -sin(halfApex))
        const n2x = Math.cos(halfApex);
        const n2y = -Math.sin(halfApex);

        let endX: number;
        let endY: number;
        if (s.tir || s.exitDeg === null) {
          // Reflect internally downward toward prism base
          const dotN = rdx * n2x + rdy * n2y;
          const refX = rdx - 2 * dotN * n2x;
          const refY = rdy - 2 * dotN * n2y;
          endX = exitX + refX * 82;
          endY = exitY + refY * 82;
        } else {
          const t4 = (s.exitDeg * Math.PI) / 180;
          const outX = n2x * Math.cos(t4) - n2y * Math.sin(t4);
          const outY = n2x * Math.sin(t4) + n2y * Math.cos(t4);
          endX = exitX + outX * 185;
          endY = exitY + outY * 185;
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
      normA: { x: hitX + n1x * 46, y: hitY + n1y * 46 },
      normB: { x: hitX - n1x * 46, y: hitY - n1y * 46 },
      rays,
    };
  }, [dispersion.spectralSamples, material.incidentDeg, material.prismApexDeg]);

  const catalogRows = useMemo(() => {
    const picks = [0, 5, 9, 15, 19, 26, dispersion.spectralSamples.length - 1];
    return picks
      .filter((idx) => idx >= 0 && idx < dispersion.spectralSamples.length)
      .map((idx) => dispersion.spectralSamples[idx]);
  }, [dispersion.spectralSamples]);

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
            {`R=${material.roughness.toFixed(2)} | M=${material.metalness.toFixed(2)}`}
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
          <svg viewBox="0 0 420 228" className="optics-svg" role="img" aria-label={dict.polarTitle}>
            <rect width="420" height="228" fill="#0B0D14" rx="8" />
            {[0.25, 0.5, 0.75, 1.0].map((f) => (
              <path
                key={f}
                d={`M ${polarData.cx - polarData.maxR * f} ${polarData.cy} A ${polarData.maxR * f} ${polarData.maxR * f} 0 0 1 ${polarData.cx + polarData.maxR * f} ${polarData.cy}`}
                fill="none"
                stroke="#1E2438"
                strokeWidth="1"
              />
            ))}
            {[-60, -30, 0, 30, 60].map((deg) => {
              const rad = ((deg - 90) * Math.PI) / 180;
              const x2 = polarData.cx + Math.cos(rad) * polarData.maxR;
              const y2 = polarData.cy + Math.sin(rad) * polarData.maxR;
              return (
                <g key={deg}>
                  <line
                    x1={polarData.cx}
                    y1={polarData.cy}
                    x2={x2}
                    y2={y2}
                    stroke="#1E2438"
                    strokeDasharray={deg === 0 ? undefined : "3 3"}
                  />
                  <text
                    x={polarData.cx + Math.cos(rad) * (polarData.maxR + 12)}
                    y={polarData.cy + Math.sin(rad) * (polarData.maxR + 12) + 3}
                    fill="#64748B"
                    fontSize="9.5"
                    fontFamily="JetBrains Mono, monospace"
                    textAnchor="middle"
                  >
                    {deg === 0 ? "N" : `${deg > 0 ? "+" : ""}${deg}°`}
                  </text>
                </g>
              );
            })}
            <line
              x1={polarData.cx - polarData.maxR - 14}
              y1={polarData.cy}
              x2={polarData.cx + polarData.maxR + 14}
              y2={polarData.cy}
              stroke="#334155"
              strokeWidth="1.5"
            />
            <polygon points={polarData.diffPolygon} fill="rgba(34, 211, 238, 0.22)" stroke="#22D3EE" strokeWidth="1.4" />
            <polygon points={polarData.specPolygon} fill="rgba(245, 158, 11, 0.28)" stroke="#F59E0B" strokeWidth="2" />
            <polyline points={polarData.fresnelPolyline} fill="none" stroke="#A855F7" strokeWidth="1.4" strokeDasharray="4 3" />

            {/* Incident ray L */}
            <line
              x1={polarData.incX}
              y1={polarData.incY}
              x2={polarData.cx}
              y2={polarData.cy}
              stroke="#F8FAFC"
              strokeWidth="2"
            />
            <circle cx={polarData.incX} cy={polarData.incY} r="3.5" fill="#F8FAFC" />
            <text x={polarData.incX - 6} y={polarData.incY - 6} fill="#F8FAFC" fontSize="10" fontFamily="JetBrains Mono, monospace">
              L
            </text>

            {/* Ideal Mirror vector R */}
            <line
              x1={polarData.cx}
              y1={polarData.cy}
              x2={polarData.reflX}
              y2={polarData.reflY}
              stroke="#F59E0B"
              strokeWidth="1.3"
              strokeDasharray="5 3"
            />
            <text x={polarData.reflX + 5} y={polarData.reflY - 4} fill="#F59E0B" fontSize="10" fontFamily="JetBrains Mono, monospace">
              R
            </text>
          </svg>
        </div>

        <div className="chart-card">
          <div className="chart-head">
            <span className="chart-title">{dict.sliceTitle}</span>
            <span className="mono-tag">{`Peak ${brdf.specularPeakDeg.toFixed(1)} deg`}</span>
          </div>
          <svg
            viewBox={`0 0 ${sliceChart.w} ${sliceChart.h}`}
            className="optics-svg"
            role="img"
            aria-label={dict.sliceTitle}
          >
            <rect width={sliceChart.w} height={sliceChart.h} fill="#0B0D14" rx="8" />
            {[0, 0.25, 0.5, 0.75, 1].map((f) => {
              const y = sliceChart.padT + sliceChart.innerH * f;
              return (
                <line
                  key={f}
                  x1={sliceChart.padL}
                  y1={y}
                  x2={sliceChart.w - sliceChart.padR}
                  y2={y}
                  stroke="#1A2033"
                />
              );
            })}
            {[-60, -30, 0, 30, 60].map((deg) => {
              const x = sliceChart.xOf(deg);
              return (
                <g key={deg}>
                  <line x1={x} y1={sliceChart.padT} x2={x} y2={sliceChart.padT + sliceChart.innerH} stroke="#1A2033" />
                  <text
                    x={x}
                    y={sliceChart.h - 10}
                    fill="#64748B"
                    fontSize="9.5"
                    fontFamily="JetBrains Mono, monospace"
                    textAnchor="middle"
                  >
                    {`${deg > 0 ? "+" : ""}${deg}°`}
                  </text>
                </g>
              );
            })}
            <line
              x1={sliceChart.peakX}
              y1={sliceChart.padT}
              x2={sliceChart.peakX}
              y2={sliceChart.padT + sliceChart.innerH}
              stroke="#F59E0B"
              strokeOpacity="0.45"
              strokeDasharray="3 3"
            />
            <polyline points={sliceChart.diffLine} fill="none" stroke="#22D3EE" strokeWidth="1.8" />
            <polyline points={sliceChart.fresnelLine} fill="none" stroke="#A855F7" strokeWidth="1.6" strokeDasharray="4 2" />
            <polyline points={sliceChart.specLine} fill="none" stroke="#F59E0B" strokeWidth="2.3" />
            <text x={8} y={sliceChart.padT + 10} fill="#94A3B8" fontSize="9" fontFamily="JetBrains Mono, monospace">
              log f_r
            </text>
            <text
              x={sliceChart.w - 6}
              y={sliceChart.padT + 10}
              fill="#A855F7"
              fontSize="9"
              fontFamily="JetBrains Mono, monospace"
              textAnchor="end"
            >
              F(v,h)
            </text>
          </svg>
        </div>

        <div className="mini-kpi-grid">
          <div className="kpi-box">
            <span>{dict.metrics.alpha}</span>
            <strong className="text-gold">{brdf.alpha.toFixed(4)}</strong>
          </div>
          <div className="kpi-box">
            <span>{dict.metrics.peakAngle}</span>
            <strong className="text-cyan">{brdf.specularPeakDeg.toFixed(1)} deg</strong>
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

      {/* RIGHT: Snell's Law & Cauchy Chromatic Dispersion Prism */}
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
                <span>{locale === "vi" ? p.labelVi : p.label}</span>
              </button>
            );
          })}
        </div>

        <div className="inline-controls-grid two-up">
          <label className="slider-row">
            <div className="slider-head">
              <span>{dict.prismApex}</span>
              <span className="mono-val text-cyan">{material.prismApexDeg.toFixed(0)} deg</span>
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
        </div>

        <div className="chart-card">
          <div className="chart-head">
            <span className="chart-title">
              {`n(lambda) = ${dispersion.cauchyA.toFixed(4)} + ${dispersion.cauchyB.toFixed(5)}/lambda^2`}
            </span>
            <span className="mono-tag text-violet">{`Vd = ${dispersion.abbeNumber.toFixed(1)}`}</span>
          </div>
          <svg viewBox="0 0 540 250" className="optics-svg" role="img" aria-label={dict.prismTitle}>
            <rect width="540" height="250" fill="#0B0D14" rx="8" />
            <line
              x1={prismGeometry.normA.x}
              y1={prismGeometry.normA.y}
              x2={prismGeometry.normB.x}
              y2={prismGeometry.normB.y}
              stroke="#475569"
              strokeWidth="1"
              strokeDasharray="3 3"
            />
            <polygon
              points={prismGeometry.polygon}
              fill="rgba(34, 211, 238, 0.08)"
              stroke="#38BDF8"
              strokeWidth="1.8"
            />
            <line
              x1={prismGeometry.srcX}
              y1={prismGeometry.srcY}
              x2={prismGeometry.hitX}
              y2={prismGeometry.hitY}
              stroke="#F8FAFC"
              strokeWidth="2.8"
            />
            {prismGeometry.rays.map((ray) => (
              <g key={ray.wl}>
                <line
                  x1={prismGeometry.hitX}
                  y1={prismGeometry.hitY}
                  x2={ray.exitX}
                  y2={ray.exitY}
                  stroke={ray.hex}
                  strokeWidth="1.6"
                  opacity="0.72"
                />
                <line
                  x1={ray.exitX}
                  y1={ray.exitY}
                  x2={ray.endX}
                  y2={ray.endY}
                  stroke={ray.hex}
                  strokeWidth={ray.tir ? "1.6" : "2.1"}
                  strokeDasharray={ray.tir ? "4 3" : undefined}
                  opacity="0.94"
                />
              </g>
            ))}
            <text x="16" y="24" fill="#94A3B8" fontSize="10" fontFamily="JetBrains Mono, monospace">
              WHITE BEAM (400-700nm)
            </text>
            <text x="524" y="24" fill="#A855F7" fontSize="10" fontFamily="JetBrains Mono, monospace" textAnchor="end">
              {`SPREAD ${dispersion.angularSpreadDeg.toFixed(2)} deg`}
            </text>
          </svg>
        </div>

        <div className="mini-kpi-grid">
          <div className="kpi-box">
            <span>{dict.metrics.abbeNumber}</span>
            <strong className="text-cyan">{dispersion.abbeNumber.toFixed(2)}</strong>
          </div>
          <div className="kpi-box">
            <span>{dict.metrics.angularSpread}</span>
            <strong className="text-violet">{dispersion.angularSpreadDeg.toFixed(3)} deg</strong>
          </div>
          <div className="kpi-box">
            <span>{dict.metrics.brewsterAngle}</span>
            <strong className="text-gold">{dispersion.brewsterAngleDeg.toFixed(2)} deg</strong>
          </div>
          <div className="kpi-box">
            <span>{dict.metrics.criticalAngle}</span>
            <strong>{dispersion.criticalAngleDeg.toFixed(2)} deg</strong>
          </div>
        </div>

        <div className="table-scroll">
          <table className="data-table">
            <thead>
              <tr>
                <th>{dict.tableHeaders.wavelength}</th>
                <th>{dict.tableHeaders.ior}</th>
                <th>{dict.tableHeaders.refract}</th>
                <th>{dict.tableHeaders.deviation}</th>
                <th>{dict.tableHeaders.fresnelR}</th>
                <th>{dict.tableHeaders.status}</th>
              </tr>
            </thead>
            <tbody>
              {catalogRows.map((row) => (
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
