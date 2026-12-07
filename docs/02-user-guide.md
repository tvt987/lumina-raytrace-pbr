# 02 // Hướng Dẫn Sử Dụng — Lumina Raytrace PBR (User Guide)

> **Interactive Studio Walkthrough (VI / EN)** — Hướng dẫn từng bước thao tác bàn quang học 3D Zeiss, điều khiển 4 pha Living Optics Lab, hiệu chỉnh Cook-Torrance GGX, tán sắc Cauchy, cây tăng tốc SAH-BVH và xuất mã Shader sản xuất.

---

## 1. Bố Cục Giao Diện Tổng Thể (Workspace Layout)

Giao diện **Lumina Raytrace PBR** được thiết kế theo mô hình phòng tối quang học Zeiss với 4 vùng làm việc chính:

1. **Thanh Điều Hướng & Đo Lường Trên Cùng (Sticky Top Bar)**:
   - Chuyển nhanh giữa 5 khu vực: `3D Bench`, `GGX & Prism`, `SAH-BVH`, `Compare`, `Export`.
   - 5 thẻ KPI trực tiếp luôn cập nhật theo thời gian thực: `F0 Base`, `Abbe Vd`, `Beer T550`, `SAH Speed` (`Mrays/s`), và `MIS Gain` (VRF).
   - Các nút tiện ích: Mở tài liệu dự án (`Docs`), mở bảng phím tắt (`?`), và chuyển đổi ngôn ngữ song ngữ Anh/Việt (`EN / VI`).
2. **Sân Khấu 3D Bàn Quang Học Zeiss (Hero 3D Optical Bench)**:
   - Chiếm phần lớn diện tích màn hình đầu tiên (`642px` trên desktop), tích hợp bộ điều khiển góc máy, thanh gạt so sánh shader, dải điều khiển Living Optics Lab, và 6 ô chỉ số quang trắc ngay bên dưới.
3. **Thanh Hiệu Chỉnh Quang Học Bên Phải (Zeiss Optical Calibration Rail)**:
   - Có thể thu gọn hoặc mở rộng bằng nút `Collapse` / `Ẩn Bảng` để tối đa hóa không gian quan sát 3D.
4. **Phòng Thí Nghiệm Chuyên Sâu Bên Dưới (Deep Photometric Workbench)**:
   - Tự động nạp lười (lazy chunk sau `180ms`) chứa 4 khu vực phân tích đồ thị SVG, bảng so sánh 3 vật liệu và trình xuất mã shader.

---

## 2. Thao Tác Sân Khấu 3D & Đầu Dò BRDF Điểm Ảnh (3D Stage Controls & Pixel BRDF Probe)

### Điều khiển Camera & Tương tác trực tiếp
- **Xoay quỹ đạo (Orbit)**: Giữ chuột trái và kéo trên khung 3D để xoay quanh bàn quang học M6.
- **Thu phóng an toàn (Zoom)**: Nhấn các nút `+` / `-` ở góc trên bên phải sân khấu, hoặc giữ `Ctrl` / `Meta` / `Alt` + cuộn chuột (cuộn chuột thường luôn dành để cuộn trang mượt mà, không bị khóa scroll).
- **Chọn mẫu vật & Đo BRDF tại điểm chạm (Click-to-Probe)**: Nhấp trực tiếp lên bất kỳ mẫu vật nào trên bàn (`Prism`, `Gold Knot`, `Titanium Ring`, `ColorChecker`) để ghim thẻ thông tin 3D và hiển thị phép đo thực thời gian thực ở góc dưới phải: `D` (GGX NDF), `G` (Smith Geometry), và `F` (Schlick Fresnel `%`).

### 4 Góc Máy Cài Sẵn (Camera Presets) & Chế Độ Ánh Sáng
| Phím Tắt | Góc Máy (Preset) | Mục Đích Quan Sát (Inspection Focus) |
| :--- | :--- | :--- |
| `1` | **Bench Hero** (`Toàn Cảnh`) | Toàn cảnh bàn quang học Zeiss M6, Goniometer cơ giới, cánh tay vi cấp 3 trục, xe trượt đầu dò phổ và 4 mẫu vật hiệu chuẩn. |
| `2` | **Prism Macro** (`Lăng Kính`) | Cận cảnh lăng kính điện môi, chùm tia trắng Xenon, tia phản xạ Fresnel và 7 dải phổ tán sắc Cauchy. |
| `3` | **SAH-BVH** (`Cây BVH`) | Tự động bật lưới dây AABB cây SAH-BVH đến độ sâu `0..3` bao quanh các mẫu vật. |
| `4` | **Top Axis** (`Trục Đỉnh`) | Góc nhìn trục quang học từ trên xuống để đánh giá góc lệch tia, quạt tán sắc và vùng tụ quang sàn. |

- **Đổi dàn đèn PMREM (`Atelier Softbox` / `Obsidian Lab`)**: Nhấn nút chuyển dàn đèn ở góc trên trái để đổi giữa môi trường softbox studio ấm và phòng tối phân tích quang phổ xanh lam sâu.
- **Thanh gạt so sánh đơn lượt (`Wipe`)**: Kéo trực tiếp tay cầm trên sân khấu 3D (hoặc dùng phím mũi tên trái/phải khi chọn thanh gạt, hoặc thanh trượt `Wipe Split %`) để so sánh tức thời **Single-Scatter GGX** (trái) với **MIS Multi-Bounce + Kulla-Conty Compensation** (phải).
- **4 Nút Bật/Tắt Lớp Phủ (Overlay Toggles)**:
  - `Wipe` / `Thanh Gạt`: Bật/tắt ranh giới so sánh GGX vs MIS.
  - `SAH Tree` / `Cây SAH`: Hiện/ẩn lưới hộp bao AABB phân cấp theo màu độ sâu (`Gold -> Cyan -> Violet -> Emerald`).
  - `BVH Heat` / `Bản Đồ Nhiệt`: Kích hoạt shader bản đồ nhiệt Turbo mô phỏng chi phí độ cong và duyệt cây.
  - `Cauchy Rays` / `Tia Cauchy`: Bật/tắt chùm tia quang học Xenon + 7 dải phổ tán sắc xuyên qua lăng kính.

---

## 3. Điều Khiển 4 Pha Thí Nghiệm Sống (Living Optics Lab Choreography)

Ở cạnh dưới sân khấu 3D là thanh **LIVE LAB / LAB SỐNG** điều khiển trực tiếp **Motorized Goniometer**, cánh tay vi cấp đồng thau 3 trục, tháp tách tia cơ giới và **Spectral Photometer Carriage** dọc ray tuyến tính. Mặc định hệ thống chạy **Auto: On** (tự động chuyển pha theo chu kỳ `26.8s`), hoặc bạn có thể bấm trực tiếp từng pha để khóa và khảo sát chi tiết:

| Pha | Tên Pha (EN / VI) | Thời Lượng | Nhãn Trạng Thái (Cue) | Diễn Biến 3D Trực Quan Trên Bàn Quang Học |
| :--- | :--- | :--- | :--- | :--- |
| **1** | **Laser Align** (`Căn Chỉnh Tia Laser`) | `6.5s` | `MICROMETER ZERO` (`CHỈNH VI CẤP`) | Cánh tay căn chỉnh vi cấp đồng thau xoay trống vi cấp (`2.6 rad/s`), đưa bàn xoay Goniometer về điểm 0 chuẩn và chiếu tia dẫn hướng hổ phách vào mặt tới lăng kính BK7. |
| **2** | **Prism Split** (`Tán Sắc Quang Phổ`) | `7.0s` | `5-BAND RAINBOW` (`PHỔ 5 DẢI MÀU`) | Goniometer cơ giới và tháp lăng kính tinh thể xoay góc tách tia (`+0.68 rad`), bung **5 dải cầu vồng quang phổ** (`660nm - 425nm`) cùng quạt 7 dải Cauchy quét qua các kênh diode trên ray cảm biến. |
| **3** | **Caustic Focus** (`Hội Tụ Tụ Quang PBR`) | `6.8s` | `SPECTRAL SCAN` (`QUÉT ĐẦU DÒ PHỔ`) | Xe trượt cảm biến quang phổ tăng tốc quét dọc trục vít me đồng thau (`2.15 rad/s`), kích sáng từng đèn LED khóa bước sóng khi cắt ngang chùm tia đồng thời cụm vòng tụ quang (`causticFocalGroup`) co hội tụ sắc nét. |
| **4** | **Spectral Lock** (`Chốt Chuẩn Quang Học`) | `6.5s` | `COHERENCE LOCKED` (`KHÓA ĐỒNG BỘ`) | Toàn bộ mảng LED khóa bước sóng trên xe trượt, vương miện đồng bộ ngọc lục bảo (`#34d399`) và vòng chuẩn trên bàn M6 chốt sáng ổn định ở trạng thái đồng pha hoàn toàn. |

- Bấm nút **Auto: On / Off** để bật hoặc tạm dừng chu kỳ tự động chuyển pha.
- Bấm **Pause** (hoặc phím `Space`) để đóng băng khung hình 3D tại đúng thời điểm mong muốn (`0 GPU` khi tạm dừng).

---

## 4. Quy Trình Hiệu Chỉnh Vật Liệu & Quang Học (Core Calibration Workflows)

### Quy trình A: Khảo sát Cook-Torrance GGX & Bảo Toàn Năng Lượng
1. Tại thanh **Optical Calibration Rail** bên phải, chọn 1 trong 4 mẫu vật liệu nhanh (`Brushed Gold`, `BK7 Optical Glass`, `Cut Diamond Prism`, `Clearcoat Obsidian`) hoặc đổi màu Albedo qua 6 ô màu chuẩn.
2. Kéo các thanh trượt:
   - `Roughness (r)` (`0.04 - 0.95`): Quan sát độ sắc nét của thùy phản xạ GGX (`alpha = r^2`) và đỉnh `D_GGX`.
   - `Metalness (m)` (`0.00 - 1.00`): Theo dõi chuyển dịch `F0` từ điện môi (`((n-1)/(n+1))^2`) sang phản xạ kim loại nhuộm màu Albedo.
   - `IOR` (`1.05 - 2.45`): Quan sát thay đổi cường độ phản xạ Fresnel ở góc tới và góc lướt.
3. Cuộn xuống mục **GGX & Prism** (`#lab-brdf`) để đọc đồ thị cực (Polar GGX Lobe), lát cắt góc `[-88, +88]` độ và kiểm tra cờ bảo toàn năng lượng (`PASS <= 1.0`).

### Quy trình B: Kiểm tra Tán Sắc Cauchy, Ngưỡng TIR & Beer-Lambert
1. Chọn môi trường thủy tinh Cauchy (`BK7 Crown`, `SF11 Flint`, `Sapphire`, `Diamond`, `Fused Silica`).
2. Nhấn phím `2` (**Prism Macro**) và kéo `Incident Angle` (`10 - 78 deg`) cùng `Prism Apex Angle` (`30 - 75 deg` trong mục `#lab-brdf`):
   - Quan sát chùm 7 tia màu trên bàn 3D xòe rộng theo chỉ số tán sắc **Abbe Vd** (Kim cương và Flint SF11 có góc trải phổ lớn nhất).
   - Giảm góc tia tới xuống thấp hoặc tăng chiết suất (như `Diamond`) để kích hoạt hiện tượng **Phản xạ toàn phần (TIR)** tại mặt thoát lăng kính: các tia chạm ngưỡng TIR sẽ bật ngược xuống đáy lăng kính và chỉ số `TIR Active` chuyển sang màu hổ phách.
3. Kéo thanh `Path Length (mm)` (`5 - 250 mm`) để quan sát độ suy hao truyền qua **Beer-Lambert** `T(lambda) = exp(-sigma_a(lambda) * d)` phản ánh ngay lên màu chùm tia 3D, chỉ số `T(550nm)` và mật độ quang `OD`.

### Quy trình C: Đánh Giá Hiệu Năng SAH-BVH & Hội Tụ Veach MIS
1. Cuộn xuống mục **SAH-BVH** (`#lab-bvh`) hoặc nhấn phím `3` để mở cây BVH 3D (điều chỉnh độ sâu hiển thị `0..3` bằng thanh trượt `SAH-BVH Depth`).
2. Thay đổi `Triangle Budget` (`10K` tới `10M` tam giác), `Scene Skew` (`0.0 - 1.0`), `C_trav`, `C_isect`, `Max Leaf Tris`, và `Ray Coherence` để so sánh trực tiếp chi phí duyệt cây, số phép cắt hộp/tam giác, thông lượng `Mrays/s` và dung lượng RAM (32 byte/nút) giữa **Brute-Force O(N)**, **Median-Split BVH**, và **SAH-BVH**.
3. Trong bảng **Monte Carlo & Veach MIS**, điều chỉnh `Light Solid Angle (sr)` và `Power Beta` (`1.0` Balance vs `2.0` Power Heuristic) để kiểm chứng đường hội tụ log-log (`slope = -0.50`), hệ số giảm phương sai **VRF**, và mức tiết kiệm **SPP** đạt ngưỡng `RMSE = 0.01` (`40 dB PSNR`).

### Quy trình D: So Sánh 3 Vật Liệu & Xuất Mã Shader Sản Xuất
1. Tại mục **Compare** (`#lab-compare`), chọn 3 mẫu vật liệu bất kỳ để đối chiếu 7 chỉ số quang học đồng thời, sau đó bấm **Apply to Bench** (`Nạp Lên Bàn`) để nạp ngay lên sân khấu 3D.
2. Tại mục **Export** (`#lab-export`), chuyển giữa 3 định dạng **GLSL 450**, **WebGPU WGSL**, và **OpenUSD MaterialX (`.usda`)**, bấm **Copy**, **Download** tệp shader, **Download Spec JSON**, hoặc **Print PDF A4** để xuất phiếu hiệu chuẩn kỹ thuật chuẩn in ấn.

---

## 5. Bảng Phím Tắt Nhanh (Keyboard Shortcuts)

| Phím (Key) | Chức Năng (Action) |
| :--- | :--- |
| `1`, `2`, `3`, `4` | Chuyển nhanh giữa 4 góc máy: `Bench Hero`, `Prism Macro`, `SAH-BVH`, `Top Axis`. |
| `Space` | Tạm dừng hoặc tiếp tục chạy vòng lặp hoạt cảnh 3D (`0 GPU` khi dừng). |
| `R` | Đặt lại góc nhìn camera về trạng thái mặc định `Bench Hero`. |
| `L` | Chuyển đổi nhanh ngôn ngữ hiển thị `EN / VI`. |
| `?` | Mở hoặc đóng bảng chú giải phím tắt. |
| `Esc` | Đóng bảng phím tắt hoặc cửa sổ Tài Liệu Dự Án (`Project Docs`). |
