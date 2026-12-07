# 01 // Tổng Quan Dự Án — Lumina Raytrace PBR v3.0 (Project Overview)

> **Bilingual Engineering Dossier (VI / EN)** — Zeiss Darkroom Optical Bench, Cook-Torrance GGX Microfacet BRDF, Snell/Cauchy Chromatic Dispersion, Beer-Lambert Absorption, Binned SAH-BVH Acceleration & Veach MIS Path-Tracing Studio.

---

## 1. Bài Toán Thực Tế Trong Đồ Họa & Quang Học (Real-World Domain Problem)

### Tiếng Việt
Trong các dây chuyền sản xuất đồ họa điện ảnh (VFX Lookdev), thiết kế hệ thống quang học CAD (Optical CAD), và kỹ thuật trình kết xuất thời gian thực (Real-Time Rendering / Path Tracing), kỹ sư thường đối mặt đồng thời với **4 nút thắt toán học và hiệu năng cốt lõi**:

1. **Sai lệch bảo toàn năng lượng vật liệu (Energy Conservation Breakdown)**: Các mô hình phản xạ cổ điển như Blinn-Phong không bảo toàn năng lượng ở góc nhìn lướt (grazing angles) và thiếu đuôi phản xạ dài (specular tails) đặc trưng của kim loại thực hoặc thủy tinh quang học.
2. **Tách rời giữa vật lý tán sắc và suy hao quang học**: Các công cụ lookdev thông thường ít mô phỏng đồng thời khúc xạ theo định luật Snell, tán sắc sắc sai Cauchy trên dải phổ khả kiến `400nm - 700nm`, góc phản xạ toàn phần (TIR) và suy hao truyền qua Beer-Lambert theo quang trình thực tế (`5mm - 250mm`).
3. **Sụp đổ hiệu năng dò tia trên cảnh hàng triệu tam giác**: Phép kiểm tra cắt tia vét cạn `O(N)` giảm xuống dưới `0.001 Mrays/s` khi vượt `100K` tam giác; trong khi cây BVH chia trung vị (Median-Split) bị phình thể tích bao (AABB overlap) nghiêm trọng khi cảnh có độ lệch phân bố mật độ hình học cao (`scene_skew -> 1.0`).
4. **Nhiễu phương sai Monte Carlo chi phí cao**: Đường cong hội tụ sai số chuẩn hóa có độ dốc lý thuyết `-0.5` theo log-log (`RMSE(N) = sigma / sqrt(N)`). Để giảm một nửa nhiễu hình ảnh cần tăng gấp `4x` số mẫu trên mỗi điểm ảnh (SPP). Nếu không áp dụng lấy mẫu đa trọng số **Veach Multiple Importance Sampling (MIS)**, chi phí tính toán render tăng gấp `5x - 50x`.

### English
Modern VFX Lookdev pipelines, optical CAD calibration benches, and physically-based path tracers face four coupled engineering bottlenecks:

1. **BRDF Energy-Conservation Failure**: Legacy reflectance models violate energy conservation at grazing angles and miss the realistic microfacet highlight tails of metals and optical dielectrics.
2. **Disconnected Spectral Optics & Media Absorption**: Standard PBR viewers rarely couple wavelength-dependent Cauchy chromatic dispersion (`400nm - 700nm`), exact unpolarized dielectric Fresnel reflectance (`R_s, R_p`), Total Internal Reflection (TIR), and Beer-Lambert optical path attenuation (`5mm - 250mm`).
3. **Spatial Acceleration Collapse at Scale**: Naive `O(N)` intersection collapses on multi-million triangle meshes, while Median-Split BVH degrades sharply on spatially skewed geometry (`scene_skew -> 1.0`).
4. **Monte Carlo Variance Overhead**: Because unbiased path tracing converges at `O(1 / sqrt(N))`, halving RMSE requires `4x` SPP. Without **Veach Power Heuristic MIS** (`beta = 2.0`), smooth glossy materials lit by compact area lights suffer severe variance spikes.

---

## 2. Mục Tiêu Hệ Thống & Kiến Trúc Song Sinh Tất Định (System Goals & Deterministic Dual-Twin)

**Lumina Raytrace PBR v3.0** giải quyết đồng bộ cả 4 bài toán bằng kiến trúc **Deterministic Dual-Twin**:

- **Backend Microservice (`services/raytrace-physics-python/`)**: Dịch vụ vật lý Python 3.12 + FastAPI + Pydantic v2 cung cấp `6` REST endpoints chuẩn OpenAPI 3.1.0 và được đóng gói container phi-root (`USER lumina`).
- **Frontend Optical Twin (`web/lumina-optics/src/engine/opticsTwin.ts`)**: Bản sao toán học TypeScript 1:1 cho phép mô phỏng thời gian thực `0ms` độ trễ ngay trên trình duyệt tĩnh (GitHub Pages), đồng bộ chặt chẽ với Backend thông qua bộ kiểm thử **Golden Vectors** (`tests/golden_vectors.json`).
- **Zeiss Darkroom 3D Studio (`web/lumina-optics/src/graphics/`)**: Bàn quang học 3D chuẩn lỗ ren M6 dựng bằng Three.js + `5` shader GLSL tùy biến + `26` bản đồ texture PBR sinh thủ tục hoàn toàn trong bộ nhớ (không phụ thuộc tài nguyên mạng ngoài).

---

## 3. Các Năng Lực Chủ Lực (Flagship Capabilities)

| Mô-đun (Module) | Phạm Vi Vật Lý & Kỹ Thuật (Physics & Engineering Scope) | Tệp Mã Nguồn Chính (Source Files) |
| :--- | :--- | :--- |
| **Zeiss 3D Optical Bench** | 4 mẫu vật hiệu chuẩn (`Prism`, `Gold Knot`, `Titanium Ring`, `ColorChecker 24-patch`), thanh gạt đơn lượt không dùng FBO (`Single-Scatter GGX` vs `MIS Multi-Bounce`), bản đồ nhiệt BVH, và đầu dò BRDF điểm ảnh trực tiếp bằng Raycaster. | `OpticalStudioStage.tsx`, `opticalBenchScene.ts`, `opticalShaders.ts` |
| **Living Optics Lab (4 Phases)** | Đạo diễn hoạt cảnh quang học 4 pha tất định với Goniometer xoay cơ giới, cánh tay vi cấp đồng thau 3 trục, tháp tách tia tinh thể, chùm 5 dải cầu vồng quang phổ và xe trượt cảm biến quang phổ dọc ray tuyến tính. | `opticsActivityDirector.ts`, `livingOpticsActors.ts` |
| **Cook-Torrance GGX & Prism Lab** | Đồ thị thùy phản xạ cực GGX, lát cắt góc `[-88, +88]` độ, tích phân bảo toàn năng lượng bán cầu `32x32`, tán sắc Cauchy 5 môi trường quang học (`BK7`, `SF11`, `Sapphire`, `Diamond`, `Fused Silica`) và đường cong truyền qua Beer-Lambert. | `BrdfPrismTab.tsx`, `opticsTwin.ts`, `app/physics.py` |
| **SAH-BVH & Veach MIS Bench** | So sánh `Brute-Force O(N)` vs `Median-Split BVH` vs `Binned SAH-BVH` từ `10K` đến `10M` tam giác; hiển thị cây AABB 3D; mô phỏng hội tụ RMSE/PSNR (`1 -> 4096 SPP`) bằng cầu phương 360 nút tất định. | `BvhMonteCarloTab.tsx`, `ADR-001`, `ADR-002` |
| **3-Material Comparator** | Đối chiếu trực tiếp 3 cấu hình vật liệu cạnh nhau theo `F0`, `alpha`, đỉnh `D_GGX`, số `Abbe Vd`, truyền qua `T(550nm)`, albedo bán cầu và hệ số bù đa tán xạ Kulla-Conty. | `DeepWorkbench.tsx` |
| **Production Shader & A4 PDF Export** | Xuất trực tiếp mã sản xuất **GLSL 450**, **WebGPU WGSL**, và **OpenUSD MaterialX (`.usda`)** kèm thông số hiệu chuẩn JSON và bố cục in hồ sơ kỹ thuật A4 PDF (`@media print`). | `ShaderExportTab.tsx`, `shaderExport.ts` |

---

## 4. Hệ Thiết Bị Quang Cơ Cơ Giới 3D — Living Optics Robotics (Non-Human Interactive Instruments)

Trong cảnh 3D bàn quang học (`src/graphics/livingOpticsActors.ts`), hệ thống vận hành một vòng thí nghiệm quang cơ Zeiss hoàn toàn tự động hóa với **0 PointLights** và **0 cấp phát bộ nhớ trên từng khung hình**:

- **Motorized Rotary Goniometer & Articulated Micrometer Alignment Arm (Goniometer Xoay Cơ Giới & Cánh Tay Vi Cấp 3 Trục)**: Vòng bánh răng đồng thau 24 răng (`InstancedMesh`) kết hợp mô-tơ bước trục vít (NEMA-23 worm-gear drive) bao quanh đế lăng kính BK7 và cánh tay căn chỉnh vi cấp bằng đồng thau / nhôm đen anod hóa 3 trục khớp động, tự động xoay chỉ mục lăng kính và đồng bộ góc tách tia theo cả góc tia tới (`incidentDeg`) lẫn 4 pha thí nghiệm.
- **Rail-Mounted Spectral Photometer Detector Carriage (Xe Trượt Cảm Biến Quang Phổ Dọc Ray Tuyến Tính)**: Thanh ray dẫn hướng kép bằng titan phay kèm trục vít me đồng thau quay liên tục đặt dọc mặt phẳng ló của quạt tán sắc 7 dải Cauchy và 5 dải cầu vồng laser; xe trượt cảm biến tự động quét cắt từng dải bước sóng kèm mảng đèn LED khóa bước sóng (`675nm - 415nm` và `660nm - 425nm`) phát sáng thời gian thực.
- **Foreground Dispersion Laser & Motorized Crystal Beam Splitter**: Nguồn laser chuẩn trực vỏ nhôm phay có cánh tản nhiệt bắn chùm tia ruby/trắng mang 3 xung photon trượt liên tục vào tháp tách tia lăng kính tinh thể cơ giới.
- **Benchtop Spectral Telemetry Console & Coherence Rings**: Cụm thiết bị phân tích phổ để bàn hiển thị 5 thanh phổ trực tiếp, vương miện khóa đồng bộ màu ngọc lục bảo (`detectorCrownGroup`) và cụm vòng tụ quang khúc xạ (`causticFocalGroup`) áp sát mặt bàn M6.

---

## 5. Giá Trị Kinh Doanh & Hiệu Quả Kỹ Thuật (Business & Engineering ROI)

| Tiêu Chí (Dimension) | Giá Trị Thực Tế (Quantifiable Impact) |
| :--- | :--- |
| **Tốc độ dò tia SAH-BVH** | Đạt mức tăng tốc `1.8x - 3.2x` so với Median-Split BVH trên cảnh lệch mật độ (`scene_skew >= 0.7`) và `> 10,000x` so với vét cạn `O(N)` ở mốc `1,000,000` tam giác. |
| **Tiết kiệm chi phí render MIS** | Giảm phương sai `5x - 50x` (VRF) trên vật liệu bóng mịn dùng đèn diện nhỏ, rút ngắn mạnh số SPP cần để đạt chuẩn `40 dB PSNR` (`RMSE <= 0.01`). |
| **Rút ngắn chu kỳ Lookdev sang Production** | Kỹ sư hiệu chỉnh vật liệu trực quan và xuất thẳng shader **GLSL 450 / WGSL / OpenUSD `.usda`** đồng nhất công thức toán học mà không cần dịch tay lại giữa công cụ thiết kế và engine. |
| **Độ tin cậy kiểm chứng chéo** | Khóa đồng nhất số học giữa Python 3.12 (`64` hàm pytest) và TypeScript (`111+` ca Vitest) bằng tệp `tests/golden_vectors.json`, đảm bảo `0` sai lệch giữa môi trường server và bản web tĩnh. |
| **Triển khai nhẹ & an toàn** | `0` dependency bản đồ texture ngoài, chính sách bảo mật OWASP CSP chặt chẽ (`script-src 'self'`, `object-src 'none'`), vận hành mượt trên cả GPU rời lẫn SwiftShader phần mềm. |
