# 03 // Công Nghệ Bên Trong & Kiến Trúc Hệ Thống (Tech Stack & Architecture)

> **Architectural Deep-Dive (VI / EN)** — Chi tiết phiên bản công nghệ thực tế, kiến trúc phân tách mô-đun, hệ 5 shader GLSL đơn lượt, động cơ vật lý song sinh Python/TypeScript, chiến lược 60 FPS chống lag SwiftShader (0 PointLights) và bảo mật OWASP Strict CSP.

---

## 1. Bảng Công Nghệ Thực Tế (Verified Stack & Exact Versions)

### Frontend Studio (`web/lumina-optics/package.json`)
| Thành Phần (Component) | Gói / Công Nghệ (Package) | Phiên Bản Thực Tế | Vai Trò Trong Dự Án |
| :--- | :--- | :--- | :--- |
| UI Framework | `react`, `react-dom` | `^18.3.1` | Giao diện điều khiển phản ứng, lazy chunking (`React.lazy` + `Suspense`), portal modal không phụ thuộc thư viện UI ngoài. |
| 3D / WebGL Engine | `three` | `^0.170.0` | Dựng bàn quang học Zeiss M6, 5 custom `ShaderMaterial`, 26 `DataTexture` thủ tục, PMREM IBL và Living Optics 3D Actors. |
| Language & Types | `typescript`, `@types/three` | `^5.6.3` / `^0.170.0` | Chế độ `strict: true`, `noUnusedLocals: true`, `noUnusedParameters: true`, kiểm kiểu toàn trình trước build (`tsc --noEmit`). |
| Build Bundler | `vite`, `@vitejs/plugin-react` | `^5.4.11` / `^4.3.4` | Chia chunk thủ công chuẩn hóa đường dẫn Windows (`manualChunks`), `base: "./"`, đóng gói ES2022 không sourcemap production. |
| Unit Test Runner | `vitest` | `^2.1.8` | Chạy bộ kiểm thử đơn vị + đối chiếu Golden Vectors (`111+` ca kiểm thử chạy trong ~2.3s). |

### Backend Physics Microservice (`services/raytrace-physics-python/requirements.txt`)
| Thành Phần (Component) | Gói / Công Nghệ (Package) | Phiên Bản Thực Tế | Vai Trò Trong Dự Án |
| :--- | :--- | :--- | :--- |
| API Framework | `fastapi` | `0.115.6` | Phục vụ `/health` và 5 POST physics endpoints chuẩn OpenAPI 3.1.0 với cấu hình CORS nghiêm ngặt. |
| ASGI Server | `uvicorn[standard]` | `0.32.1` | Máy chủ bất đồng bộ chạy trên cổng `8000` trong container Docker. |
| Schema Validation | `pydantic` | `2.10.3` | Kiểm tra biên chặt chẽ (`ge`, `le`, `Literal`) cho mọi tham số BRDF, Cauchy, Beer-Lambert, SAH-BVH và MIS. |
| Testing & HTTP Client | `pytest`, `httpx` | `8.3.4` / `0.28.1` | `64` hàm kiểm thử vật lý, tích hợp FastAPI TestClient và đối chiếu `tests/golden_vectors.json`. |
| Runtime & Packaging | `python:3.12-slim`, Docker Compose | Python `3.12` | Container phi-root (`USER lumina`), có sẵn `HEALTHCHECK` thăm dò `/health` mỗi `30s`. |

---

## 2. Kiến Trúc Tổng Thể & Phân Tách Mô-đun (Modular Architecture)

```text
lumina-raytrace-pbr/
├── services/raytrace-physics-python/        # Python 3.12 FastAPI Physics Microservice
│   ├── app/main.py                          # /health + 5 REST endpoints + CORSMiddleware
│   ├── app/models.py                        # Pydantic v2 strict domain schemas
│   ├── app/physics.py                       # GGX BRDF, Cauchy, Beer-Lambert, SAH-BVH, Veach MIS
│   ├── tests/                               # 64 pytest test functions (physics, API, golden vectors)
│   └── Dockerfile                           # Hardened non-root python:3.12-slim + HEALTHCHECK
├── web/lumina-optics/                       # React 18 + TS + Three.js Zeiss Darkroom Studio
│   ├── index.html                           # Strict OWASP CSP meta header
│   ├── vite.config.ts                       # manualChunks (react, three, graphics-aaa, workbench-deep)
│   ├── docs/                                # 4 standalone bilingual engineering docs (bundled via ?raw)
│   └── src/
│       ├── engine/opticsTwin.ts             # 1:1 TypeScript parity twin of app/physics.py
│       ├── engine/shaderExport.ts           # GLSL 450, WebGPU WGSL, OpenUSD MaterialX (.usda)
│       ├── engines/opticsActivityDirector.ts# 4-phase deterministic Living Optics state machine
│       ├── graphics/studioStageRuntime.ts   # Adaptive GPU/SwiftShader runtime, FenceSync, Zero-Alloc pool
│       ├── graphics/opticalBenchScene.ts    # Zeiss M6 bench, 4 specimens, 1-draw-call merged beams
│       ├── graphics/livingOpticsActors.ts   # Motorized goniometer, micrometer arm, linear-rail photometer carriage, 5-band rainbow
│       ├── graphics/opticalShaders.ts       # 5 custom GLSL shaders with single-pass zero-FBO wipe
│       ├── graphics/proceduralPbrFoundry.ts # 26 procedural DataTextures + DisposableRegistry
│       ├── graphics/proceduralPmrem.ts      # AtelierSoftboxPMREM & ObsidianLabPMREM pre-baked rigs
│       ├── graphics/spatialToolsOverlay.ts  # 3D-to-2D callout pin projection (0 React setState in rAF)
│       ├── components/DeepWorkbench.tsx     # Deferred (180ms) lazy workbench + 3-material comparator
│       ├── components/ProjectDocsDrawer.tsx # Zero-XSS pure-JSX interactive documentation reader
│       └── utils/studioMotion.ts            # Pure rAF lifecycle, dt clamp & shortcut resolver
├── openapi/openapi.yaml                     # OpenAPI 3.1.0 machine-readable contract
├── tests/golden_vectors.json                # Cross-language Python <-> TypeScript parity lock
└── docs/                                    # Mirrored 4 docs + ADR-001 & ADR-002
```

### Luồng Hợp Đồng API & Song Sinh Tất Định (API Contract & Parity Flow)
- **Endpoints của FastAPI (`app/main.py`)**:
  - `GET /health` — Kiểm tra sẵn sàng 5 engine (`cook-torrance-ggx`, `cauchy-dispersion`, `beer-lambert-absorption`, `sah-bvh`, `veach-mis`).
  - `POST /api/v1/pbr/brdf-slice` — Lát cắt góc `[-88, +88]` độ + cầu phương bán cầu `32x32` kiểm tra bảo toàn năng lượng.
  - `POST /api/v1/optics/dispersion` — Phương trình Cauchy 3 hệ số `n(lambda) = A + B/lambda^2 + C/lambda^4`, Abbe `Vd`, góc Brewster, góc giới hạn TIR và độ lệch lăng kính.
  - `POST /api/v1/optics/absorption` — Suy hao phổ Beer-Lambert (`400nm - 700nm`), độ truyền qua `T(550nm)` và mật độ quang `OD`.
  - `POST /api/v1/bvh/benchmark` — Mô hình chi phí SAH (`10K -> 10M` tam giác) + sinh cây AABB 3D tất định.
  - `POST /api/v1/montecarlo/convergence` — Cầu phương cực 360 nút tính phương sai chính xác cho Uniform, Cosine và Veach MIS (`beta in [1, 2]`).

---

## 3. Hệ Thống Kết Xuất 3D & 5 Shader GLSL Tùy Biến (Rendering Engine & 5 Custom Shaders)

Toàn bộ khung 3D vận hành theo nguyên tắc **Zero External Network Assets**:

1. **5 Custom GLSL Shaders (`src/graphics/opticalShaders.ts`)**:
   - `OpticalBrdfWipeGLSL`: Thực thi Cook-Torrance GGX (`D_GGX`, `G1_Smith`, `F_Schlick`), mô phỏng vết phay bất đẳng hướng (anisotropy), bù đa tán xạ Kulla-Conty, bản đồ nhiệt Turbo BVH và so sánh đơn lượt (`step(uWipeX, screenX)`) **không cần FBO thứ hai**.
   - `PrismDispersionGLSL`: Khúc xạ tách kênh RGB theo `uIor` và `uDispersionStrength`, lọc màu Beer-Lambert (`uBeerRgb`), viền tán sắc cầu vồng và chớp hổ phách khi xảy ra TIR (`uTirRatio`).
   - `SpectralCausticFloorGLSL`: Chiếu quạt tụ quang cộng tính (`AdditiveBlending`) xuống mặt bàn M6 và màn đích kính mờ kèm quầng tràn TIR.
   - `DarkroomVolumetricBeamGLSL`: Kết xuất toàn bộ tia trắng Xenon, tia phản xạ Fresnel và 7 tia tán sắc Cauchy được gộp chung vào **1 `BufferGeometry` duy nhất (1 draw call)**.
   - `OpticalWipeBackdropGLSL`: Phông vòng cung Zeiss Darkroom chuyển mượt giữa chế độ `Atelier` và `Obsidian Lab`.
2. **Procedural PBR Texture Foundry (`proceduralPbrFoundry.ts`)**:
   - Sinh `26` đối tượng `THREE.DataTexture` bằng nhiễu giá trị tuần hoàn (`hash2DPeriodic` + `fade`), không tải PNG/JPG ngoài: bàn ren M6, kim loại phay (`anodized-obsidian`, `champagne-gold`, `brushed-titanium`), sợi carbon twill, bảng màu `ColorChecker` 24 ô và màn chiếu kính mờ.
   - Mọi texture và render target được đăng ký vào `DisposableRegistry` để giải phóng VRAM sạch sẽ khi unmount (`dispose()`).
3. **Pre-Baked PMREM IBL (`proceduralPmrem.ts`)**:
   - Hai hộp đèn IBL (`AtelierSoftboxPMREM`, `ObsidianLabPMREM`) được nướng một lần duy nhất lúc khởi tạo (`PMREMGenerator.fromScene`), tuyệt đối không dựng lại trong lúc chạy.

---

## 4. Chiến Lược 60 FPS Chống Lag SwiftShader & 0 PointLights (Performance Engineering)

`StudioStageRuntime` (`src/graphics/studioStageRuntime.ts`) áp dụng 7 cơ chế phòng thủ hiệu năng giúp mượt mà `60 FPS` trên GPU thực và phản hồi tức thời trên SwiftShader/CPU:

1. **Tuyệt Đối 0 PointLights (`opticalBenchScene.ts`)**: Toàn cảnh chỉ sử dụng `Key DirectionalLight` (1 bản đồ bóng duy nhất), `Rim DirectionalLight` (không đổ bóng), `HemisphereLight` và PMREM IBL. Điều này loại bỏ hoàn toàn 6 pass cube shadow map đắt đỏ của PointLight và cắt mạnh số phép tính bóng trong fragment shader.
2. **Phân Tầng GPU Tự Động (`detectRenderTier`)**: Kiểm tra `WEBGL_debug_renderer_info` theo biểu thức nhận diện renderer phần mềm (`swiftshader|llvmpipe|softpipe|mesa offscreen|swrast`).
   - Trên `high-gpu`: `maxDpr <= 1.5` (`1.25` cho iGPU tích hợp Intel/Radeon Vega/Mali/Adreno), `PCFSoftShadowMap` `2048px`, có cơ chế tự động hạ chất lượng (`stepDownHardwareQuality`) khi phát hiện 6 khung hình liên tiếp vượt `24ms`.
   - Trên `balanced-swiftshader`: khóa `maxDpr = 1.0`, `PCFShadowMap` `512px`, `shadowMap.autoUpdate = false` (chỉ cập nhật khi có sự kiện `invalidateShadows()`).
3. **WebGL2 Fence Sync + 145ms Idle Yield**: Chèn `gl2.fenceSync(SYNC_GPU_COMMANDS_COMPLETE, 0)` + `clientWaitSync` không khóa luồng kết hợp `setTimeout(..., 145)` trên SwiftShader để compositor trình duyệt luôn có lát cắt nhàn rỗi phục vụ cuộn trang và tương tác UI.
4. **`preserveDrawingBuffer: false` & Zero `backdrop-filter`**: Ngăn chặn stall bộ đệm vẽ của trình duyệt và loại bỏ hoàn toàn chi phí blur đa pass trên HUD.
5. **Zero React `setState` & Zero Heap Allocations Trong `rAF`**:
   - Dùng `StageScratchPool` cấp phát sẵn (`Vector3`, `Vector2`, `Matrix4`, `Color`, `Raycaster`) và scratch color trong `LivingOpticsWorld`.
   - Cập nhật thẻ FPS (`fpsPillRef`) và vị trí ghim 3D (`calloutCardRef`, `calloutDotRef`) bằng thao tác DOM trực tiếp (`transform: translate3d(...)`).
   - Giới hạn delta thời gian `clampDeltaTime(dt, 0.05)` và giảm chấn mũ độc lập tốc độ khung hình (`1 - exp(-speed * dt)`).
6. **Tạm Dừng Thông Minh 0% GPU**: Tự động ngừng `rAF` khi chuyển tab (`visibilitychange`), cuộn khỏi khung nhìn (`IntersectionObserver`), tạm nghỉ `220ms` khi đang cuộn nhanh (`handleScrollBurst`), hoặc khi nhận sự kiện `tvt:pause-bg-webgl` (kích hoạt tự động mỗi khi mở **Project Docs Drawer**).
7. **Tối Ưu Hóa Tải Ban Đầu (`T=0` Chunks)**: `DeepWorkbench` được nạp trễ `180ms` sau lần vẽ đầu tiên; `OpticalStudioStage` và `ProjectDocsDrawer` đều dùng `React.lazy` tách riêng chunk.

---

## 5. Bảo Mật OWASP Strict CSP & Chống XSS (Security Hardening)

- **Content Security Policy (`web/lumina-optics/index.html`)**:
  ```text
  default-src 'self';
  script-src 'self';
  style-src 'self' 'unsafe-inline';
  font-src 'self' data:;
  img-src 'self' data: blob:;
  connect-src 'self' http://localhost:8000 http://127.0.0.1:8000;
  object-src 'none';
  base-uri 'self';
  form-action 'self';
  ```
- **Zero-XSS Rendering**: Không dùng `eval`, `new Function`, `innerHTML` hay `dangerouslySetInnerHTML` ở bất kỳ thành phần nào — kể cả bộ hiển thị tài liệu Markdown tích hợp (`ProjectDocsDrawer.tsx`) hoàn toàn dùng cây React JSX thuần túy và kiểm tra giao thức URL (`http://` / `https://`) trước khi dựng liên kết.
- **Hardened Backend Container**: `services/raytrace-physics-python/Dockerfile` chạy dưới user hệ thống không đặc quyền `lumina`, thiết lập `PYTHONDONTWRITEBYTECODE=1`, `PIP_NO_CACHE_DIR=1`, và CORS allowlist giới hạn đúng nguồn cục bộ và `https://tvt987.github.io` (`allow_credentials=False`).
