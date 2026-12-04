"""FastAPI HTTP integration and validation tests for Lumina Raytrace PBR backend."""

from __future__ import annotations

from fastapi.testclient import TestClient

from app.main import app

client = TestClient(app)


def test_health_endpoint_ok():
    resp = client.get("/health")
    assert resp.status_code == 200
    body = resp.json()
    assert body["status"] == "ok"
    assert body["service"] == "lumina-raytrace-physics"
    assert body["version"] == "3.0.0"
    assert "cook-torrance-ggx" in body["engines"]
    assert "sah-bvh" in body["engines"]


def test_brdf_slice_endpoint_defaults():
    resp = client.post("/api/v1/pbr/brdf-slice", json={})
    assert resp.status_code == 200
    data = resp.json()
    assert len(data["slice"]) == 91
    assert data["energy_conserving"] is True
    assert data["peak_ndf"] > 0.0


def test_brdf_slice_endpoint_custom_gold():
    resp = client.post(
        "/api/v1/pbr/brdf-slice",
        json={
            "roughness": 0.18,
            "metallic": 1.0,
            "ior": 1.5,
            "incident_deg": 45.0,
            "albedo": [1.0, 0.766, 0.336],
            "samples": 61,
        },
    )
    assert resp.status_code == 200
    data = resp.json()
    assert len(data["slice"]) == 61
    assert data["f0_rgb"][0] == 1.0
    assert abs(data["specular_peak_deg"] - 45.0) <= 3.0


def test_brdf_slice_endpoint_rejects_invalid_roughness():
    resp = client.post("/api/v1/pbr/brdf-slice", json={"roughness": 0.0})
    assert resp.status_code == 422


def test_brdf_slice_endpoint_rejects_invalid_ior():
    resp = client.post("/api/v1/pbr/brdf-slice", json={"ior": 0.5})
    assert resp.status_code == 422


def test_dispersion_endpoint_crown_glass():
    resp = client.post(
        "/api/v1/optics/dispersion",
        json={"material": "crown_glass", "incident_deg": 48.0, "prism_apex_deg": 60.0, "samples": 31},
    )
    assert resp.status_code == 200
    data = resp.json()
    assert data["material"] == "crown_glass"
    assert len(data["spectral_samples"]) == 31
    assert data["spectral_samples"][0]["wavelength_nm"] == 400.0
    assert data["spectral_samples"][-1]["wavelength_nm"] == 700.0
    assert data["angular_spread_deg"] > 0.5


def test_dispersion_endpoint_diamond_and_sapphire():
    for mat in ("diamond", "sapphire", "flint_glass", "fused_silica"):
        resp = client.post(
            "/api/v1/optics/dispersion",
            json={"material": mat, "incident_deg": 55.0, "prism_apex_deg": 45.0},
        )
        assert resp.status_code == 200
        assert resp.json()["abbe_number"] > 20.0


def test_dispersion_endpoint_rejects_unknown_material():
    resp = client.post("/api/v1/optics/dispersion", json={"material": "unobtanium"})
    assert resp.status_code == 422


def test_bvh_benchmark_endpoint_1m_triangles():
    resp = client.post(
        "/api/v1/bvh/benchmark",
        json={"triangle_count": 1_000_000, "scene_skew": 0.7, "max_leaf_tris": 4},
    )
    assert resp.status_code == 200
    data = resp.json()
    assert data["optimal_strategy"] == "SAH-BVH"
    assert len(data["strategies"]) == 3
    assert len(data["scaling_curve"]) == 7
    assert len(data["bvh_tree_nodes"]) == 15


def test_bvh_benchmark_endpoint_rejects_out_of_range_tris():
    resp = client.post("/api/v1/bvh/benchmark", json={"triangle_count": 500})
    assert resp.status_code == 422


def test_montecarlo_endpoint_4096_spp():
    resp = client.post(
        "/api/v1/montecarlo/convergence",
        json={"roughness": 0.18, "light_solid_angle_sr": 0.12, "max_spp": 4096, "power_beta": 2.0},
    )
    assert resp.status_code == 200
    data = resp.json()
    assert data["points"][-1]["spp"] == 4096
    assert data["variance_reduction_factor"] > 1.0
    assert -0.52 <= data["empirical_slope_mis"] <= -0.48


def test_montecarlo_endpoint_rejects_invalid_spp():
    resp = client.post("/api/v1/montecarlo/convergence", json={"max_spp": 16})
    assert resp.status_code == 422
