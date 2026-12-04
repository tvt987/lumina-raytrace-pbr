# Lumina Raytrace PBR v3.0

**Physically-Based Path Tracing, SAH-BVH Acceleration Tree & Spectral Optics Studio**

- **Live Web Application**: https://tvt987.github.io/lumina-raytrace-pbr/
- **Repository**: https://github.com/tvt987/lumina-raytrace-pbr
- **Stack**: Python 3.12 FastAPI + Pydantic v2 | React 18 + TypeScript + Vite + Three.js | OpenAPI 3.1 | Docker Compose

---

## Architecture Overview

Lumina Raytrace PBR v3.0 pairs a deterministic Python 3.12 rendering physics microservice with a 1:1 TypeScript optical twin and interactive Three.js darkroom lookdev stage.

```text
lumina-raytrace-pbr/
├── services/raytrace-physics-python/   # FastAPI 3.12 physics microservice + 56 pytest tests
│   ├── app/
│   │   ├── main.py                     # /health + 4 physics REST endpoints
│   │   ├── models.py                   # Pydantic v2 strict validation schemas
│   │   └── physics.py                  # GGX BRDF, Cauchy Dispersion, SAH-BVH, Veach MIS
│   ├── tests/                          # Unit + FastAPI TestClient integration tests
│   ├── Dockerfile                      # Hardened non-root Python 3.12-slim container
│   └── requirements.txt
├── web/lumina-optics/                  # React 18 + TS + Vite + Three.js studio + 48 Vitest tests
│   ├── src/
│   │   ├── engine/opticsTwin.ts        # Exact TS optics parity twin
│   │   ├── engine/shaderExport.ts      # Live GLSL 450, WebGPU WGSL & OpenUSD MaterialX exporter
│   │   ├── components/ThreePbrStage.tsx# Interactive 3D PBR stage, SAH-BVH wireframes & spectral rays
│   │   └── i18n/translations.ts        # Full EN / VI bilingual optical terminology
│   └── index.html                      # Strict OWASP Content-Security-Policy header
├── openapi/openapi.yaml                # OpenAPI 3.1.0 specification
├── docs/                               # Architecture Decision Records (ADR-001, ADR-002)
├── docker-compose.yml                  # Full-stack local orchestration
└── .github/workflows/ci-and-deploy.yml # Automated pytest + Vitest + GitHub Pages deploy
```

---

## Implemented Rendering & Optics Physics

1. **Cook-Torrance GGX Microfacet BRDF** (`/api/v1/pbr/brdf-slice`):
   - Trowbridge-Reitz Normal Distribution $D_{\text{GGX}}(N \cdot H)$ with perceptual $\alpha = \text{roughness}^2$
   - Exact separable Smith Geometry masking-shadowing $G(v, l) = G_1(N \cdot V) G_1(N \cdot L)$
   - Schlick Fresnel $F(V \cdot H)$ with dielectric $F_0 = ((n - 1)/(n + 1))^2$ and metalness albedo interpolation
   - 32x32 hemispherical directional albedo quadrature verifying energy conservation ($\le 1.0$)

2. **Snell's Law Refraction & Cauchy Chromatic Dispersion** (`/api/v1/optics/dispersion`):
   - Real Cauchy glass/crystal presets across `400nm–700nm`: BK7 Crown Glass, SF11 Dense Flint, Sapphire ($\text{Al}_2\text{O}_3$), Diamond ($\text{C}$), and Fused Silica ($\text{SiO}_2$)
   - Exact unpolarized dielectric Fresnel ($R_s, R_p$), Abbe number $V_d$, Brewster angle, Critical TIR angle, and triangular prism deviation spread

3. **SAH-BVH Acceleration Tree Engine** (`/api/v1/bvh/benchmark`):
   - Surface Area Heuristic traversal cost comparison: Brute-Force `O(N)` vs Median-Split BVH vs Binned SAH-BVH from `10K` to `10M` triangles
   - Ray-box and ray-triangle intersection budgets, simulated Mrays/sec throughput, tree depth, 32-byte node RAM footprint, and deterministic 3D nested AABB wireframe generation

4. **Monte Carlo Variance / Veach MIS Convergence** (`/api/v1/montecarlo/convergence`):
   - Exact 1-sample standard deviation via hemispherical quadrature for Uniform, Cosine-Weighted, and Veach Power Heuristic MIS ($\beta \in [1, 2]$)
   - Log-log RMSE and PSNR curves across `1 -> 4096 SPP`, empirical `-0.50` slope verification, Variance Reduction Factor (VRF), and SPP savings for `40 dB PSNR`

---

## Interactive Workbench Tabs

- `01 // 3D PBR MATERIAL & BVH STAGE`: Real-time Three.js `MeshPhysicalMaterial` specimen (`Calibration Orb`, `Optical Prism`, `Curvature Knot`) with PMREM darkroom softbox reflections, toggleable glowing SAH-BVH AABB wireframe tree, Snell/Cauchy 3D spectral rays, and `STUDIO / BVH TREE / PRISM` camera presets (with automatic SVG optical fallback).
- `02 // COOK-TORRANCE GGX BRDF & SPECTRAL PRISM`: SVG Polar GGX specular lobe, angular BRDF/Fresnel breakdown, and interactive `400nm–700nm` triangular prism dispersion diagram.
- `03 // SAH-BVH 10M-TRIANGLE TRAVERSAL BENCH`: Log-log traversal cost scaling (`10K -> 10M` triangles) paired with the `1 -> 4096 SPP` Monte Carlo MIS RMSE convergence lab.
- `04 // GLSL / WGSL SHADER & USD MATERIALX EXPORT`: Live shader & OpenUSD `.usda` generator synchronized with active material sliders, one-click copy and file download.

---

## Local Development & Verification

### Backend (Python 3.12 FastAPI)
```bash
cd services/raytrace-physics-python
pip install -r requirements.txt
PYTHONPATH=. pytest -v
uvicorn app.main:app --reload --port 8000
```

### Frontend (React 18 + Vite + Three.js)
```bash
cd web/lumina-optics
npm ci
npm test
npm run build
npm run dev
```

### Docker Compose
```bash
docker compose up --build
```
