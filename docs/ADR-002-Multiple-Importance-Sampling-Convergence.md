# ADR-002: Veach Multiple Importance Sampling (MIS) Variance & RMSE Convergence

- **Status**: Accepted (v3.0)
- **Date**: 2026-12-04
- **Owners**: Lumina Raytrace PBR Engineering

## Context

Unbiased Monte Carlo path tracing converges asymptotically as $\text{RMSE}(N) = \sigma / \sqrt{N}$ (slope $-0.5$ in log-log space). Cutting visual noise in half requires $4\times$ the samples per pixel (SPP). Reducing the estimator standard deviation $\sigma$ directly determines whether production frames converge at `64–256 SPP` or require `> 4096 SPP`.

Single-strategy sampling fails catastrophically at opposite extremes:
- **Cosine-weighted hemisphere sampling** wastes rays on smooth glossy surfaces illuminated by small area lights ($\Omega \ll 1\text{ sr}$).
- **Area-light solid-angle sampling** explodes in variance when large area lights illuminate mirror-like GGX lobes ($\alpha \to 0$).

## Decision

1. **Veach Two-Strategy MIS Estimator (GGX BRDF + Area Light Solid Angle)**:
   - Combine BRDF sampling PDF $p_{\text{BRDF}}(\omega)$ and Area-Light solid-angle PDF $p_{\text{light}}(\omega)$ using the Veach Power Heuristic:
     $$w_k(\omega) = \frac{p_k(\omega)^\beta}{\sum_j p_j(\omega)^\beta}, \quad \beta \in [1, 2]$$
   - Default to $\beta = 2$ (Power Heuristic), which provably suppresses variance spikes where one PDF vanishes relative to the other while maintaining unbiasedness.

2. **Deterministic Quadrature Variance Evaluation**:
   - Compute exact estimator second moments $\mathbb{E}[(w_k f / p_k)^2]$ over the hemisphere via deterministic 360-node polar quadrature rather than noisy pseudo-random trials.
   - Report Variance Reduction Factor $\text{VRF} = (\sigma_{\text{cosine}} / \sigma_{\text{MIS}})^2$, exact SPP required to cross `target_rmse` (e.g., `0.01` / `40 dB PSNR`), and verified log-log slope across `1 -> 4096 SPP`.

## Consequences

- **Positive**: Users can sweep roughness and light solid angle smoothly without Monte Carlo jitter hiding mathematical trends, observing 5x–50x variance reduction on glossy small-light setups.
- **Verification**: Both pytest and Vitest suites enforce exact `RMSE(4N) == RMSE(N) / 2`, log-log slope within `[-0.51, -0.49]`, and `sigma_mis < sigma_cosine < sigma_uniform`.
