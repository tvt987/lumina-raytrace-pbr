# 04 // Kỹ Năng Kỹ Thuật Đã Dùng (Engineering Skills Matrix)

> **Solution Architect & Principal Graphics/Systems Competency Matrix (VI / EN)** — Bản đồ năng lực kỹ thuật thực tế được chứng minh trực tiếp qua mã nguồn, công thức vật lý, kiến trúc hiệu năng và quy trình kiểm chứng tự động của `lumina-raytrace-pbr`.

---

## 1. Kiến Trúc Hệ Thống & Thiết Kế Phần Mềm (System Architecture & Design Patterns)

| Năng Lực (Competency) | Minh Chứng Thực Tế Trong Mã Nguồn (Concrete Implementation Evidence) | Tầm Kiến Trúc (Architect Level) |
| :--- | :--- | :--- |
| **Deterministic Dual-Twin Architecture** | Triển khai đồng nhất 1:1 giữa Python 3.12 (`app/physics.py`) và TypeScript (`src/engine/opticsTwin.ts`), khóa sai số tuyệt đối qua `tests/golden_vectors.json` giúp ứng dụng chạy mượt cả offline/GitHub Pages lẫn API doanh nghiệp. | Solution Architect |
| **API-First Contract Design** | Đặc tả đầy đủ `openapi/openapi.yaml` chuẩn OpenAPI 3.1.0 kết hợp Pydantic v2 strict validation (`ge/le/Literal`) trên 6 endpoint RESTful. | Senior / Architect |
| **Pure Functional State Machine** | Tách biệt hoàn toàn logic đạo diễn hoạt cảnh 4 pha (`src/engines/opticsActivityDirector.ts`) và quy tắc vòng lặp/phím tắt (`src/utils/studioMotion.ts`) thành hàm thuần bất biến (immutable pure functions) dễ kiểm thử đơn vị ở môi trường Node không cần DOM. | Principal Engineer |
| **Architecture Decision Records (ADRs)** | Ghi chép chuẩn hóa quyết định kiến trúc, hệ quả đánh đổi (trade-off Kulla-Conty single-scatter vs multiscatter, Veach beta=2 vs beta=1) tại `docs/ADR-001` và `docs/ADR-002`. | Solution Architect |
| **Zero-XSS React Component Engineering** | Xây dựng trình đọc tài liệu Markdown thuần JSX (`ProjectDocsDrawer.tsx`) dùng React Portal, tách chunk lười `React.lazy`, không phụ thuộc thư viện phân tích ngoài và không dùng `dangerouslySetInnerHTML`. | Senior Frontend Architect |

---

## 2. Toán Học Đồ Họa, Vật Lý Quang Học & Shader (3D Graphics, Optics & Math)

| Lĩnh Vực (Domain) | Kỹ Thuật & Công Thức Đã Triển Khai (Implemented Techniques) | Tệp Chứng Minh (Source Proof) |
| :--- | :--- | :--- |
| **Microfacet PBR Reflectance** | Trowbridge-Reitz GGX NDF `D_GGX(N.H)` với ánh xạ độ nhám nhận thức `alpha = r^2`, hàm che khuất Smith tách biến `G_1(v) * G_1(l)`, Schlick Fresnel từ chiết suất `F0 = ((n-1)/(n+1))^2`, và cầu phương bán cầu `32x32` kiểm chứng bảo toàn năng lượng. | `app/physics.py`, `opticsTwin.ts`, `opticalShaders.ts` |
| **Multiscatter Compensation** | Ước lượng bù năng lượng đa tán xạ Kulla-Conty (`ggxMultiscatterCompensation`) đối chiếu trực tiếp trong shader đơn lượt `OpticalBrdfWipeGLSL` và bảng so sánh 3 vật liệu. | `opticsTwin.ts`, `opticalShaders.ts`, `DeepWorkbench.tsx` |
| **Spectral Optics & Media Transport** | Khúc xạ định luật Snell, tán sắc 3 hệ số Cauchy (`400nm - 700nm`), chỉ số Abbe `Vd`, góc Brewster, phản xạ toàn phần TIR, Fresnel không phân cực chính xác (`R_s, R_p`), và hấp thụ phổ Beer-Lambert (`UV Urbach + IR phonon + Gaussian band`). | `app/physics.py`, `opticsTwin.ts`, `opticalBenchScene.ts` |
| **Spatial Acceleration (SAH-BVH)** | Mô hình chi phí Surface Area Heuristic phân thùng so sánh `Brute-Force O(N)` vs `Median-Split` vs `SAH-BVH` từ `10K` đến `10M` tam giác; xây dựng cây AABB 3D phân tầng và dự báo băng thông `Mrays/s` + bộ nhớ 32 byte/node. | `app/physics.py`, `opticsTwin.ts`, `BvhMonteCarloTab.tsx` |
| **Monte Carlo Variance Reduction** | Mô phỏng phương sai Veach Multiple Importance Sampling (`Power Heuristic beta=2.0`) kết hợp GGX BRDF PDF và Area-Light Solid Angle PDF bằng cầu phương cực 360 nút tất định, kiểm chứng độ dốc `-0.50` và `VRF`. | `app/physics.py`, `opticsTwin.ts`, `ADR-002` |
| **Custom GLSL & Procedural Generation** | Viết 5 shader GLSL tùy biến (single-pass screen wipe không dùng FBO, caustic cộng tính, volumetric beams gộp 1 draw call), sinh `26` `DataTexture` PBR thủ tục bằng nhiễu tuần hoàn và 2 dàn đèn `PMREMGenerator` nội bộ. | `opticalShaders.ts`, `proceduralPbrFoundry.ts`, `proceduralPmrem.ts` |
| **Articulated 3D Optomechanics** | Dựng mô hình phân cấp khớp cơ giới Zeiss gồm Goniometer bánh răng vi cấp 24 răng (`InstancedMesh`), cánh tay căn chỉnh 3 trục (`armYawGroup`, `armLowerGroup`, `armElbowGroup`, `armWristGroup`), tháp tách tia tinh thể và xe trượt cảm biến phổ tuyến tính giảm chấn mũ (`dampValue`). | `livingOpticsActors.ts` |
| **Cross-Pipeline Shader Codegen** | Bộ sinh mã tự động đồng bộ thông số thực sang 3 chuẩn đồ họa công nghiệp: **GLSL 450**, **WebGPU WGSL**, và **OpenUSD MaterialX (`.usda`)**. | `shaderExport.ts` |

---

## 3. Kỹ Thuật Hiệu Năng & Tối Ưu Thời Gian Thực (Performance Engineering)

- **Zero-Allocation Hot Loop**: Khởi tạo sẵn `StageScratchPool` (`Vector3`, `Vector2`, `Matrix4`, `Color`, `Raycaster`) và bộ nhớ màu tạm trong vòng lặp `requestAnimationFrame` để tránh GC pauses.
- **Draw-Call Consolidation**: Gộp toàn bộ ống tia Xenon, tia phản xạ Fresnel và 7 tia tán sắc Cauchy qua lăng kính thành **1 `BufferGeometry` / 1 draw call duy nhất** (`buildMergedOpticalBeams`).
- **0 PointLights & Adaptive Render Tiers**: Dùng 1 `DirectionalLight` đổ bóng + `Rim` + `HemisphereLight` + PMREM IBL; tự động chuyển đổi giữa `high-gpu` (`2048px` PCFSoft, adaptive `hwDprScale`) và `balanced-swiftshader` (`512px` static shadow, WebGL2 `fenceSync`, `145ms` yield) để đạt trải nghiệm mượt trên mọi cấu hình phần cứng.
- **Lifecycle-Driven 0% GPU Idle**: Tự động ngừng render nền thông qua `visibilitychange`, `IntersectionObserver`, scroll-burst throttling (`220ms`), nút Pause và bus sự kiện `tvt:pause-bg-webgl` khi mở hộp thoại/tài liệu.
- **Zero React Re-renders in `rAF`**: Tách hoàn toàn cập nhật FPS HUD và chiếu tọa độ ghim 3D (`projectWorldToViewport`) sang mutation trực tiếp trên DOM refs (`translate3d`), giữ CPU chính rảnh cho tương tác người dùng.
- **Deterministic Bundle Splitting**: Phân tách chunk tường minh trong `vite.config.ts` (`react`, `three`, `graphics-aaa`, `workbench-deep`, cộng thêm lazy chunk `ProjectDocsDrawer`) kèm chuẩn hóa dấu gạch chéo Windows (`split("\\").join("/")`).

---

## 4. Kiểm Thử Tự Động, Bảo Mật & DevOps CI/CD (Testing, Security & CI/CD Rigor)

| Hạng Mục (Category) | Tiêu Chuẩn Thực Thi (Executed Standards) | Minh Chứng (Artifacts) |
| :--- | :--- | :--- |
| **Backend Unit & API Testing** | `64` hàm kiểm thử `pytest` xác minh bất biến vật lý (tính đối xứng Smith G, bảo toàn năng lượng `<= 1.0`, góc lệch Cauchy, `RMSE(4N) == RMSE(N)/2`, slope `[-0.51, -0.49]`), kiểm tra lỗi 422 Pydantic và tích hợp `TestClient`. | `services/raytrace-physics-python/tests/` |
| **Frontend Unit & Golden Parity** | `111+` ca kiểm thử `Vitest` bao phủ `opticsTwin`, `goldenVectors` (so khớp Python/TS), `opticsActivityDirector`, `studioMotion`, `shaderExport`, hợp đồng 5 shader GLSL, kiểm tra `vite.config.ts` và kiểm tra tính toàn vẹn bộ 4 tài liệu kỹ thuật (`projectDocs.test.ts`). | `web/lumina-optics/src/**/__tests__/` |
| **Automated Visual & Overflow QA** | Kiểm chứng trình duyệt thật bằng Chromium Playwright ở cả Desktop (`1440x900`) và Mobile (`390x844`), đo `0px` tràn ngang (`scrollWidth - clientWidth == 0`), `0` lỗi console/pageerror và xác minh tương tác mở/chuyển 4 tab tài liệu. | `qa_docs.py` + ảnh nghiệm thu |
| **Security & Hardening** | Áp dụng Strict OWASP CSP (`script-src 'self'`, `object-src 'none'`), không `eval`, không `dangerouslySetInnerHTML`, Docker non-root user `lumina` có `HEALTHCHECK`, và CORS allowlist tường minh. | `index.html`, `Dockerfile`, `app/main.py` |
| **CI/CD Pipeline** | GitHub Actions (`.github/workflows/ci-and-deploy.yml`) chạy song song `backend-tests` (Python 3.12 pytest) và `frontend-test-and-build` (Node 22 Vitest + `tsc --noEmit` + Vite build), chỉ tự động triển khai GitHub Pages khi cả hai cổng kiểm định đều xanh 100%. | `.github/workflows/ci-and-deploy.yml` |

---

## 5. Tóm Tắt Chân Dung Kỹ Sư (Engineering Profile Summary)

Dự án **Lumina Raytrace PBR v3.0** thể hiện khả năng làm chủ trọn vẹn chuỗi kỹ thuật **Full-Stack + Graphics Systems + Applied Mathematics**: từ việc mô hình hóa phương trình vận chuyển bức xạ quang học chính xác bằng Python/TypeScript, viết custom GLSL shaders & động cơ WebGL2 chịu tải ổn định trên cả phần cứng yếu, đến kiểm thử khóa đồng nhất liên ngôn ngữ (Golden Vectors), bảo mật OWASP và triển khai CI/CD tự động không lỗi hồi quy.
