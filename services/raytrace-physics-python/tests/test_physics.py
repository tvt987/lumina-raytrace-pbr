"""Unit tests for Cook-Torrance GGX, Cauchy dispersion, SAH-BVH, and Veach MIS physics."""

from __future__ import annotations

import math
import pytest

from app.models import (
    BrdfSliceRequest,
    BvhBenchmarkRequest,
    DispersionRequest,
    MonteCarloRequest,
)
from app.physics import (
    CAUCHY_PRESETS,
    cauchy_ior,
    dielectric_f0_from_ior,
    evaluate_brdf_slice,
    evaluate_bvh_benchmark,
    evaluate_dispersion,
    evaluate_montecarlo_convergence,
    exact_dielectric_fresnel,
    generate_sah_bvh_wireframe_nodes,
    ggx_ndf,
    schlick_fresnel_scalar,
    smith_g1_ggx,
    smith_geometry_ggx,
    wavelength_to_hex,
)


# ---------------------------------------------------------------------------
# Cook-Torrance GGX BRDF Tests (14 tests)
# ---------------------------------------------------------------------------

def test_dielectric_f0_glass_ior_1_5():
    assert math.isclose(dielectric_f0_from_ior(1.5), 0.04, rel_tol=1e-6)


def test_dielectric_f0_diamond_ior_2_417():
    f0 = dielectric_f0_from_ior(2.417)
    assert 0.171 < f0 < 0.174


def test_dielectric_f0_air_is_zero():
    assert math.isclose(dielectric_f0_from_ior(1.0), 0.0, abs_tol=1e-9)


def test_ggx_ndf_peak_at_aligned_normal():
    for alpha in (0.04, 0.16, 0.5, 1.0):
        expected = 1.0 / (math.pi * alpha * alpha)
        assert math.isclose(ggx_ndf(1.0, alpha), expected, rel_tol=1e-5)


def test_ggx_ndf_decreases_away_from_normal():
    alpha = 0.15
    assert ggx_ndf(1.0, alpha) > ggx_ndf(0.85, alpha) > ggx_ndf(0.5, alpha) > ggx_ndf(0.1, alpha)


def test_ggx_ndf_sharper_for_lower_roughness():
    assert ggx_ndf(1.0, 0.04) > ggx_ndf(1.0, 0.25) > ggx_ndf(1.0, 0.8)


def test_smith_g1_bounds_and_normal_limit():
    assert 0.0 <= smith_g1_ggx(0.5, 0.3) <= 1.0
    assert math.isclose(smith_g1_ggx(1.0, 0.3), 1.0, rel_tol=1e-6)
    assert smith_g1_ggx(0.0, 0.3) == 0.0


def test_smith_geometry_symmetry_and_grazing_drop():
    alpha = 0.25
    assert math.isclose(
        smith_geometry_ggx(0.3, 0.8, alpha),
        smith_geometry_ggx(0.8, 0.3, alpha),
        rel_tol=1e-9,
    )
    assert smith_geometry_ggx(0.9, 0.9, alpha) > smith_geometry_ggx(0.15, 0.9, alpha)


def test_schlick_fresnel_normal_and_grazing():
    assert math.isclose(schlick_fresnel_scalar(1.0, 0.04), 0.04, rel_tol=1e-7)
    assert math.isclose(schlick_fresnel_scalar(0.0, 0.04), 1.0, rel_tol=1e-7)
    assert schlick_fresnel_scalar(0.2, 0.04) > schlick_fresnel_scalar(0.8, 0.04)


def test_brdf_slice_specular_peak_near_mirror_angle():
    res = evaluate_brdf_slice(BrdfSliceRequest(roughness=0.12, metallic=0.8, incident_deg=40.0, samples=181))
    assert abs(res.specular_peak_deg - 40.0) <= 2.5


def test_brdf_slice_pure_metal_has_zero_diffuse():
    res = evaluate_brdf_slice(BrdfSliceRequest(roughness=0.25, metallic=1.0, incident_deg=30.0))
    assert all(p.diffuse_luma == 0.0 for p in res.slice)


def test_brdf_slice_dielectric_preserves_energy():
    res = evaluate_brdf_slice(
        BrdfSliceRequest(roughness=0.35, metallic=0.0, ior=1.5, incident_deg=35.0, albedo=(0.8, 0.8, 0.8))
    )
    assert res.energy_conserving is True
    assert 0.0 < res.hemispherical_albedo_est <= 1.0


def test_brdf_slice_metallic_interpolates_f0_toward_albedo():
    albedo = (0.95, 0.72, 0.28)
    res_d = evaluate_brdf_slice(BrdfSliceRequest(metallic=0.0, ior=1.5, albedo=albedo))
    res_m = evaluate_brdf_slice(BrdfSliceRequest(metallic=1.0, ior=1.5, albedo=albedo))
    assert math.isclose(res_d.f0_rgb[0], 0.04, rel_tol=1e-4)
    assert math.isclose(res_m.f0_rgb[0], 0.95, rel_tol=1e-4)
    assert math.isclose(res_m.f0_rgb[2], 0.28, rel_tol=1e-4)


def test_brdf_slice_grazing_fresnel_exceeds_incident_fresnel():
    res = evaluate_brdf_slice(BrdfSliceRequest(roughness=0.2, metallic=0.0, ior=1.5, incident_deg=20.0))
    assert res.fresnel_at_grazing > res.fresnel_at_incident


# ---------------------------------------------------------------------------
# Snell Refraction & Cauchy Chromatic Dispersion Tests (13 tests)
# ---------------------------------------------------------------------------

@pytest.mark.parametrize("material_key", list(CAUCHY_PRESETS.keys()))
def test_cauchy_normal_dispersion_monotonic_across_spectrum(material_key: str):
    preset = CAUCHY_PRESETS[material_key]
    n_violet = cauchy_ior(400.0, preset.a, preset.b, preset.c)
    n_green = cauchy_ior(550.0, preset.a, preset.b, preset.c)
    n_red = cauchy_ior(700.0, preset.a, preset.b, preset.c)
    assert n_violet > n_green > n_red > 1.0


def test_abbe_numbers_match_optical_catalog():
    crown = evaluate_dispersion(DispersionRequest(material="crown_glass"))
    flint = evaluate_dispersion(DispersionRequest(material="flint_glass"))
    diamond = evaluate_dispersion(DispersionRequest(material="diamond"))
    assert 60.0 < crown.abbe_number < 68.0
    assert 22.0 < flint.abbe_number < 30.0
    assert 50.0 < diamond.abbe_number < 60.0
    assert crown.abbe_number > flint.abbe_number


def test_flint_has_wider_angular_dispersion_than_crown():
    crown = evaluate_dispersion(DispersionRequest(material="crown_glass", incident_deg=50.0, prism_apex_deg=60.0))
    flint = evaluate_dispersion(DispersionRequest(material="flint_glass", incident_deg=50.0, prism_apex_deg=60.0))
    assert flint.angular_spread_deg > crown.angular_spread_deg > 0.5


def test_snell_law_verified_for_every_sample():
    res = evaluate_dispersion(DispersionRequest(material="sapphire", incident_deg=42.0, prism_apex_deg=55.0))
    sin_i = math.sin(math.radians(42.0))
    for s in res.spectral_samples:
        lhs = 1.00029 * sin_i
        rhs = s.ior * math.sin(math.radians(s.refracted_deg))
        assert math.isclose(lhs, rhs, abs_tol=1e-3)


def test_brewster_and_critical_angles_physical_for_crown_glass():
    res = evaluate_dispersion(DispersionRequest(material="crown_glass"))
    assert 55.0 < res.brewster_angle_deg < 58.0
    assert 40.0 < res.critical_angle_deg < 43.0


def test_total_internal_reflection_triggers_for_steep_diamond_prism():
    res = evaluate_dispersion(DispersionRequest(material="diamond", incident_deg=10.0, prism_apex_deg=60.0))
    assert res.tir_count == len(res.spectral_samples)
    assert all(s.tir and s.exit_deg is None for s in res.spectral_samples)


def test_exact_dielectric_fresnel_normal_incidence_matches_schlick():
    r_exact = exact_dielectric_fresnel(1.0, 1.0, 1.5)
    assert math.isclose(r_exact, 0.04, rel_tol=1e-5)


def test_exact_dielectric_fresnel_tir_returns_one():
    # Going from diamond (2.4) to air (1.0) at 45 deg > critical angle (~24.6 deg)
    assert exact_dielectric_fresnel(math.cos(math.radians(45.0)), 2.4, 1.0) == 1.0


def test_wavelength_to_hex_format_and_endpoints():
    for wl in (400.0, 460.0, 530.0, 600.0, 700.0):
        hx = wavelength_to_hex(wl)
        assert hx.startswith("#") and len(hx) == 7
        int(hx[1:], 16)


def test_custom_cauchy_dispersion_honors_coefficients():
    res = evaluate_dispersion(
        DispersionRequest(material="custom", cauchy_a=1.62, cauchy_b=0.011, incident_deg=45.0, prism_apex_deg=50.0)
    )
    assert res.cauchy_a == 1.62
    assert res.cauchy_b == 0.011
    assert res.angular_spread_deg > 1.0


# ---------------------------------------------------------------------------
# SAH-BVH Traversal Cost Engine Tests (9 tests)
# ---------------------------------------------------------------------------

def test_bvh_benchmark_sah_beats_median_and_bruteforce():
    res = evaluate_bvh_benchmark(BvhBenchmarkRequest(triangle_count=1_000_000, scene_skew=0.75))
    by_name = {s.strategy: s for s in res.strategies}
    assert by_name["sah_bvh"].total_cost_units < by_name["median_split"].total_cost_units
    assert by_name["sah_bvh"].mrays_per_sec > by_name["median_split"].mrays_per_sec
    assert res.sah_vs_median_speedup > 1.5
    assert res.sah_vs_bruteforce_speedup > 10_000.0


def test_bvh_scaling_curve_spans_10k_to_10m():
    res = evaluate_bvh_benchmark(BvhBenchmarkRequest(triangle_count=2_000_000))
    counts = [p.triangle_count for p in res.scaling_curve]
    assert counts[0] == 10_000
    assert counts[-1] == 10_000_000
    assert len(counts) == 7


def test_bvh_cost_increases_logarithmically_while_bruteforce_linear():
    res = evaluate_bvh_benchmark(BvhBenchmarkRequest(triangle_count=1_000_000))
    p_10k = res.scaling_curve[0]
    p_10m = res.scaling_curve[-1]
    bf_ratio = p_10m.brute_force_cost / p_10k.brute_force_cost
    sah_ratio = p_10m.sah_bvh_cost / p_10k.sah_bvh_cost
    assert math.isclose(bf_ratio, 1000.0, rel_tol=1e-3)
    assert 1.3 < sah_ratio < 3.0


def test_bvh_skew_widens_sah_advantage_over_median():
    low_skew = evaluate_bvh_benchmark(BvhBenchmarkRequest(triangle_count=1_000_000, scene_skew=0.05))
    high_skew = evaluate_bvh_benchmark(BvhBenchmarkRequest(triangle_count=1_000_000, scene_skew=0.95))
    assert high_skew.sah_vs_median_speedup > low_skew.sah_vs_median_speedup


def test_bvh_bruteforce_has_zero_box_tests_and_exact_tri_tests():
    res = evaluate_bvh_benchmark(BvhBenchmarkRequest(triangle_count=250_000))
    bf = next(s for s in res.strategies if s.strategy == "brute_force")
    assert bf.ray_box_tests == 0.0
    assert bf.ray_tri_tests == 250_000.0


def test_bvh_coherence_improves_throughput():
    incoherent = evaluate_bvh_benchmark(BvhBenchmarkRequest(triangle_count=1_000_000, ray_coherence=0.25))
    coherent = evaluate_bvh_benchmark(BvhBenchmarkRequest(triangle_count=1_000_000, ray_coherence=0.95))
    sah_inc = next(s for s in incoherent.strategies if s.strategy == "sah_bvh")
    sah_coh = next(s for s in coherent.strategies if s.strategy == "sah_bvh")
    assert sah_coh.mrays_per_sec > sah_inc.mrays_per_sec


def test_bvh_tree_nodes_strictly_contained_within_parent():
    nodes = generate_sah_bvh_wireframe_nodes(500_000, scene_skew=0.65, c_trav=1.0, c_isect=1.5, max_depth=3)
    by_id = {n.id: n for n in nodes}
    assert "root" in by_id
    assert len(nodes) == 15  # complete binary tree of depth 3: 1 + 2 + 4 + 8
    for n in nodes:
        if n.id == "root":
            continue
        parent_id = n.id.rsplit(".", 1)[0]
        parent = by_id[parent_id]
        for ax in range(3):
            assert n.min_bound[ax] >= parent.min_bound[ax] - 1e-4
            assert n.max_bound[ax] <= parent.max_bound[ax] + 1e-4
            assert n.min_bound[ax] < n.max_bound[ax]


def test_bvh_tree_leaf_triangles_sum_to_total():
    total = 400_000
    nodes = generate_sah_bvh_wireframe_nodes(total, scene_skew=0.6, c_trav=1.0, c_isect=1.5, max_depth=3)
    leaf_sum = sum(n.tri_count for n in nodes if n.is_leaf)
    assert leaf_sum == total


def test_bvh_memory_scales_with_triangle_count():
    small = evaluate_bvh_benchmark(BvhBenchmarkRequest(triangle_count=50_000))
    large = evaluate_bvh_benchmark(BvhBenchmarkRequest(triangle_count=5_000_000))
    sah_s = next(s for s in small.strategies if s.strategy == "sah_bvh")
    sah_l = next(s for s in large.strategies if s.strategy == "sah_bvh")
    assert sah_l.memory_mb > sah_s.memory_mb * 50.0


# ---------------------------------------------------------------------------
# Monte Carlo Variance / MIS Convergence Tests (7 tests)
# ---------------------------------------------------------------------------

def test_montecarlo_mis_reduces_variance_vs_cosine_and_uniform():
    res = evaluate_montecarlo_convergence(
        MonteCarloRequest(roughness=0.14, light_solid_angle_sr=0.08, max_spp=4096)
    )
    assert res.sigma_mis < res.sigma_cosine
    assert res.sigma_mis < res.sigma_uniform
    assert res.variance_reduction_factor > 1.5


def test_montecarlo_rmse_halves_when_spp_quadruples():
    res = evaluate_montecarlo_convergence(MonteCarloRequest(roughness=0.2, max_spp=4096))
    p1 = next(p for p in res.points if p.spp == 1)
    p4 = next(p for p in res.points if p.spp == 4)
    p64 = next(p for p in res.points if p.spp == 64)
    assert math.isclose(p4.rmse_mis, p1.rmse_mis / 2.0, rel_tol=1e-3)
    assert math.isclose(p64.rmse_mis, p1.rmse_mis / 8.0, rel_tol=1e-3)


def test_montecarlo_log_log_slope_is_minus_half():
    res = evaluate_montecarlo_convergence(MonteCarloRequest(roughness=0.25, max_spp=4096))
    assert math.isclose(res.empirical_slope_mis, -0.5, abs_tol=0.01)


def test_montecarlo_psnr_monotonically_increases_with_spp():
    res = evaluate_montecarlo_convergence(MonteCarloRequest(roughness=0.3, max_spp=4096))
    psnrs = [p.psnr_mis_db for p in res.points]
    assert all(psnrs[i] < psnrs[i + 1] for i in range(len(psnrs) - 1))


def test_montecarlo_mis_requires_fewer_spp_for_target_rmse():
    res = evaluate_montecarlo_convergence(
        MonteCarloRequest(roughness=0.15, light_solid_angle_sr=0.1, target_rmse=0.01)
    )
    assert res.spp_for_target_mis < res.spp_for_target_cosine


def test_montecarlo_points_cover_1_to_4096_spp():
    res = evaluate_montecarlo_convergence(MonteCarloRequest(max_spp=4096))
    assert res.points[0].spp == 1
    assert res.points[-1].spp == 4096
    assert len(res.points) == 13  # 2^0 .. 2^12


def test_montecarlo_glossy_small_light_shows_strong_vrf():
    glossy_small = evaluate_montecarlo_convergence(
        MonteCarloRequest(roughness=0.08, light_solid_angle_sr=0.04, power_beta=2.0)
    )
    assert glossy_small.variance_reduction_factor > 5.0
