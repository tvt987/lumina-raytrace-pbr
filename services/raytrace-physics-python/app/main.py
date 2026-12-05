"""FastAPI application for Lumina Raytrace PBR & Spectral Optics Studio."""

from __future__ import annotations

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.models import (
    AbsorptionRequest,
    AbsorptionResponse,
    BrdfSliceRequest,
    BrdfSliceResponse,
    BvhBenchmarkRequest,
    BvhBenchmarkResponse,
    DispersionRequest,
    DispersionResponse,
    HealthResponse,
    MonteCarloRequest,
    MonteCarloResponse,
)
from app.physics import (
    evaluate_absorption_spectrum,
    evaluate_brdf_slice,
    evaluate_bvh_benchmark,
    evaluate_dispersion,
    evaluate_montecarlo_convergence,
)

app = FastAPI(
    title="Lumina Raytrace PBR & Spectral Optics API",
    version="3.0.0",
    description=(
        "Physically-Based Path Tracing physics microservice: Cook-Torrance GGX Microfacet BRDF, "
        "Snell/Cauchy Chromatic Dispersion, SAH-BVH Traversal Cost Engine, and Veach MIS Convergence."
    ),
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        "http://localhost:5173",
        "http://127.0.0.1:5173",
        "http://localhost:4173",
        "https://tvt987.github.io",
    ],
    allow_credentials=False,
    allow_methods=["GET", "POST", "OPTIONS"],
    allow_headers=["Content-Type", "Accept"],
)


@app.get("/health", response_model=HealthResponse, tags=["System"])
def health() -> HealthResponse:
    return HealthResponse(
        status="ok",
        service="lumina-raytrace-physics",
        version="3.0.0",
        engines=[
            "cook-torrance-ggx",
            "cauchy-dispersion",
            "beer-lambert-absorption",
            "sah-bvh",
            "veach-mis",
        ],
    )


@app.post("/api/v1/pbr/brdf-slice", response_model=BrdfSliceResponse, tags=["PBR"])
def brdf_slice(request: BrdfSliceRequest) -> BrdfSliceResponse:
    return evaluate_brdf_slice(request)


@app.post("/api/v1/optics/dispersion", response_model=DispersionResponse, tags=["Optics"])
def optics_dispersion(request: DispersionRequest) -> DispersionResponse:
    return evaluate_dispersion(request)


@app.post("/api/v1/optics/absorption", response_model=AbsorptionResponse, tags=["Optics"])
def optics_absorption(request: AbsorptionRequest) -> AbsorptionResponse:
    return evaluate_absorption_spectrum(request)


@app.post("/api/v1/bvh/benchmark", response_model=BvhBenchmarkResponse, tags=["Acceleration"])
def bvh_benchmark(request: BvhBenchmarkRequest) -> BvhBenchmarkResponse:
    return evaluate_bvh_benchmark(request)


@app.post("/api/v1/montecarlo/convergence", response_model=MonteCarloResponse, tags=["Sampling"])
def montecarlo_convergence(request: MonteCarloRequest) -> MonteCarloResponse:
    return evaluate_montecarlo_convergence(request)
