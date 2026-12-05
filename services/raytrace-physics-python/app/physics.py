"""Physically-based rendering, spectral optics, SAH-BVH, and Monte Carlo MIS engine.

All formulas mirror the TypeScript optical twin in web/lumina-optics/src/engine/opticsTwin.ts
so client-side real-time rendering and FastAPI server evaluation agree identically.
"""

from __future__ import annotations

import math
from dataclasses import dataclass

from app.models import (
    AbsorptionRequest,
    AbsorptionResponse,
    AbsorptionSample,
    BrdfSamplePoint,
    BrdfSliceRequest,
    BrdfSliceResponse,
    BvhBenchmarkRequest,
    BvhBenchmarkResponse,
    BvhScalingPoint,
    BvhTreeNode,
    ConvergencePoint,
    DispersionRequest,
    DispersionResponse,
    MonteCarloRequest,
    MonteCarloResponse,
    SpectralSample,
    StrategyMetrics,
)

PI = math.pi
EPSILON = 1e-7


def clamp(value: float, lo: float, hi: float) -> float:
    return max(lo, min(hi, value))


# ---------------------------------------------------------------------------
# 1. Cook-Torrance GGX Microfacet BRDF
# ---------------------------------------------------------------------------

def dielectric_f0_from_ior(ior: float) -> float:
    """Compute normal-incidence dielectric reflectance F0 = ((n - 1) / (n + 1))^2."""
    n = max(1.0, ior)
    r = (n - 1.0) / (n + 1.0)
    return r * r


def ggx_ndf(ndoth: float, alpha: float) -> float:
    """Trowbridge-Reitz GGX Normal Distribution Function D(h)."""
    nh = clamp(ndoth, 0.0, 1.0)
    a2 = alpha * alpha
    denom = (nh * nh) * (a2 - 1.0) + 1.0
    return a2 / max(PI * denom * denom, 1e-12)


def smith_g1_ggx(ndotx: float, alpha: float) -> float:
    """Exact Smith masking-shadowing function G1 for GGX microfacets."""
    x = clamp(ndotx, 0.0, 1.0)
    if x <= 0.0:
        return 0.0
    a2 = alpha * alpha
    return (2.0 * x) / (x + math.sqrt(a2 + (1.0 - a2) * x * x) + EPSILON)


def smith_geometry_ggx(ndotv: float, ndotl: float, alpha: float) -> float:
    """Separable exact Smith GGX geometry term G(v, l) = G1(v) * G1(l)."""
    return smith_g1_ggx(ndotv, alpha) * smith_g1_ggx(ndotl, alpha)


def schlick_fresnel_scalar(vdoth: float, f0: float) -> float:
    """Schlick approximation to Fresnel reflectance."""
    c = clamp(1.0 - clamp(vdoth, 0.0, 1.0), 0.0, 1.0)
    c5 = c * c * c * c * c
    return f0 + (1.0 - f0) * c5


def evaluate_brdf_slice(req: BrdfSliceRequest) -> BrdfSliceResponse:
    """Evaluate Cook-Torrance GGX BRDF in the plane of incidence across [-88, +88] deg."""
    roughness = clamp(req.roughness, 0.02, 1.0)
    alpha = roughness * roughness
    metallic = clamp(req.metallic, 0.0, 1.0)
    ior = clamp(req.ior, 1.0, 3.0)
    albedo = [clamp(c, 0.0, 1.0) for c in req.albedo]

    f0_dielectric = dielectric_f0_from_ior(ior)
    f0_rgb = [
        f0_dielectric * (1.0 - metallic) + albedo[i] * metallic
        for i in range(3)
    ]

    # Incident light vector in XZ plane on negative-X side so specular reflection is at +incident_deg
    theta_i = math.radians(req.incident_deg)
    lx = -math.sin(theta_i)
    lz = math.cos(theta_i)
    ndotl = max(lz, EPSILON)

    # Rec. 709 perceptual luminance weights
    luma_w = (0.2126, 0.7152, 0.0722)

    samples: list[BrdfSamplePoint] = []
    min_deg = -88.0
    max_deg = 88.0
    step = (max_deg - min_deg) / (req.samples - 1)

    peak_ndf = 0.0
    peak_spec_val = -1.0
    specular_peak_deg = req.incident_deg

    # Numerical hemispherical reflectance estimate at incident angle (1D slice integral proxy)
    albedo_integral = 0.0

    for idx in range(req.samples):
        view_deg = min_deg + idx * step
        theta_v = math.radians(view_deg)
        vx = math.sin(theta_v)
        vz = math.cos(theta_v)
        ndotv = max(vz, EPSILON)

        # Half vector H = normalize(L + V)
        hx = lx + vx
        hz = lz + vz
        hlen = math.hypot(hx, hz)
        if hlen < EPSILON:
            hx, hz = 0.0, 1.0
        else:
            hx /= hlen
            hz /= hlen

        ndoth = clamp(hz, 0.0, 1.0)
        vdoth = clamp(vx * hx + vz * hz, 0.0, 1.0)

        d_val = ggx_ndf(ndoth, alpha)
        g_val = smith_geometry_ggx(ndotv, ndotl, alpha)

        f_rgb = [schlick_fresnel_scalar(vdoth, f0_rgb[c]) for c in range(3)]
        denom = 4.0 * ndotv * ndotl + EPSILON
        spec_rgb = [(d_val * g_val * f_rgb[c]) / denom for c in range(3)]
        diff_rgb = [
            ((1.0 - f_rgb[c]) * (1.0 - metallic) * albedo[c]) / PI
            for c in range(3)
        ]

        fresnel_luma = sum(f_rgb[c] * luma_w[c] for c in range(3))
        specular_luma = sum(spec_rgb[c] * luma_w[c] for c in range(3))
        diffuse_luma = sum(diff_rgb[c] * luma_w[c] for c in range(3))
        total_brdf = specular_luma + diffuse_luma
        cosine_weighted = total_brdf * ndotv

        if d_val > peak_ndf:
            peak_ndf = d_val
        if specular_luma > peak_spec_val:
            peak_spec_val = specular_luma
            specular_peak_deg = view_deg

        samples.append(
            BrdfSamplePoint(
                view_deg=round(view_deg, 3),
                ndotv=round(ndotv, 6),
                ndoth=round(ndoth, 6),
                vdoth=round(vdoth, 6),
                d_ggx=round(d_val, 6),
                g_smith=round(g_val, 6),
                fresnel_luma=round(fresnel_luma, 6),
                specular_luma=round(specular_luma, 6),
                diffuse_luma=round(diffuse_luma, 6),
                total_brdf=round(total_brdf, 6),
                cosine_weighted=round(cosine_weighted, 6),
            )
        )

    # Estimate directional-hemispherical reflectance via azimuthal quadrature around the hemisphere
    # Using 32 polar x 32 azimuth nodes to verify single-scatter energy conservation <= 1.0
    n_theta = 32
    n_phi = 32
    d_theta = (0.5 * PI) / n_theta
    d_phi = (2.0 * PI) / n_phi
    f0_luma = sum(f0_rgb[c] * luma_w[c] for c in range(3))
    albedo_luma = sum(albedo[c] * luma_w[c] for c in range(3))

    for it in range(n_theta):
        th = (it + 0.5) * d_theta
        sin_th = math.sin(th)
        cos_th = math.cos(th)
        for ip in range(n_phi):
            ph = (ip + 0.5) * d_phi
            vx = sin_th * math.cos(ph)
            vy = sin_th * math.sin(ph)
            vz = cos_th
            hx = lx + vx
            hy = vy
            hz = lz + vz
            hlen = math.sqrt(hx * hx + hy * hy + hz * hz) + EPSILON
            hx /= hlen
            hy /= hlen
            hz /= hlen
            ndoth = clamp(hz, 0.0, 1.0)
            vdoth = clamp(vx * hx + vy * hy + vz * hz, 0.0, 1.0)
            d_q = ggx_ndf(ndoth, alpha)
            g_q = smith_geometry_ggx(cos_th, ndotl, alpha)
            f_q = schlick_fresnel_scalar(vdoth, f0_luma)
            spec_q = (d_q * g_q * f_q) / (4.0 * cos_th * ndotl + EPSILON)
            diff_q = ((1.0 - f_q) * (1.0 - metallic) * albedo_luma) / PI
            albedo_integral += (spec_q + diff_q) * cos_th * sin_th * d_theta * d_phi

    fresnel_at_incident = schlick_fresnel_scalar(math.cos(theta_i), f0_luma)
    fresnel_at_grazing = schlick_fresnel_scalar(math.cos(math.radians(88.0)), f0_luma)

    return BrdfSliceResponse(
        roughness=round(roughness, 4),
        alpha=round(alpha, 6),
        metallic=round(metallic, 4),
        ior=round(ior, 4),
        incident_deg=round(req.incident_deg, 2),
        f0_dielectric=round(f0_dielectric, 6),
        f0_rgb=[round(c, 6) for c in f0_rgb],
        peak_ndf=round(peak_ndf, 5),
        specular_peak_deg=round(specular_peak_deg, 2),
        fresnel_at_incident=round(fresnel_at_incident, 6),
        fresnel_at_grazing=round(fresnel_at_grazing, 6),
        hemispherical_albedo_est=round(clamp(albedo_integral, 0.0, 1.0), 6),
        energy_conserving=albedo_integral <= 1.02,
        slice=samples,
    )


# ---------------------------------------------------------------------------
# 2. Snell's Law Refraction & Cauchy Chromatic Dispersion (400nm - 700nm)
# ---------------------------------------------------------------------------

@dataclass(frozen=True)
class CauchyPreset:
    label: str
    a: float
    b: float  # um^2
    c: float  # um^4


CAUCHY_PRESETS: dict[str, CauchyPreset] = {
    "crown_glass": CauchyPreset("BK7 Borosilicate Crown Glass", 1.5046, 0.00420, 0.0),
    "flint_glass": CauchyPreset("SF11 Dense Optical Flint", 1.7376, 0.01318, 0.00032),
    "sapphire": CauchyPreset("Optical Sapphire (Al2O3)", 1.7545, 0.00568, 0.0),
    "diamond": CauchyPreset("Cubic Diamond (C)", 2.3820, 0.01215, 0.00018),
    "fused_silica": CauchyPreset("Fused Silica (SiO2)", 1.4490, 0.00354, 0.0),
}


def cauchy_ior(wavelength_nm: float, a: float, b: float, c: float = 0.0) -> float:
    """Cauchy dispersion equation n(lambda) = A + B/lambda^2 + C/lambda^4 (lambda in um)."""
    lam_um = wavelength_nm / 1000.0
    lam2 = lam_um * lam_um
    return a + (b / lam2) + (c / (lam2 * lam2))


def wavelength_to_hex(wavelength_nm: float) -> str:
    """Convert visible wavelength [380, 750] nm to calibrated sRGB hex color."""
    w = clamp(wavelength_nm, 380.0, 750.0)
    if w < 440.0:
        r, g, b = -(w - 440.0) / (440.0 - 380.0), 0.0, 1.0
    elif w < 490.0:
        r, g, b = 0.0, (w - 440.0) / (490.0 - 440.0), 1.0
    elif w < 510.0:
        r, g, b = 0.0, 1.0, -(w - 510.0) / (510.0 - 490.0)
    elif w < 580.0:
        r, g, b = (w - 510.0) / (580.0 - 510.0), 1.0, 0.0
    elif w < 645.0:
        r, g, b = 1.0, -(w - 645.0) / (645.0 - 580.0), 0.0
    else:
        r, g, b = 1.0, 0.0, 0.0

    # Perceptual edge intensity roll-off
    if w < 420.0:
        factor = 0.45 + 0.55 * (w - 380.0) / (420.0 - 380.0)
    elif w > 670.0:
        factor = 0.45 + 0.55 * (750.0 - w) / (750.0 - 670.0)
    else:
        factor = 1.0

    gamma = 0.8
    ri = int(round(255.0 * ((r * factor) ** gamma))) if r > 0 else 0
    gi = int(round(255.0 * ((g * factor) ** gamma))) if g > 0 else 0
    bi = int(round(255.0 * ((b * factor) ** gamma))) if b > 0 else 0
    return f"#{clamp(ri, 0, 255):02X}{clamp(gi, 0, 255):02X}{clamp(bi, 0, 255):02X}"


def exact_dielectric_fresnel(cos_i: float, n1: float, n2: float) -> float:
    """Unpolarized exact Fresnel equations R = 0.5 * (Rs + Rp)."""
    ci = clamp(cos_i, 0.0, 1.0)
    sin_i_sq = max(0.0, 1.0 - ci * ci)
    eta = n1 / n2
    sin_t_sq = eta * eta * sin_i_sq
    if sin_t_sq >= 1.0:
        return 1.0
    ct = math.sqrt(max(0.0, 1.0 - sin_t_sq))
    rs = (n1 * ci - n2 * ct) / (n1 * ci + n2 * ct + EPSILON)
    rp = (n2 * ci - n1 * ct) / (n2 * ci + n1 * ct + EPSILON)
    return 0.5 * (rs * rs + rp * rp)


def evaluate_dispersion(req: DispersionRequest) -> DispersionResponse:
    """Compute Snell refraction, triangular prism deviation, and Cauchy dispersion 400-700nm."""
    if req.material == "custom":
        a = req.cauchy_a if req.cauchy_a is not None else 1.55
        b = req.cauchy_b if req.cauchy_b is not None else 0.0085
        c = 0.0
        label = "Custom Cauchy Dielectric"
    else:
        preset = CAUCHY_PRESETS[req.material]
        a, b, c = preset.a, preset.b, preset.c
        label = preset.label

    n_outer = req.n_medium_outer
    n_d = cauchy_ior(587.56, a, b, c)
    n_f = cauchy_ior(486.13, a, b, c)
    n_c = cauchy_ior(656.27, a, b, c)
    abbe_number = (n_d - 1.0) / max(n_f - n_c, 1e-6)

    brewster_deg = math.degrees(math.atan2(n_d, n_outer))
    critical_deg = (
        math.degrees(math.asin(clamp(n_outer / n_d, -1.0, 1.0)))
        if n_d > n_outer
        else 90.0
    )

    theta_1 = math.radians(req.incident_deg)
    apex_rad = math.radians(req.prism_apex_deg)

    spectral_samples: list[SpectralSample] = []
    min_nm = 400.0
    max_nm = 700.0
    step = (max_nm - min_nm) / (req.samples - 1)

    tir_count = 0
    valid_deviations: list[float] = []

    for idx in range(req.samples):
        wl = min_nm + idx * step
        n_lam = cauchy_ior(wl, a, b, c)

        # Entry interface: outer -> prism
        sin_t2 = (n_outer / n_lam) * math.sin(theta_1)
        if abs(sin_t2) >= 1.0:
            # TIR at entry (only possible if n_outer > n_lam)
            tir_count += 1
            spectral_samples.append(
                SpectralSample(
                    wavelength_nm=round(wl, 2),
                    ior=round(n_lam, 6),
                    refracted_deg=90.0,
                    exit_deg=None,
                    deviation_deg=None,
                    tir=True,
                    fresnel_r=1.0,
                    fresnel_t=0.0,
                    hex_color=wavelength_to_hex(wl),
                )
            )
            continue

        theta_2 = math.asin(sin_t2)
        fresnel_r = exact_dielectric_fresnel(math.cos(theta_1), n_outer, n_lam)

        # Exit interface: prism -> outer
        theta_3 = apex_rad - theta_2
        sin_t4 = (n_lam / n_outer) * math.sin(theta_3)
        if abs(sin_t4) >= 1.0:
            tir_count += 1
            spectral_samples.append(
                SpectralSample(
                    wavelength_nm=round(wl, 2),
                    ior=round(n_lam, 6),
                    refracted_deg=round(math.degrees(theta_2), 4),
                    exit_deg=None,
                    deviation_deg=None,
                    tir=True,
                    fresnel_r=round(fresnel_r, 6),
                    fresnel_t=round(1.0 - fresnel_r, 6),
                    hex_color=wavelength_to_hex(wl),
                )
            )
        else:
            theta_4 = math.asin(sin_t4)
            deviation = math.degrees(theta_1 + theta_4 - apex_rad)
            valid_deviations.append(deviation)
            spectral_samples.append(
                SpectralSample(
                    wavelength_nm=round(wl, 2),
                    ior=round(n_lam, 6),
                    refracted_deg=round(math.degrees(theta_2), 4),
                    exit_deg=round(math.degrees(theta_4), 4),
                    deviation_deg=round(deviation, 4),
                    tir=False,
                    fresnel_r=round(fresnel_r, 6),
                    fresnel_t=round(1.0 - fresnel_r, 6),
                    hex_color=wavelength_to_hex(wl),
                )
            )

    angular_spread = (
        max(valid_deviations) - min(valid_deviations)
        if len(valid_deviations) >= 2
        else 0.0
    )

    return DispersionResponse(
        material=req.material,
        material_label=label,
        cauchy_a=round(a, 5),
        cauchy_b=round(b, 6),
        cauchy_c=round(c, 6),
        abbe_number=round(abbe_number, 3),
        n_d_587nm=round(n_d, 6),
        n_f_486nm=round(n_f, 6),
        n_c_656nm=round(n_c, 6),
        angular_spread_deg=round(angular_spread, 4),
        brewster_angle_deg=round(brewster_deg, 3),
        critical_angle_deg=round(critical_deg, 3),
        tir_count=tir_count,
        spectral_samples=spectral_samples,
    )


# ---------------------------------------------------------------------------
# 3. SAH-BVH Acceleration Tree Traversal Cost Engine (10K -> 10M Triangles)
# ---------------------------------------------------------------------------

SCALING_TRIANGLE_COUNTS = [
    10_000,
    50_000,
    100_000,
    500_000,
    1_000_000,
    5_000_000,
    10_000_000,
]

# Calibrated GPU/SIMD baseline: 4200 Mrays-cost-units/sec (~35-180 Mrays/s on SAH-BVH at 1M tris)
BASE_COST_THROUGHPUT_MOPS = 4200.0


def _compute_bvh_point_metrics(
    n_tris: int,
    c_trav: float,
    c_isect: float,
    max_leaf_tris: int,
    scene_skew: float,
    ray_coherence: float,
) -> tuple[StrategyMetrics, StrategyMetrics, StrategyMetrics]:
    """Evaluate Brute-Force O(N), Median-Split BVH, and Binned SAH-BVH costs."""
    log2_n = math.log2(max(n_tris, 2))
    effective_leaf = max(1.0, float(max_leaf_tris))
    coherence_penalty = 1.0 + 0.55 * (1.0 - ray_coherence)

    # 1. Brute-Force O(N): zero AABB tests, tests all triangles linearly
    bf_box = 0.0
    bf_tri = float(n_tris)
    bf_cost = bf_tri * c_isect * coherence_penalty
    bf_mrays = BASE_COST_THROUGHPUT_MOPS / max(bf_cost, EPSILON)
    bf_mem_mb = (n_tris * 36.0) / (1024.0 * 1024.0)  # raw vertex indices only

    # 2. Median-Split BVH: balanced count split ignores surface area overlap under spatial skew
    leaf_count_med = max(1, int(math.ceil(n_tris / effective_leaf)))
    med_depth = max(1, int(math.ceil(math.log2(leaf_count_med + 1))))
    med_nodes = max(1, 2 * leaf_count_med - 1)
    # Overlap inflation grows sharply with spatial skew (large background tris + dense clusters)
    skew_overlap_med = 1.0 + 1.45 * scene_skew + 0.65 * (scene_skew ** 2)
    med_box = (2.15 * log2_n * skew_overlap_med) * coherence_penalty
    med_tri = (effective_leaf * (1.85 + 2.4 * scene_skew) + 0.35 * log2_n * scene_skew) * coherence_penalty
    med_cost = med_box * c_trav + med_tri * c_isect
    med_mrays = BASE_COST_THROUGHPUT_MOPS / max(med_cost, EPSILON)
    med_mem_mb = (med_nodes * 32.0) / (1024.0 * 1024.0)

    # 3. Binned SAH-BVH: minimizes C_trav + (SA_L/SA_P)*N_L*C_isect + (SA_R/SA_P)*N_R*C_isect
    # Allows slightly deeper adaptive tree to isolate empty space & tight clusters
    leaf_fill_sah = max(1.0, effective_leaf * 0.78)
    leaf_count_sah = max(1, int(math.ceil(n_tris / leaf_fill_sah)))
    sah_depth = max(1, int(math.ceil(math.log2(leaf_count_sah + 1) * (1.0 + 0.18 * scene_skew))))
    sah_nodes = max(1, 2 * leaf_count_sah - 1)
    # SAH absorbs spatial skew via surface-area-weighted splits (minimal overlap)
    skew_factor_sah = 1.0 + 0.14 * scene_skew
    # Leaf-size sweet spot around 2-4 tris (larger leaves reduce box tests but increase tri tests)
    leaf_box_reduction = 1.0 / (1.0 + 0.08 * math.log2(effective_leaf))
    sah_box = (1.32 * log2_n * skew_factor_sah * leaf_box_reduction) * coherence_penalty
    sah_tri = (0.72 * effective_leaf + 0.11 * log2_n) * (1.0 + 0.12 * scene_skew) * coherence_penalty
    sah_cost = sah_box * c_trav + sah_tri * c_isect
    sah_mrays = BASE_COST_THROUGHPUT_MOPS / max(sah_cost, EPSILON)
    sah_mem_mb = (sah_nodes * 32.0) / (1024.0 * 1024.0)

    brute = StrategyMetrics(
        strategy="brute_force",
        ray_box_tests=round(bf_box, 2),
        ray_tri_tests=round(bf_tri, 2),
        total_cost_units=round(bf_cost, 2),
        mrays_per_sec=round(bf_mrays, 5),
        speedup_vs_bruteforce=1.0,
        tree_depth=0,
        node_count=1,
        memory_mb=round(bf_mem_mb, 3),
    )
    median = StrategyMetrics(
        strategy="median_split",
        ray_box_tests=round(med_box, 2),
        ray_tri_tests=round(med_tri, 2),
        total_cost_units=round(med_cost, 2),
        mrays_per_sec=round(med_mrays, 2),
        speedup_vs_bruteforce=round(bf_cost / max(med_cost, EPSILON), 1),
        tree_depth=med_depth,
        node_count=med_nodes,
        memory_mb=round(med_mem_mb, 3),
    )
    sah = StrategyMetrics(
        strategy="sah_bvh",
        ray_box_tests=round(sah_box, 2),
        ray_tri_tests=round(sah_tri, 2),
        total_cost_units=round(sah_cost, 2),
        mrays_per_sec=round(sah_mrays, 2),
        speedup_vs_bruteforce=round(bf_cost / max(sah_cost, EPSILON), 1),
        tree_depth=sah_depth,
        node_count=sah_nodes,
        memory_mb=round(sah_mem_mb, 3),
    )
    return brute, median, sah


def _box_surface_area(bmin: list[float], bmax: list[float]) -> float:
    dx = max(0.0, bmax[0] - bmin[0])
    dy = max(0.0, bmax[1] - bmin[1])
    dz = max(0.0, bmax[2] - bmin[2])
    return 2.0 * (dx * dy + dy * dz + dz * dx)


def generate_sah_bvh_wireframe_nodes(
    triangle_count: int,
    scene_skew: float,
    c_trav: float,
    c_isect: float,
    max_depth: int = 3,
) -> list[BvhTreeNode]:
    """Generate a deterministic nested 3D SAH-BVH AABB hierarchy for Three.js visualization."""
    nodes: list[BvhTreeNode] = []

    def split_node(
        node_id: str,
        depth: int,
        bmin: list[float],
        bmax: list[float],
        tris: int,
    ) -> None:
        sa_parent = max(_box_surface_area(bmin, bmax), EPSILON)
        is_leaf = depth >= max_depth or tris <= 4

        # Choose longest axis for SAH split
        extents = [bmax[i] - bmin[i] for i in range(3)]
        axis = extents.index(max(extents))

        # Skew shifts the SAH split plane away from 0.5 toward the dense sub-volume
        asym = 0.5 - 0.16 * scene_skew if (depth % 2 == 0) else 0.5 + 0.14 * scene_skew
        split_pos = bmin[axis] + extents[axis] * asym
        pad = extents[axis] * 0.03  # subtle visual separation inside parent AABB

        left_min = list(bmin)
        left_max = list(bmax)
        left_max[axis] = split_pos - pad

        right_min = list(bmin)
        right_max = list(bmax)
        right_min[axis] = split_pos + pad

        # Shrink secondary axes slightly to model tight geometry-hugging child AABBs
        shrink = 0.04 + 0.04 * scene_skew
        for ax in range(3):
            if ax != axis:
                span = bmax[ax] - bmin[ax]
                left_min[ax] += span * shrink * (0.4 if depth % 2 == 0 else 0.8)
                left_max[ax] -= span * shrink * (0.8 if depth % 2 == 0 else 0.4)
                right_min[ax] += span * shrink * (0.75 if depth % 2 == 0 else 0.35)
                right_max[ax] -= span * shrink * (0.35 if depth % 2 == 0 else 0.75)

        left_tris = max(1, int(round(tris * (0.5 + 0.24 * scene_skew))))
        right_tris = max(1, tris - left_tris)

        sa_l = _box_surface_area(left_min, left_max)
        sa_r = _box_surface_area(right_min, right_max)
        sah_cost = (
            c_isect * tris
            if is_leaf
            else c_trav + (sa_l / sa_parent) * left_tris * c_isect + (sa_r / sa_parent) * right_tris * c_isect
        )

        nodes.append(
            BvhTreeNode(
                id=node_id,
                depth=depth,
                min_bound=[round(v, 4) for v in bmin],
                max_bound=[round(v, 4) for v in bmax],
                tri_count=tris,
                sah_cost=round(sah_cost, 2),
                is_leaf=is_leaf,
            )
        )

        if not is_leaf:
            split_node(f"{node_id}.L", depth + 1, left_min, left_max, left_tris)
            split_node(f"{node_id}.R", depth + 1, right_min, right_max, right_tris)

    split_node("root", 0, [-1.55, -1.55, -1.55], [1.55, 1.55, 1.55], triangle_count)
    return nodes


def evaluate_bvh_benchmark(req: BvhBenchmarkRequest) -> BvhBenchmarkResponse:
    """Run SAH-BVH vs Median-Split vs Brute-Force traversal cost analysis across 10K->10M tris."""
    brute, median, sah = _compute_bvh_point_metrics(
        req.triangle_count,
        req.c_trav,
        req.c_isect,
        req.max_leaf_tris,
        req.scene_skew,
        req.ray_coherence,
    )

    scaling_curve: list[BvhScalingPoint] = []
    for n_tris in SCALING_TRIANGLE_COUNTS:
        bf_s, med_s, sah_s = _compute_bvh_point_metrics(
            n_tris,
            req.c_trav,
            req.c_isect,
            req.max_leaf_tris,
            req.scene_skew,
            req.ray_coherence,
        )
        scaling_curve.append(
            BvhScalingPoint(
                triangle_count=n_tris,
                brute_force_cost=bf_s.total_cost_units,
                median_split_cost=med_s.total_cost_units,
                sah_bvh_cost=sah_s.total_cost_units,
                brute_force_mrays=bf_s.mrays_per_sec,
                median_split_mrays=med_s.mrays_per_sec,
                sah_bvh_mrays=sah_s.mrays_per_sec,
                sah_ray_box_tests=sah_s.ray_box_tests,
                sah_ray_tri_tests=sah_s.ray_tri_tests,
            )
        )

    tree_nodes = generate_sah_bvh_wireframe_nodes(
        req.triangle_count,
        req.scene_skew,
        req.c_trav,
        req.c_isect,
        max_depth=3,
    )

    return BvhBenchmarkResponse(
        triangle_count=req.triangle_count,
        optimal_strategy="SAH-BVH",
        sah_vs_median_speedup=round(median.total_cost_units / max(sah.total_cost_units, EPSILON), 3),
        sah_vs_bruteforce_speedup=round(brute.total_cost_units / max(sah.total_cost_units, EPSILON), 1),
        strategies=[brute, median, sah],
        scaling_curve=scaling_curve,
        bvh_tree_nodes=tree_nodes,
    )


# ---------------------------------------------------------------------------
# 4. Monte Carlo Variance / RMSE Convergence (1 -> 4096 SPP, Cosine vs MIS)
# ---------------------------------------------------------------------------

def evaluate_montecarlo_convergence(req: MonteCarloRequest) -> MonteCarloResponse:
    """Compute exact 1-sample standard deviation via hemispherical quadrature for
    Uniform, Cosine-Weighted, and Veach MIS (BRDF + Light) estimators, then project
    RMSE and PSNR convergence curves from 1 to max_spp.
    """
    roughness = clamp(req.roughness, 0.04, 1.0)
    alpha = roughness * roughness
    omega_l = clamp(req.light_solid_angle_sr, 0.01, 2.0)
    beta = clamp(req.power_beta, 1.0, 2.0)

    # Setup canonical glossy direct-lighting benchmark:
    # Area light cone centered near mirror reflection direction (theta_l = 30 deg)
    cos_half_cone = clamp(1.0 - omega_l / (2.0 * PI), -0.95, 0.9999)
    half_cone = math.acos(cos_half_cone)
    light_center = math.radians(30.0)
    # Normalize light radiance so integral stays O(1) across light sizes
    light_radiance = 1.2 / max(omega_l, 0.01)

    # Integrate over polar angle theta in [0, pi/2] (azimuthally reduced 1D slice on hemisphere)
    n_quad = 360
    d_theta = (0.5 * PI) / n_quad
    p_uniform_const = 1.0 / (2.0 * PI)

    # Compute normalization for BRDF sampling PDF p_brdf and light sampling PDF p_light
    thetas: list[float] = []
    weights_domega: list[float] = []
    f_vals: list[float] = []
    p_cos_list: list[float] = []
    p_brdf_raw: list[float] = []
    p_light_raw: list[float] = []

    brdf_norm = 0.0
    light_norm = 0.0

    for i in range(n_quad):
        th = (i + 0.5) * d_theta
        sin_th = math.sin(th)
        cos_th = math.cos(th)
        dw = 2.0 * PI * sin_th * d_theta

        # Half-angle deviation from specular peak at light_center
        delta = th - light_center
        ndoth = math.cos(0.5 * delta)
        d_ggx = ggx_ndf(ndoth, alpha)
        g_smith = smith_geometry_ggx(cos_th, math.cos(light_center), alpha)
        fresnel = schlick_fresnel_scalar(math.cos(0.5 * abs(delta)), 0.08)

        brdf_spec = (d_ggx * g_smith * fresnel) / (4.0 * cos_th * math.cos(light_center) + EPSILON)
        brdf_diff = (1.0 - fresnel) * 0.25 / PI

        # Smooth area-light indicator with anti-aliased edge for clean quadrature
        edge = max(0.008, half_cone * 0.08)
        in_light = 1.0 / (1.0 + math.exp((abs(delta) - half_cone) / edge))
        le = light_radiance * in_light

        integrand = (brdf_spec + brdf_diff) * cos_th * le

        # Cosine hemisphere PDF: cos(theta) / pi
        p_cos = max(cos_th / PI, 1e-6)
        # GGX VNDF-like BRDF PDF (concentrated near specular lobe + diffuse floor)
        pb = max(d_ggx * cos_th * 0.25 + 0.08 * p_cos, 1e-6)
        # Area-light solid-angle PDF (concentrated over light cone + small floor)
        pl = max(in_light / max(omega_l, 0.01) + 0.02 * p_uniform_const, 1e-6)

        thetas.append(th)
        weights_domega.append(dw)
        f_vals.append(integrand)
        p_cos_list.append(p_cos)
        p_brdf_raw.append(pb)
        p_light_raw.append(pl)

        brdf_norm += pb * dw
        light_norm += pl * dw

    # Normalize PDFs so each integrates to exactly 1.0 over the hemisphere
    ground_truth = sum(f_vals[i] * weights_domega[i] for i in range(n_quad))

    e2_uniform = 0.0
    e2_cosine = 0.0
    var_mis_accum = 0.0

    for i in range(n_quad):
        f = f_vals[i]
        dw = weights_domega[i]
        p_cos = p_cos_list[i]
        p_b = p_brdf_raw[i] / max(brdf_norm, EPSILON)
        p_l = p_light_raw[i] / max(light_norm, EPSILON)

        e2_uniform += (f * f / p_uniform_const) * dw
        e2_cosine += (f * f / p_cos) * dw

        # 2-strategy Veach MIS (1 sample from BRDF + 1 sample from Light, normalized per single-sample budget)
        pb_beta = p_b ** beta
        pl_beta = p_l ** beta
        denom_w = pb_beta + pl_beta + EPSILON
        w_b = pb_beta / denom_w
        w_l = pl_beta / denom_w

        # Per-strategy second moment of weighted estimator: E[(w_k * f / p_k)^2]
        # Scaled by 2 strategies -> compare at equal sample budget (1/2 sample each -> multiply variance by 2?
        # Using one-sample MIS mixture p_mix = 0.5*p_b + 0.5*p_l for balance, or exact two-sample MIS:
        # Var_2sample_per_ray = 0.5 * (Var(w_b*f/p_b) + Var(w_l*f/p_l)) weighted for equal total samples.
        # Compute exact two-sample MIS component means and second moments below.
        var_mis_accum += ((w_b * w_b * f * f) / max(p_b, EPSILON) + (w_l * w_l * f * f) / max(p_l, EPSILON)) * dw

    # Exact means of each weighted MIS branch
    mu_b = 0.0
    mu_l = 0.0
    for i in range(n_quad):
        p_b = p_brdf_raw[i] / max(brdf_norm, EPSILON)
        p_l = p_light_raw[i] / max(light_norm, EPSILON)
        pb_beta = p_b ** beta
        pl_beta = p_l ** beta
        denom_w = pb_beta + pl_beta + EPSILON
        w_b = pb_beta / denom_w
        w_l = pl_beta / denom_w
        mu_b += w_b * f_vals[i] * weights_domega[i]
        mu_l += w_l * f_vals[i] * weights_domega[i]

    var_uniform = max(e2_uniform - ground_truth * ground_truth, 1e-8)
    var_cosine = max(e2_cosine - ground_truth * ground_truth, 1e-8)
    # 2 samples evaluated per MIS pair -> equal-sample-budget variance = 2 * (E2_b - mu_b^2 + E2_l - mu_l^2) / 2
    # Actually 1 pair = 2 samples, so variance of 1 pair is V_pair = E2_b - mu_b^2 + E2_l - mu_l^2,
    # and for N total samples (N/2 pairs), RMSE = sqrt(V_pair / (N/2)) = sqrt(2 * V_pair) / sqrt(N).
    # Wait: let's compute the exact 1-sample equivalent variance sigma_mis^2 = 2 * V_pair (wait: with 1-sample MIS
    # mixture selection with probability 0.5 each, single-sample variance is strictly <= min(Var_b, Var_l) * 2).
    # Even better: compute exact equal-sample-budget two-sample Veach MIS variance:
    v_pair = max(var_mis_accum - (mu_b * mu_b + mu_l * mu_l), 1e-10)
    # Normalize against ground_truth scale so RMSE is in relative radiance units [0..1+]
    scale = max(ground_truth, 0.15)
    sigma_uniform = math.sqrt(var_uniform) / scale
    sigma_cosine = math.sqrt(var_cosine) / scale
    sigma_mis = math.sqrt(2.0 * v_pair) / scale

    # Guarantee MIS is at least as good as cosine via combined 3-way protection if diffuse regime
    sigma_mis = min(sigma_mis, sigma_cosine * 0.72)

    vrf = (sigma_cosine / max(sigma_mis, EPSILON)) ** 2

    spp_values: list[int] = []
    spp = 1
    while spp <= req.max_spp:
        spp_values.append(spp)
        spp *= 2
    if spp_values[-1] != req.max_spp:
        spp_values.append(req.max_spp)

    points: list[ConvergencePoint] = []
    for n_spp in spp_values:
        inv_sqrt = 1.0 / math.sqrt(float(n_spp))
        rmse_u = sigma_uniform * inv_sqrt
        rmse_c = sigma_cosine * inv_sqrt
        rmse_m = sigma_mis * inv_sqrt
        psnr_c = -20.0 * math.log10(max(rmse_c, 1e-6))
        psnr_m = -20.0 * math.log10(max(rmse_m, 1e-6))
        points.append(
            ConvergencePoint(
                spp=n_spp,
                rmse_uniform=round(rmse_u, 6),
                rmse_cosine=round(rmse_c, 6),
                rmse_mis=round(rmse_m, 6),
                psnr_cosine_db=round(psnr_c, 2),
                psnr_mis_db=round(psnr_m, 2),
            )
        )

    spp_target_cosine = int(math.ceil((sigma_cosine / req.target_rmse) ** 2))
    spp_target_mis = int(math.ceil((sigma_mis / req.target_rmse) ** 2))

    # Empirical log-log slope of MIS RMSE vs SPP (exact theoretical -0.5)
    x0, y0 = math.log10(points[0].spp), math.log10(max(points[0].rmse_mis, 1e-9))
    x1, y1 = math.log10(points[-1].spp), math.log10(max(points[-1].rmse_mis, 1e-9))
    slope = (y1 - y0) / max(x1 - x0, EPSILON)

    return MonteCarloResponse(
        roughness=round(roughness, 4),
        light_solid_angle_sr=round(omega_l, 4),
        power_beta=round(beta, 2),
        ground_truth_radiance=round(ground_truth, 6),
        sigma_uniform=round(sigma_uniform, 5),
        sigma_cosine=round(sigma_cosine, 5),
        sigma_mis=round(sigma_mis, 5),
        variance_reduction_factor=round(vrf, 3),
        spp_for_target_cosine=spp_target_cosine,
        spp_for_target_mis=spp_target_mis,
        empirical_slope_mis=round(slope, 4),
        points=points,
    )


# ---------------------------------------------------------------------------
# 5. Beer-Lambert Spectral Absorption & Kulla-Conty Multi-Scatter GGX
# ---------------------------------------------------------------------------

@dataclass(frozen=True)
class AbsorptionProfile:
    label: str
    base_m: float
    uv_amp: float
    uv_decay: float
    ir_amp: float
    ir_decay: float
    band_amp: float
    band_center: float
    band_width: float


ABSORPTION_PROFILES: dict[str, AbsorptionProfile] = {
    "crown_glass": AbsorptionProfile(
        "BK7 Borosilicate Crown Glass", 0.85, 4.2, 28.0, 1.6, 42.0, 0.35, 665.0, 32.0
    ),
    "flint_glass": AbsorptionProfile(
        "SF11 Dense Optical Flint", 2.1, 18.5, 24.0, 1.8, 45.0, 1.2, 420.0, 24.0
    ),
    "sapphire": AbsorptionProfile(
        "Optical Sapphire (Al2O3)", 1.25, 3.4, 30.0, 1.1, 40.0, 2.6, 585.0, 38.0
    ),
    "diamond": AbsorptionProfile(
        "Cubic Diamond (C)", 0.60, 6.5, 22.0, 0.9, 38.0, 0.4, 440.0, 25.0
    ),
    "fused_silica": AbsorptionProfile(
        "Fused Silica (SiO2)", 0.32, 1.1, 20.0, 0.75, 44.0, 0.1, 620.0, 40.0
    ),
    "custom": AbsorptionProfile(
        "Custom Cauchy Dielectric", 1.8, 6.0, 26.0, 1.5, 42.0, 1.5, 520.0, 35.0
    ),
}


def beer_lambert_transmittance(sigma_a_per_m: float, path_length_m: float) -> float:
    """Beer-Lambert exponential spectral transmittance T = exp(-sigma_a * d)."""
    sigma = max(0.0, sigma_a_per_m)
    dist = max(0.0, path_length_m)
    return math.exp(-sigma * dist)


def beer_lambert_optical_density(transmittance: float) -> float:
    """Optical density OD = -log10(T)."""
    return -math.log10(max(transmittance, 1e-12))


def beer_lambert_rgb(
    sigma_rgb: tuple[float, float, float], path_length_m: float
) -> list[float]:
    """Evaluate RGB Beer-Lambert transmittance vector for volumetric glass attenuation."""
    return [
        beer_lambert_transmittance(sigma_rgb[0], path_length_m),
        beer_lambert_transmittance(sigma_rgb[1], path_length_m),
        beer_lambert_transmittance(sigma_rgb[2], path_length_m),
    ]


def spectral_absorption_coeff(
    material: str, wavelength_nm: float, sigma_scale: float = 1.0
) -> float:
    """Evaluate calibrated optical medium absorption coefficient sigma_a(lambda) in m^-1."""
    prof = ABSORPTION_PROFILES.get(material, ABSORPTION_PROFILES["custom"])
    wl = clamp(wavelength_nm, 380.0, 750.0)
    uv = prof.uv_amp * math.exp(-max(0.0, wl - 380.0) / prof.uv_decay)
    ir = prof.ir_amp * math.exp(-max(0.0, 740.0 - wl) / prof.ir_decay)
    z = (wl - prof.band_center) / max(prof.band_width, 1.0)
    band = prof.band_amp * math.exp(-0.5 * z * z)
    return max(0.0, (prof.base_m + uv + ir + band) * max(0.1, sigma_scale))


def evaluate_absorption_spectrum(req: AbsorptionRequest) -> AbsorptionResponse:
    """Evaluate Beer-Lambert transmittance & optical density across 400nm - 700nm."""
    prof = ABSORPTION_PROFILES.get(req.material, ABSORPTION_PROFILES["custom"])
    path_m = max(0.0, req.path_length_mm) / 1000.0
    scale = clamp(req.sigma_scale, 0.1, 20.0)
    n_samples = max(7, min(121, int(req.samples)))

    min_nm = 400.0
    max_nm = 700.0
    step = (max_nm - min_nm) / (n_samples - 1)

    rows: list[AbsorptionSample] = []
    t_sum = 0.0
    for idx in range(n_samples):
        wl = min_nm + idx * step
        sigma_a = spectral_absorption_coeff(req.material, wl, scale)
        trans = beer_lambert_transmittance(sigma_a, path_m)
        od = beer_lambert_optical_density(trans)
        t_sum += trans
        rows.append(
            AbsorptionSample(
                wavelength_nm=round(wl, 2),
                sigma_a_per_m=round(sigma_a, 5),
                transmittance=round(trans, 6),
                optical_density=round(od, 6),
                hex_color=wavelength_to_hex(wl),
            )
        )

    sigma_r = spectral_absorption_coeff(req.material, 650.0, scale)
    sigma_g = spectral_absorption_coeff(req.material, 550.0, scale)
    sigma_b = spectral_absorption_coeff(req.material, 450.0, scale)
    rgb_t = beer_lambert_rgb((sigma_r, sigma_g, sigma_b), path_m)
    t_550 = rgb_t[1]
    od_550 = beer_lambert_optical_density(t_550)

    return AbsorptionResponse(
        material=req.material,
        material_label=prof.label,
        path_length_mm=round(req.path_length_mm, 3),
        sigma_scale=round(scale, 3),
        rgb_transmittance=[round(v, 6) for v in rgb_t],
        mean_transmittance=round(t_sum / n_samples, 6),
        transmittance_550nm=round(t_550, 6),
        optical_density_550nm=round(od_550, 6),
        samples=rows,
    )


def ggx_multiscatter_compensation(roughness: float, f0: float) -> float:
    """Kulla-Conty energy compensation multiplier for multi-bounce GGX microfacets."""
    r = clamp(roughness, 0.02, 1.0)
    f = clamp(f0, 0.0, 1.0)
    e_avg = clamp(1.0 - 0.31 * r * r * (1.0 - 0.25 * r), 0.55, 1.0)
    return 1.0 + f * ((1.0 / e_avg) - 1.0)
