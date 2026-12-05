"""Pydantic v2 schemas for Lumina Raytrace PBR & Spectral Optics API."""

from __future__ import annotations

from typing import Literal
from pydantic import BaseModel, Field


class HealthResponse(BaseModel):
    status: Literal["ok"]
    service: str
    version: str
    engines: list[str]


class BrdfSliceRequest(BaseModel):
    roughness: float = Field(0.28, ge=0.02, le=1.0, description="Perceptual surface roughness")
    metallic: float = Field(0.15, ge=0.0, le=1.0, description="Metallic workflow factor")
    ior: float = Field(1.52, ge=1.0, le=3.0, description="Index of refraction for dielectric F0")
    incident_deg: float = Field(35.0, ge=0.0, le=85.0, description="Incident light polar angle in degrees")
    albedo: tuple[float, float, float] = Field(
        (0.95, 0.72, 0.28),
        description="Linear base albedo RGB in [0, 1]",
    )
    samples: int = Field(91, ge=19, le=361, description="Number of angular view samples across [-88, 88] deg")


class BrdfSamplePoint(BaseModel):
    view_deg: float
    ndotv: float
    ndoth: float
    vdoth: float
    d_ggx: float
    g_smith: float
    fresnel_luma: float
    specular_luma: float
    diffuse_luma: float
    total_brdf: float
    cosine_weighted: float


class BrdfSliceResponse(BaseModel):
    roughness: float
    alpha: float
    metallic: float
    ior: float
    incident_deg: float
    f0_dielectric: float
    f0_rgb: list[float]
    peak_ndf: float
    specular_peak_deg: float
    fresnel_at_incident: float
    fresnel_at_grazing: float
    hemispherical_albedo_est: float
    energy_conserving: bool
    slice: list[BrdfSamplePoint]


OpticalMaterial = Literal[
    "crown_glass",
    "flint_glass",
    "sapphire",
    "diamond",
    "fused_silica",
    "custom",
]


class DispersionRequest(BaseModel):
    material: OpticalMaterial = Field("crown_glass", description="Optical preset or custom Cauchy medium")
    incident_deg: float = Field(48.0, ge=0.0, le=85.0, description="Angle of incidence onto prism face in degrees")
    prism_apex_deg: float = Field(60.0, ge=20.0, le=80.0, description="Triangular prism apex angle in degrees")
    n_medium_outer: float = Field(1.00029, ge=1.0, le=2.0, description="Surrounding medium refractive index")
    samples: int = Field(31, ge=7, le=121, description="Spectral wavelength samples from 400nm to 700nm")
    cauchy_a: float | None = Field(None, ge=1.05, le=3.5, description="Custom Cauchy A coefficient")
    cauchy_b: float | None = Field(None, ge=0.0005, le=0.08, description="Custom Cauchy B coefficient (um^2)")


class SpectralSample(BaseModel):
    wavelength_nm: float
    ior: float
    refracted_deg: float
    exit_deg: float | None
    deviation_deg: float | None
    tir: bool
    fresnel_r: float
    fresnel_t: float
    hex_color: str


class DispersionResponse(BaseModel):
    material: str
    material_label: str
    cauchy_a: float
    cauchy_b: float
    cauchy_c: float
    abbe_number: float
    n_d_587nm: float
    n_f_486nm: float
    n_c_656nm: float
    angular_spread_deg: float
    brewster_angle_deg: float
    critical_angle_deg: float
    tir_count: int
    spectral_samples: list[SpectralSample]


class BvhBenchmarkRequest(BaseModel):
    triangle_count: int = Field(1_000_000, ge=10_000, le=10_000_000, description="Scene triangle budget")
    c_trav: float = Field(1.0, ge=0.2, le=5.0, description="Relative AABB traversal step cost")
    c_isect: float = Field(1.5, ge=0.5, le=8.0, description="Relative ray-triangle intersection cost")
    max_leaf_tris: int = Field(4, ge=1, le=16, description="Maximum triangles per BVH leaf")
    scene_skew: float = Field(0.68, ge=0.0, le=1.0, description="Spatial geometry density skew (0=uniform, 1=highly clustered)")
    ray_coherence: float = Field(0.75, ge=0.2, le=1.0, description="Ray packet coherence factor")


class StrategyMetrics(BaseModel):
    strategy: Literal["brute_force", "median_split", "sah_bvh"]
    ray_box_tests: float
    ray_tri_tests: float
    total_cost_units: float
    mrays_per_sec: float
    speedup_vs_bruteforce: float
    tree_depth: int
    node_count: int
    memory_mb: float


class BvhScalingPoint(BaseModel):
    triangle_count: int
    brute_force_cost: float
    median_split_cost: float
    sah_bvh_cost: float
    brute_force_mrays: float
    median_split_mrays: float
    sah_bvh_mrays: float
    sah_ray_box_tests: float
    sah_ray_tri_tests: float


class BvhTreeNode(BaseModel):
    id: str
    depth: int
    min_bound: list[float]
    max_bound: list[float]
    tri_count: int
    sah_cost: float
    is_leaf: bool


class BvhBenchmarkResponse(BaseModel):
    triangle_count: int
    optimal_strategy: Literal["SAH-BVH"]
    sah_vs_median_speedup: float
    sah_vs_bruteforce_speedup: float
    strategies: list[StrategyMetrics]
    scaling_curve: list[BvhScalingPoint]
    bvh_tree_nodes: list[BvhTreeNode]


class MonteCarloRequest(BaseModel):
    roughness: float = Field(0.22, ge=0.04, le=1.0, description="Surface roughness controlling specular lobe sharpness")
    light_solid_angle_sr: float = Field(0.18, ge=0.01, le=2.0, description="Area light subtended solid angle in steradians")
    max_spp: int = Field(4096, ge=64, le=4096, description="Maximum samples per pixel")
    power_beta: float = Field(2.0, ge=1.0, le=2.0, description="Veach MIS exponent (1=Balance, 2=Power heuristic)")
    target_rmse: float = Field(0.01, ge=0.001, le=0.1, description="Target RMSE threshold for SPP savings readout")


class ConvergencePoint(BaseModel):
    spp: int
    rmse_uniform: float
    rmse_cosine: float
    rmse_mis: float
    psnr_cosine_db: float
    psnr_mis_db: float


class MonteCarloResponse(BaseModel):
    roughness: float
    light_solid_angle_sr: float
    power_beta: float
    ground_truth_radiance: float
    sigma_uniform: float
    sigma_cosine: float
    sigma_mis: float
    variance_reduction_factor: float
    spp_for_target_cosine: int
    spp_for_target_mis: int
    empirical_slope_mis: float
    points: list[ConvergencePoint]


class AbsorptionRequest(BaseModel):
    material: OpticalMaterial = Field("crown_glass", description="Optical glass or crystal medium")
    path_length_mm: float = Field(25.0, ge=0.0, le=500.0, description="Optical path length inside medium in millimeters")
    samples: int = Field(31, ge=7, le=121, description="Spectral wavelength samples from 400nm to 700nm")
    sigma_scale: float = Field(1.0, ge=0.1, le=20.0, description="Absorption concentration multiplier")


class AbsorptionSample(BaseModel):
    wavelength_nm: float
    sigma_a_per_m: float
    transmittance: float
    optical_density: float
    hex_color: str


class AbsorptionResponse(BaseModel):
    material: str
    material_label: str
    path_length_mm: float
    sigma_scale: float
    rgb_transmittance: list[float]
    mean_transmittance: float
    transmittance_550nm: float
    optical_density_550nm: float
    samples: list[AbsorptionSample]
