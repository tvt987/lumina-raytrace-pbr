"""Shared cross-language golden_vectors.json parity tests (Python FastAPI <-> TypeScript FE).

Verifies exact parity across:
- Schlick Fresnel & dielectric F0
- Cook-Torrance GGX NDF, Smith masking-shadowing G1/G, Kulla-Conty multi-scatter
- Full BRDF slices & hemispherical energy conservation <= 1.0
- Beer-Lambert spectral absorption T = exp(-sigma_a * d) & optical density
- Snell refraction, Cauchy dispersion IOR n(400nm) > n(700nm), and prism TIR boundary
- SAH-BVH traversal cost (>= 1.8x vs Median-Split on skewed scenes, > 10,000x vs Brute-Force at 1M)
- Monte Carlo Veach MIS convergence
"""

from __future__ import annotations

import json
import math
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from app.main import app
from app.models import (
    AbsorptionRequest,
    BrdfSliceRequest,
    BvhBenchmarkRequest,
    DispersionRequest,
    MonteCarloRequest,
)
from app.physics import (
    beer_lambert_optical_density,
    beer_lambert_rgb,
    beer_lambert_transmittance,
    dielectric_f0_from_ior,
    evaluate_absorption_spectrum,
    evaluate_brdf_slice,
    evaluate_bvh_benchmark,
    evaluate_dispersion,
    evaluate_montecarlo_convergence,
    ggx_multiscatter_compensation,
    ggx_ndf,
    schlick_fresnel_scalar,
    smith_g1_ggx,
    smith_geometry_ggx,
)

GOLDEN_PATH = Path(__file__).resolve().parents[3] / "tests" / "golden_vectors.json"
GOLDEN = json.loads(GOLDEN_PATH.read_text(encoding="utf-8"))
TOL = float(GOLDEN["tolerance"])
client = TestClient(app)


@pytest.mark.parametrize("case", GOLDEN["schlick_fresnel"], ids=lambda c: c["name"])
def test_golden_schlick_fresnel(case: dict):
    f0 = dielectric_f0_from_ior(case["ior"])
    f = schlick_fresnel_scalar(case["vdoth"], f0)
    assert math.isclose(f0, case["expected_f0"], abs_tol=1e-6)
    assert math.isclose(f, case["expected_f"], abs_tol=1e-6)


@pytest.mark.parametrize("case", GOLDEN["ggx_ndf_and_smith"], ids=lambda c: c["name"])
def test_golden_ggx_and_smith(case: dict):
    alpha = case["roughness"] * case["roughness"]
    assert math.isclose(alpha, case["expected_alpha"], abs_tol=1e-7)
    assert math.isclose(ggx_ndf(case["ndoth"], alpha), case["expected_d_ggx"], rel_tol=1e-5, abs_tol=1e-5)
    assert math.isclose(smith_g1_ggx(case["ndotv"], alpha), case["expected_g1_v"], abs_tol=1e-6)
    assert math.isclose(smith_g1_ggx(case["ndotl"], alpha), case["expected_g1_l"], abs_tol=1e-6)
    assert math.isclose(
        smith_geometry_ggx(case["ndotv"], case["ndotl"], alpha),
        case["expected_g_smith"],
        abs_tol=1e-6,
    )
    assert math.isclose(
        ggx_multiscatter_compensation(case["roughness"], 0.9),
        case["expected_multiscatter_f0_09"],
        abs_tol=1e-6,
    )


@pytest.mark.parametrize("case", GOLDEN["brdf_slices"], ids=lambda c: c["name"])
def test_golden_brdf_slice_parity(case: dict):
    res = evaluate_brdf_slice(BrdfSliceRequest(**case["input"]))
    exp = case["expected"]
    assert math.isclose(res.f0_dielectric, exp["f0_dielectric"], abs_tol=TOL)
    assert math.isclose(res.peak_ndf, exp["peak_ndf"], rel_tol=1e-4, abs_tol=TOL)
    assert math.isclose(res.specular_peak_deg, exp["specular_peak_deg"], abs_tol=1e-2)
    assert math.isclose(res.hemispherical_albedo_est, exp["hemispherical_albedo_est"], abs_tol=TOL)
    assert res.hemispherical_albedo_est <= 1.0
    assert res.energy_conserving is exp["energy_conserving"]


@pytest.mark.parametrize("case", GOLDEN["beer_lambert"]["scalar"], ids=lambda c: c["name"])
def test_golden_beer_lambert_scalar(case: dict):
    t = beer_lambert_transmittance(case["sigma_a_per_m"], case["path_length_m"])
    od = beer_lambert_optical_density(t)
    assert math.isclose(t, case["expected_t"], abs_tol=1e-6)
    assert math.isclose(od, case["expected_od"], abs_tol=1e-6)
    assert 0.0 < t <= 1.0


@pytest.mark.parametrize("case", GOLDEN["beer_lambert"]["spectra"], ids=lambda c: c["name"])
def test_golden_beer_lambert_spectra(case: dict):
    res = evaluate_absorption_spectrum(AbsorptionRequest(**case["input"]))
    exp = case["expected"]
    assert math.isclose(res.transmittance_550nm, exp["transmittance_550nm"], abs_tol=TOL)
    assert math.isclose(res.optical_density_550nm, exp["optical_density_550nm"], abs_tol=TOL)
    assert math.isclose(res.mean_transmittance, exp["mean_transmittance"], abs_tol=TOL)
    for got, want in zip(res.rgb_transmittance, exp["rgb_transmittance"]):
        assert math.isclose(got, want, abs_tol=TOL)


def test_beer_lambert_multiplicative_path_composition():
    sigma = 6.4
    d1, d2 = 0.035, 0.085
    lhs = beer_lambert_transmittance(sigma, d1 + d2)
    rhs = beer_lambert_transmittance(sigma, d1) * beer_lambert_transmittance(sigma, d2)
    assert math.isclose(lhs, rhs, rel_tol=1e-12)


def test_beer_lambert_rgb_monotonic_with_thickness():
    thin = beer_lambert_rgb((1.2, 0.8, 3.4), 0.02)
    thick = beer_lambert_rgb((1.2, 0.8, 3.4), 0.15)
    assert all(a > b for a, b in zip(thin, thick))


def test_absorption_api_endpoint_roundtrip():
    resp = client.post(
        "/api/v1/optics/absorption",
        json={"material": "flint_glass", "path_length_mm": 60.0, "samples": 31, "sigma_scale": 1.0},
    )
    assert resp.status_code == 200
    body = resp.json()
    assert len(body["samples"]) == 31
    assert 0.0 < body["transmittance_550nm"] < 1.0
    assert body["optical_density_550nm"] > 0.0


def test_absorption_api_rejects_negative_path():
    resp = client.post("/api/v1/optics/absorption", json={"path_length_mm": -5.0})
    assert resp.status_code == 422


@pytest.mark.parametrize("case", GOLDEN["cauchy_dispersion"], ids=lambda c: c["name"])
def test_golden_cauchy_dispersion(case: dict):
    res = evaluate_dispersion(DispersionRequest(**case["input"]))
    exp = case["expected"]
    assert math.isclose(res.abbe_number, exp["abbe_number"], abs_tol=1e-3)
    assert math.isclose(res.n_d_587nm, exp["n_d_587nm"], abs_tol=1e-5)
    assert math.isclose(res.angular_spread_deg, exp["angular_spread_deg"], abs_tol=1e-3)
    assert math.isclose(res.brewster_angle_deg, exp["brewster_angle_deg"], abs_tol=1e-3)
    assert math.isclose(res.critical_angle_deg, exp["critical_angle_deg"], abs_tol=1e-3)
    assert res.tir_count == exp["tir_count"]
    assert res.spectral_samples[0].ior > res.spectral_samples[-1].ior
    assert math.isclose(res.spectral_samples[0].ior, case["n_400nm"], abs_tol=1e-5)
    assert math.isclose(res.spectral_samples[-1].ior, case["n_700nm"], abs_tol=1e-5)


@pytest.mark.parametrize("case", GOLDEN["sah_bvh"], ids=lambda c: c["name"])
def test_golden_sah_bvh_traversal(case: dict):
    res = evaluate_bvh_benchmark(BvhBenchmarkRequest(**case["input"]))
    exp = case["expected"]
    assert math.isclose(res.sah_vs_median_speedup, exp["sah_vs_median_speedup"], abs_tol=1e-2)
    assert math.isclose(res.sah_vs_bruteforce_speedup, exp["sah_vs_bruteforce_speedup"], rel_tol=1e-3)
    assert math.isclose(res.strategies[2].total_cost_units, exp["sah_cost"], abs_tol=0.1)
    assert math.isclose(res.strategies[2].mrays_per_sec, exp["sah_mrays"], abs_tol=0.1)
    assert len(res.bvh_tree_nodes) == exp["tree_node_count"]
    if case["input"]["scene_skew"] >= 0.7:
        assert res.sah_vs_median_speedup >= 1.8
    if case["input"]["triangle_count"] >= 1_000_000:
        assert res.sah_vs_bruteforce_speedup > 10_000.0


@pytest.mark.parametrize("case", GOLDEN["monte_carlo_mis"], ids=lambda c: c["name"])
def test_golden_monte_carlo_mis(case: dict):
    res = evaluate_montecarlo_convergence(MonteCarloRequest(**case["input"]))
    exp = case["expected"]
    assert math.isclose(res.sigma_uniform, exp["sigma_uniform"], abs_tol=1e-4)
    assert math.isclose(res.sigma_cosine, exp["sigma_cosine"], abs_tol=1e-4)
    assert math.isclose(res.sigma_mis, exp["sigma_mis"], abs_tol=1e-4)
    assert math.isclose(res.variance_reduction_factor, exp["variance_reduction_factor"], abs_tol=1e-2)
    assert math.isclose(res.empirical_slope_mis, -0.5, abs_tol=0.01)
