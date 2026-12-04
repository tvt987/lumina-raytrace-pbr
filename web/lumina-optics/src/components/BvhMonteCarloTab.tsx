import React, { useMemo } from "react";
import type {
  BvhBenchmarkInput,
  BvhBenchmarkResult,
  MonteCarloInput,
  MonteCarloResult,
} from "../engine/opticsTwin";
import type { Dictionary } from "../i18n/translations";

interface BvhMonteCarloTabProps {
  bvhInput: BvhBenchmarkInput;
  onChangeBvh: (patch: Partial<BvhBenchmarkInput>) => void;
  bvh: BvhBenchmarkResult;
  mcInput: MonteCarloInput;
  onChangeMc: (patch: Partial<MonteCarloInput>) => void;
  mc: MonteCarloResult;
  dict: Dictionary["bvh"];
}

function formatTriCount(n: number): string {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(n % 1_000_000 === 0 ? 0 : 2)}M`;
  return `${Math.round(n / 1000)}K`;
}

export const BvhMonteCarloTab: React.FC<BvhMonteCarloTabProps> = ({
  bvhInput,
  onChangeBvh,
  bvh,
  mcInput,
  onChangeMc,
  mc,
  dict,
}) => {
  // Log slider mapping 10K (4) -> 10M (7)
  const triExponent = Math.log10(bvhInput.triangleCount);

  // SVG Log-Log Traversal Cost Chart (10K -> 10M)
  const bvhChart = useMemo(() => {
    const w = 520;
    const h = 235;
    const padL = 56;
    const padR = 24;
    const padT = 20;
    const padB = 34;
    const innerW = w - padL - padR;
    const innerH = h - padT - padB;

    const minLogX = 4; // 10K
    const maxLogX = 7; // 10M
    const minLogY = 1; // 10 cost units
    const maxLogY = 8; // 10^8 cost units

    const xOf = (n: number) => padL + ((Math.log10(n) - minLogX) / (maxLogX - minLogX)) * innerW;
    const yOf = (cost: number) => {
      const ly = Math.max(minLogY, Math.min(maxLogY, Math.log10(Math.max(cost, 10))));
      return padT + innerH - ((ly - minLogY) / (maxLogY - minLogY)) * innerH;
    };

    const bfLine = bvh.scalingCurve
      .map((p) => `${xOf(p.triangleCount).toFixed(1)},${yOf(p.bruteForceCost).toFixed(1)}`)
      .join(" ");
    const medLine = bvh.scalingCurve
      .map((p) => `${xOf(p.triangleCount).toFixed(1)},${yOf(p.medianSplitCost).toFixed(1)}`)
      .join(" ");
    const sahLine = bvh.scalingCurve
      .map((p) => `${xOf(p.triangleCount).toFixed(1)},${yOf(p.sahBvhCost).toFixed(1)}`)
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
      xOf,
      yOf,
      bfLine,
      medLine,
      sahLine,
      activeX: xOf(bvhInput.triangleCount),
    };
  }, [bvh.scalingCurve, bvhInput.triangleCount]);

  // SVG Log-Log Monte Carlo RMSE Convergence Chart (1 -> 4096 SPP)
  const mcChart = useMemo(() => {
    const w = 520;
    const h = 235;
    const padL = 56;
    const padR = 24;
    const padT = 20;
    const padB = 34;
    const innerW = w - padL - padR;
    const innerH = h - padT - padB;

    const minLogX = 0; // 1 SPP
    const maxLogX = Math.log10(4096); // ~3.612
    const allRmse = mc.points.flatMap((p) => [p.rmseUniform, p.rmseCosine, p.rmseMis]);
    const minLogY = Math.floor(Math.log10(Math.max(0.0005, Math.min(...allRmse))));
    const maxLogY = Math.ceil(Math.log10(Math.max(1.0, ...allRmse)));

    const xOf = (spp: number) =>
      padL + ((Math.log10(Math.max(1, spp)) - minLogX) / (maxLogX - minLogX)) * innerW;
    const yOf = (rmse: number) => {
      const ly = Math.max(minLogY, Math.min(maxLogY, Math.log10(Math.max(rmse, 1e-4))));
      return padT + innerH - ((ly - minLogY) / Math.max(1, maxLogY - minLogY)) * innerH;
    };

    const uniLine = mc.points.map((p) => `${xOf(p.spp).toFixed(1)},${yOf(p.rmseUniform).toFixed(1)}`).join(" ");
    const cosLine = mc.points.map((p) => `${xOf(p.spp).toFixed(1)},${yOf(p.rmseCosine).toFixed(1)}`).join(" ");
    const misLine = mc.points.map((p) => `${xOf(p.spp).toFixed(1)},${yOf(p.rmseMis).toFixed(1)}`).join(" ");

    const yTicks: number[] = [];
    for (let e = minLogY; e <= maxLogY; e++) yTicks.push(e);

    return {
      w,
      h,
      padL,
      padR,
      padT,
      padB,
      innerW,
      innerH,
      xOf,
      yOf,
      uniLine,
      cosLine,
      misLine,
      yTicks,
      targetY: yOf(mcInput.targetRmse ?? 0.01),
    };
  }, [mc.points, mcInput.targetRmse]);

  return (
    <div className="two-col-grid">
      {/* LEFT: SAH-BVH 10K -> 10M Traversal Bench */}
      <section className="panel">
        <div className="panel-header">
          <div>
            <h2 className="panel-title">{dict.benchTitle}</h2>
            <p className="panel-subtitle">{dict.benchSubtitle}</p>
          </div>
          <span className="status-pill status-pill-ok">
            {`SAH ${bvh.sahVsMedianSpeedup.toFixed(2)}x vs MEDIAN`}
          </span>
        </div>

        <div className="inline-controls-grid">
          <label className="slider-row">
            <div className="slider-head">
              <span>{dict.triangleBudget}</span>
              <span className="mono-val text-gold">{formatTriCount(bvhInput.triangleCount)} tris</span>
            </div>
            <input
              type="range"
              min={4}
              max={7}
              step={0.05}
              value={triExponent}
              onChange={(e) =>
                onChangeBvh({ triangleCount: Math.round(Math.pow(10, parseFloat(e.target.value))) })
              }
            />
          </label>

          <label className="slider-row">
            <div className="slider-head">
              <span>{dict.sceneSkew}</span>
              <span className="mono-val text-cyan">{bvhInput.sceneSkew.toFixed(2)}</span>
            </div>
            <input
              type="range"
              min={0.0}
              max={1.0}
              step={0.02}
              value={bvhInput.sceneSkew}
              onChange={(e) => onChangeBvh({ sceneSkew: parseFloat(e.target.value) })}
            />
          </label>

          <label className="slider-row">
            <div className="slider-head">
              <span>{dict.maxLeafTris}</span>
              <span className="mono-val text-violet">{bvhInput.maxLeafTris}</span>
            </div>
            <input
              type="range"
              min={1}
              max={16}
              step={1}
              value={bvhInput.maxLeafTris}
              onChange={(e) => onChangeBvh({ maxLeafTris: parseInt(e.target.value, 10) })}
            />
          </label>

          <label className="slider-row">
            <div className="slider-head">
              <span>{dict.rayCoherence}</span>
              <span className="mono-val">{(bvhInput.rayCoherence * 100).toFixed(0)}%</span>
            </div>
            <input
              type="range"
              min={0.2}
              max={1.0}
              step={0.05}
              value={bvhInput.rayCoherence}
              onChange={(e) => onChangeBvh({ rayCoherence: parseFloat(e.target.value) })}
            />
          </label>

          <label className="slider-row">
            <div className="slider-head">
              <span>{dict.cTrav}</span>
              <span className="mono-val">{bvhInput.cTrav.toFixed(1)}</span>
            </div>
            <input
              type="range"
              min={0.4}
              max={3.0}
              step={0.1}
              value={bvhInput.cTrav}
              onChange={(e) => onChangeBvh({ cTrav: parseFloat(e.target.value) })}
            />
          </label>

          <label className="slider-row">
            <div className="slider-head">
              <span>{dict.cIsect}</span>
              <span className="mono-val">{bvhInput.cIsect.toFixed(1)}</span>
            </div>
            <input
              type="range"
              min={0.5}
              max={5.0}
              step={0.1}
              value={bvhInput.cIsect}
              onChange={(e) => onChangeBvh({ cIsect: parseFloat(e.target.value) })}
            />
          </label>
        </div>

        <div className="chart-card">
          <div className="chart-head">
            <span className="chart-title">{dict.scalingChartTitle}</span>
            <div className="legend-row">
              <span className="legend-item"><i className="swatch-line bg-gold" />{dict.strategies.brute_force}</span>
              <span className="legend-item"><i className="swatch-line bg-violet" />{dict.strategies.median_split}</span>
              <span className="legend-item"><i className="swatch-line bg-cyan" />{dict.strategies.sah_bvh}</span>
            </div>
          </div>
          <svg
            viewBox={`0 0 ${bvhChart.w} ${bvhChart.h}`}
            className="optics-svg"
            role="img"
            aria-label={dict.scalingChartTitle}
          >
            <rect width={bvhChart.w} height={bvhChart.h} fill="#0B0D14" rx="8" />
            {[1, 2, 3, 4, 5, 6, 7, 8].map((exp) => {
              const y = bvhChart.yOf(Math.pow(10, exp));
              return (
                <g key={exp}>
                  <line x1={bvhChart.padL} y1={y} x2={bvhChart.w - bvhChart.padR} y2={y} stroke="#191E30" />
                  <text
                    x={bvhChart.padL - 8}
                    y={y + 3}
                    fill="#64748B"
                    fontSize="9"
                    fontFamily="JetBrains Mono, monospace"
                    textAnchor="end"
                  >
                    {`1e${exp}`}
                  </text>
                </g>
              );
            })}
            {[10_000, 100_000, 1_000_000, 10_000_000].map((n) => {
              const x = bvhChart.xOf(n);
              return (
                <g key={n}>
                  <line x1={x} y1={bvhChart.padT} x2={x} y2={bvhChart.padT + bvhChart.innerH} stroke="#191E30" />
                  <text
                    x={x}
                    y={bvhChart.h - 10}
                    fill="#64748B"
                    fontSize="9.5"
                    fontFamily="JetBrains Mono, monospace"
                    textAnchor="middle"
                  >
                    {formatTriCount(n)}
                  </text>
                </g>
              );
            })}

            <line
              x1={bvhChart.activeX}
              y1={bvhChart.padT}
              x2={bvhChart.activeX}
              y2={bvhChart.padT + bvhChart.innerH}
              stroke="#F59E0B"
              strokeOpacity="0.45"
              strokeDasharray="4 3"
            />
            <polyline points={bvhChart.bfLine} fill="none" stroke="#F59E0B" strokeWidth="2.1" />
            <polyline points={bvhChart.medLine} fill="none" stroke="#A855F7" strokeWidth="2.1" />
            <polyline points={bvhChart.sahLine} fill="none" stroke="#22D3EE" strokeWidth="2.6" />

            {bvh.scalingCurve.map((p) => (
              <g key={p.triangleCount}>
                <circle cx={bvhChart.xOf(p.triangleCount)} cy={bvhChart.yOf(p.sahBvhCost)} r="3.2" fill="#22D3EE" />
                <circle cx={bvhChart.xOf(p.triangleCount)} cy={bvhChart.yOf(p.medianSplitCost)} r="2.6" fill="#A855F7" />
              </g>
            ))}
          </svg>
        </div>

        <div className="table-scroll">
          <table className="data-table">
            <thead>
              <tr>
                <th>{dict.colStrategy}</th>
                <th>{dict.colRayBox}</th>
                <th>{dict.colRayTri}</th>
                <th>{dict.colCost}</th>
                <th>{dict.colMrays}</th>
                <th>{dict.colSpeedup}</th>
                <th>{dict.colMemory}</th>
              </tr>
            </thead>
            <tbody>
              {bvh.strategies.map((row) => (
                <tr key={row.strategy} className={row.strategy === "sah_bvh" ? "row-highlight" : ""}>
                  <td className="font-semibold">
                    {dict.strategies[row.strategy]}
                  </td>
                  <td className="mono-cell">{row.rayBoxTests.toFixed(1)}</td>
                  <td className="mono-cell">
                    {row.rayTriTests >= 1000 ? formatTriCount(row.rayTriTests) : row.rayTriTests.toFixed(1)}
                  </td>
                  <td className="mono-cell">
                    {row.totalCostUnits >= 10_000
                      ? row.totalCostUnits.toExponential(2)
                      : row.totalCostUnits.toFixed(1)}
                  </td>
                  <td className="mono-cell text-cyan">
                    {row.mraysPerSec < 0.01 ? row.mraysPerSec.toExponential(1) : row.mraysPerSec.toFixed(1)}
                  </td>
                  <td className="mono-cell text-gold">
                    {row.speedupVsBruteforce >= 1000
                      ? `${(row.speedupVsBruteforce / 1000).toFixed(1)}Kx`
                      : `${row.speedupVsBruteforce.toFixed(1)}x`}
                  </td>
                  <td className="mono-cell">{row.memoryMb.toFixed(1)} MB</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* RIGHT: Monte Carlo Variance / RMSE Convergence (1 -> 4096 SPP) */}
      <section className="panel">
        <div className="panel-header">
          <div>
            <h2 className="panel-title">{dict.mcTitle}</h2>
            <p className="panel-subtitle">{dict.mcSubtitle}</p>
          </div>
          <span className="mono-tag text-cyan">{`VRF ${mc.varianceReductionFactor.toFixed(1)}x`}</span>
        </div>

        <div className="inline-controls-grid">
          <label className="slider-row">
            <div className="slider-head">
              <span>Roughness</span>
              <span className="mono-val text-gold">{mcInput.roughness.toFixed(2)}</span>
            </div>
            <input
              type="range"
              min={0.05}
              max={0.95}
              step={0.01}
              value={mcInput.roughness}
              onChange={(e) => onChangeMc({ roughness: parseFloat(e.target.value) })}
            />
          </label>

          <label className="slider-row">
            <div className="slider-head">
              <span>{dict.lightSolidAngle}</span>
              <span className="mono-val text-cyan">{mcInput.lightSolidAngleSr.toFixed(2)} sr</span>
            </div>
            <input
              type="range"
              min={0.02}
              max={1.2}
              step={0.02}
              value={mcInput.lightSolidAngleSr}
              onChange={(e) => onChangeMc({ lightSolidAngleSr: parseFloat(e.target.value) })}
            />
          </label>

          <label className="slider-row">
            <div className="slider-head">
              <span>{dict.powerBeta}</span>
              <span className="mono-val text-violet">{(mcInput.powerBeta ?? 2.0).toFixed(1)}</span>
            </div>
            <input
              type="range"
              min={1.0}
              max={2.0}
              step={0.1}
              value={mcInput.powerBeta ?? 2.0}
              onChange={(e) => onChangeMc({ powerBeta: parseFloat(e.target.value) })}
            />
          </label>
        </div>

        <div className="chart-card">
          <div className="chart-head">
            <span className="chart-title">Log-Log RMSE vs Samples Per Pixel (1 .. 4096 SPP)</span>
            <div className="legend-row">
              <span className="legend-item"><i className="swatch-line bg-gold" />{dict.mcUniform}</span>
              <span className="legend-item"><i className="swatch-line bg-violet" />{dict.mcCosine}</span>
              <span className="legend-item"><i className="swatch-line bg-cyan" />{dict.mcMis}</span>
            </div>
          </div>
          <svg
            viewBox={`0 0 ${mcChart.w} ${mcChart.h}`}
            className="optics-svg"
            role="img"
            aria-label={dict.mcTitle}
          >
            <rect width={mcChart.w} height={mcChart.h} fill="#0B0D14" rx="8" />
            {mcChart.yTicks.map((exp) => {
              const y = mcChart.yOf(Math.pow(10, exp));
              return (
                <g key={exp}>
                  <line x1={mcChart.padL} y1={y} x2={mcChart.w - mcChart.padR} y2={y} stroke="#191E30" />
                  <text
                    x={mcChart.padL - 8}
                    y={y + 3}
                    fill="#64748B"
                    fontSize="9"
                    fontFamily="JetBrains Mono, monospace"
                    textAnchor="end"
                  >
                    {`1e${exp}`}
                  </text>
                </g>
              );
            })}
            {[1, 4, 16, 64, 256, 1024, 4096].map((spp) => {
              const x = mcChart.xOf(spp);
              return (
                <g key={spp}>
                  <line x1={x} y1={mcChart.padT} x2={x} y2={mcChart.padT + mcChart.innerH} stroke="#191E30" />
                  <text
                    x={x}
                    y={mcChart.h - 10}
                    fill="#64748B"
                    fontSize="9"
                    fontFamily="JetBrains Mono, monospace"
                    textAnchor="middle"
                  >
                    {spp}
                  </text>
                </g>
              );
            })}

            {/* Target RMSE threshold line */}
            <line
              x1={mcChart.padL}
              y1={mcChart.targetY}
              x2={mcChart.w - mcChart.padR}
              y2={mcChart.targetY}
              stroke="#10B981"
              strokeWidth="1.2"
              strokeDasharray="5 4"
            />
            <text
              x={mcChart.w - mcChart.padR - 4}
              y={mcChart.targetY - 5}
              fill="#10B981"
              fontSize="9"
              fontFamily="JetBrains Mono, monospace"
              textAnchor="end"
            >
              {`TARGET RMSE ${(mcInput.targetRmse ?? 0.01).toFixed(3)} (40 dB)`}
            </text>

            <polyline points={mcChart.uniLine} fill="none" stroke="#F59E0B" strokeWidth="1.8" strokeDasharray="4 3" />
            <polyline points={mcChart.cosLine} fill="none" stroke="#A855F7" strokeWidth="2.1" />
            <polyline points={mcChart.misLine} fill="none" stroke="#22D3EE" strokeWidth="2.6" />

            {mc.points
              .filter((_, idx) => idx % 2 === 0)
              .map((p) => (
                <circle
                  key={p.spp}
                  cx={mcChart.xOf(p.spp)}
                  cy={mcChart.yOf(p.rmseMis)}
                  r="3"
                  fill="#22D3EE"
                />
              ))}
          </svg>
        </div>

        <div className="mini-kpi-grid">
          <div className="kpi-box">
            <span>{dict.mcVrf}</span>
            <strong className="text-cyan">{mc.varianceReductionFactor.toFixed(2)}x</strong>
          </div>
          <div className="kpi-box">
            <span>{dict.mcSlope}</span>
            <strong className="text-gold">{mc.empiricalSlopeMis.toFixed(3)}</strong>
          </div>
          <div className="kpi-box">
            <span>{dict.mcSppCosine}</span>
            <strong className="text-violet">{mc.sppForTargetCosine.toLocaleString()} SPP</strong>
          </div>
          <div className="kpi-box">
            <span>{dict.mcSppMis}</span>
            <strong className="text-emerald">{mc.sppForTargetMis.toLocaleString()} SPP</strong>
          </div>
        </div>

        <div className="table-scroll">
          <table className="data-table">
            <thead>
              <tr>
                <th>SPP</th>
                <th>RMSE Uniform</th>
                <th>RMSE Cosine</th>
                <th>RMSE MIS</th>
                <th>PSNR Cosine</th>
                <th>PSNR MIS</th>
              </tr>
            </thead>
            <tbody>
              {mc.points
                .filter((p) => [1, 16, 64, 256, 1024, 4096].includes(p.spp))
                .map((row) => (
                  <tr key={row.spp} className={row.spp === 4096 ? "row-highlight" : ""}>
                    <td className="mono-cell">{row.spp}</td>
                    <td className="mono-cell">{row.rmseUniform.toFixed(4)}</td>
                    <td className="mono-cell text-violet">{row.rmseCosine.toFixed(4)}</td>
                    <td className="mono-cell text-cyan">{row.rmseMis.toFixed(4)}</td>
                    <td className="mono-cell">{row.psnrCosineDb.toFixed(1)} dB</td>
                    <td className="mono-cell text-emerald">{row.psnrMisDb.toFixed(1)} dB</td>
                  </tr>
                ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
};

export default BvhMonteCarloTab;
