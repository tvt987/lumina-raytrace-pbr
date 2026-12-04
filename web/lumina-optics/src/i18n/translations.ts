export type Locale = "en" | "vi";

export interface Dictionary {
  brandTitle: string;
  brandSubtitle: string;
  versionBadge: string;
  engineTwinBadge: string;
  tabs: {
    stage: string;
    brdf: string;
    bvh: string;
    export: string;
  };
  headerKpis: {
    f0: string;
    abbe: string;
    sahThroughput: string;
    misVrf: string;
  };
  stage: {
    viewportTitle: string;
    viewportSubtitle: string;
    cameraPresets: {
      studio: string;
      bvh: string;
      prism: string;
    };
    geometryLabel: string;
    geometries: {
      sphere: string;
      prism: string;
      torusknot: string;
    };
    overlaysLabel: string;
    showBvh: string;
    showRays: string;
    autoOrbit: string;
    bvhDepthLabel: string;
    controlsTitle: string;
    presetsLabel: string;
    albedoLabel: string;
    roughness: string;
    metalness: string;
    ior: string;
    clearcoat: string;
    transmission: string;
    incidentDeg: string;
    readouts: {
      f0Dielectric: string;
      peakNdf: string;
      fresnelGrazing: string;
      bvhNodes: string;
      energyStatus: string;
      energyPass: string;
      energyWarn: string;
    };
    fallbackBanner: string;
    dragHint: string;
    btnPause: string;
    btnPlay: string;
    btnResetCam: string;
    pausedGpu: string;
    reducedGpu: string;
  };
  brdf: {
    ggxTitle: string;
    ggxSubtitle: string;
    polarTitle: string;
    sliceTitle: string;
    prismTitle: string;
    prismSubtitle: string;
    opticalMedium: string;
    prismApex: string;
    incidentAngle: string;
    legendSpecular: string;
    legendDiffuse: string;
    legendFresnel: string;
    metrics: {
      alpha: string;
      peakAngle: string;
      fresnelIncident: string;
      albedoIntegral: string;
      abbeNumber: string;
      angularSpread: string;
      brewsterAngle: string;
      criticalAngle: string;
      tirStatus: string;
      tirActive: string;
      tirClear: string;
    };
    tableHeaders: {
      wavelength: string;
      ior: string;
      refract: string;
      deviation: string;
      fresnelR: string;
      status: string;
    };
  };
  bvh: {
    benchTitle: string;
    benchSubtitle: string;
    triangleBudget: string;
    sceneSkew: string;
    cTrav: string;
    cIsect: string;
    maxLeafTris: string;
    rayCoherence: string;
    scalingChartTitle: string;
    strategies: {
      brute_force: string;
      median_split: string;
      sah_bvh: string;
    };
    colStrategy: string;
    colRayBox: string;
    colRayTri: string;
    colCost: string;
    colMrays: string;
    colSpeedup: string;
    colDepth: string;
    colMemory: string;
    mcTitle: string;
    mcSubtitle: string;
    lightSolidAngle: string;
    powerBeta: string;
    targetRmse: string;
    mcUniform: string;
    mcCosine: string;
    mcMis: string;
    mcVrf: string;
    mcSlope: string;
    mcSppCosine: string;
    mcSppMis: string;
  };
  exportTab: {
    title: string;
    subtitle: string;
    glslLabel: string;
    wgslLabel: string;
    usdLabel: string;
    copyBtn: string;
    copiedBtn: string;
    downloadBtn: string;
    provenanceTitle: string;
    provenanceItems: {
      preset: string;
      f0: string;
      medium: string;
      energy: string;
      target: string;
    };
    pipelineNotesTitle: string;
    pipelineNotes: string[];
  };
  shortcuts: {
    btnLabel: string;
    title: string;
    tabs: string;
    playPause: string;
    resetCam: string;
    locale: string;
    legend: string;
    close: string;
  };
  loading: string;
  footerLeft: string;
  footerRight: string;
}

export const TRANSLATIONS: Record<Locale, Dictionary> = {
  en: {
    brandTitle: "LUMINA RAYTRACE PBR",
    brandSubtitle: "Physically-Based Path Tracing, SAH-BVH Acceleration & Spectral Optics Lab",
    versionBadge: "v3.0 VIP PRO",
    engineTwinBadge: "LOCAL OPTICS TWIN // PARITY 1:1",
    tabs: {
      stage: "01 // 3D PBR MATERIAL & BVH STAGE",
      brdf: "02 // COOK-TORRANCE GGX BRDF & SPECTRAL PRISM",
      bvh: "03 // SAH-BVH 10M-TRIANGLE TRAVERSAL BENCH",
      export: "04 // GLSL / WGSL SHADER & USD MATERIALX EXPORT",
    },
    headerKpis: {
      f0: "F0 Base",
      abbe: "Abbe Vd",
      sahThroughput: "SAH Throughput",
      misVrf: "MIS Variance Gain",
    },
    stage: {
      viewportTitle: "3D PBR Calibration Stage & SAH-BVH Wireframe Explorer",
      viewportSubtitle: "Real-time MeshPhysicalMaterial with PMREM Darkroom Softbox, Nested SAH AABBs & Cauchy Rays",
      cameraPresets: {
        studio: "STUDIO",
        bvh: "BVH TREE",
        prism: "PRISM",
      },
      geometryLabel: "Specimen",
      geometries: {
        sphere: "Calibration Orb",
        prism: "Optical Prism",
        torusknot: "Curvature Knot",
      },
      overlaysLabel: "Overlays",
      showBvh: "SAH-BVH Tree",
      showRays: "Spectral Rays",
      autoOrbit: "Auto Orbit",
      bvhDepthLabel: "BVH Reveal Depth",
      controlsTitle: "Physical Material Calibration",
      presetsLabel: "Optical Presets",
      albedoLabel: "Base Albedo",
      roughness: "Roughness",
      metalness: "Metalness",
      ior: "Index of Refraction (IOR)",
      clearcoat: "Clearcoat Layer",
      transmission: "Optical Transmission",
      incidentDeg: "Incident Ray Angle",
      readouts: {
        f0Dielectric: "Dielectric F0",
        peakNdf: "Peak D_GGX",
        fresnelGrazing: "Fresnel @ 88 deg",
        bvhNodes: "SAH Wireframe Nodes",
        energyStatus: "Energy Budget",
        energyPass: "CONSERVED (<= 1.0)",
        energyWarn: "CLAMPED",
      },
      fallbackBanner: "SVG OPTICAL FALLBACK ACTIVE // WEBGL CONTEXT UNAVAILABLE",
      dragHint: "Drag viewport to orbit camera | Scroll to zoom",
      btnPause: "PAUSE",
      btnPlay: "PLAY",
      btnResetCam: "RESET",
      pausedGpu: "PAUSED | 0 GPU",
      reducedGpu: "REDUCED | 0 GPU",
    },
    brdf: {
      ggxTitle: "Cook-Torrance GGX Microfacet BRDF Analyzer",
      ggxSubtitle: "Trowbridge-Reitz NDF D(h), Exact Smith Geometry G(v,l) & Schlick Fresnel F(v,h)",
      polarTitle: "Polar Specular Lobe & Incidence Plane",
      sliceTitle: "Angular BRDF & Fresnel Breakdown (-88 to +88 deg)",
      prismTitle: "Snell Refraction & Cauchy Chromatic Dispersion (400nm - 700nm)",
      prismSubtitle: "Triangular optical prism dispersion, exact dielectric Fresnel & TIR threshold",
      opticalMedium: "Optical Glass / Crystal Medium",
      prismApex: "Prism Apex Angle",
      incidentAngle: "Angle of Incidence",
      legendSpecular: "Specular GGX",
      legendDiffuse: "Lambert Diffuse",
      legendFresnel: "Schlick Fresnel",
      metrics: {
        alpha: "Microfacet alpha",
        peakAngle: "Specular Peak",
        fresnelIncident: "Fresnel @ Incident",
        albedoIntegral: "Hemispherical Albedo",
        abbeNumber: "Abbe Number (Vd)",
        angularSpread: "400-700nm Spread",
        brewsterAngle: "Brewster Angle",
        criticalAngle: "Critical TIR Angle",
        tirStatus: "Exit Interface",
        tirActive: "TIR DETECTED",
        tirClear: "TRANSMITTED",
      },
      tableHeaders: {
        wavelength: "Wavelength",
        ior: "n(lambda)",
        refract: "Refracted",
        deviation: "Deviation",
        fresnelR: "Fresnel R",
        status: "Path",
      },
    },
    bvh: {
      benchTitle: "SAH-BVH Acceleration Tree Traversal Benchmark (10K -> 10M Triangles)",
      benchSubtitle: "Surface Area Heuristic C_SAH vs Median-Split BVH vs Brute-Force O(N) Intersection Cost",
      triangleBudget: "Scene Triangle Budget",
      sceneSkew: "Spatial Density Skew",
      cTrav: "AABB Trav Cost (C_trav)",
      cIsect: "Tri Isect Cost (C_isect)",
      maxLeafTris: "Max Leaf Triangles",
      rayCoherence: "Ray Packet Coherence",
      scalingChartTitle: "Log-Log Traversal Cost Units (10K to 10M Triangles)",
      strategies: {
        brute_force: "Brute-Force O(N)",
        median_split: "Median-Split BVH",
        sah_bvh: "Binned SAH-BVH",
      },
      colStrategy: "Accelerator",
      colRayBox: "Ray-Box",
      colRayTri: "Ray-Tri",
      colCost: "Cost Units",
      colMrays: "Mrays/sec",
      colSpeedup: "vs Brute",
      colDepth: "Depth",
      colMemory: "BVH RAM",
      mcTitle: "Monte Carlo Path Tracing Variance & RMSE Convergence (1 -> 4096 SPP)",
      mcSubtitle: "Veach Multiple Importance Sampling (GGX VNDF + Area Light) vs Cosine-Weighted & Uniform",
      lightSolidAngle: "Area Light Solid Angle (sr)",
      powerBeta: "MIS Heuristic Exponent (beta)",
      targetRmse: "Target RMSE (Convergence)",
      mcUniform: "Uniform Hemisphere",
      mcCosine: "Cosine-Weighted",
      mcMis: "Veach MIS Power",
      mcVrf: "Variance Reduction (VRF)",
      mcSlope: "Log-Log Slope",
      mcSppCosine: "Cosine SPP @ Target",
      mcSppMis: "MIS SPP @ Target",
    },
    exportTab: {
      title: "Production Shader & Scene Material Exporter",
      subtitle: "Live code generation synchronized with calibrated GGX microfacet & Cauchy optical parameters",
      glslLabel: "GLSL 450 Core (.frag.glsl)",
      wgslLabel: "WebGPU WGSL (.wgsl)",
      usdLabel: "OpenUSD / MaterialX (.usda)",
      copyBtn: "Copy Source",
      copiedBtn: "Copied to Clipboard",
      downloadBtn: "Download Artifact",
      provenanceTitle: "Calibration Provenance",
      provenanceItems: {
        preset: "Active Specimen",
        f0: "Dielectric Base F0",
        medium: "Cauchy Optical Medium",
        energy: "BRDF Conservation",
        target: "Active Export Target",
      },
      pipelineNotesTitle: "Integration Notes",
      pipelineNotes: [
        "GLSL 450 uses exact Smith GGX visibility and RGB Cauchy dispersion offsets for real-time Vulkan/OpenGL renderers.",
        "WebGPU WGSL compiles cleanly with Naga/Tint and separates clearcoat lobe energy from diffuse base.",
        "OpenUSD (.usda) binds both UsdPreviewSurface and MaterialX ND_standard_surface_surfaceshader with custom Cauchy A/B/C metadata.",
      ],
    },
    shortcuts: {
      btnLabel: "KEYS",
      title: "DARKROOM KEYBOARD SHORTCUTS",
      tabs: "Switch optical lab tabs",
      playPause: "Play / Pause 3D PBR stage",
      resetCam: "Reset 3D camera smoothly",
      locale: "Toggle EN / VI language",
      legend: "Toggle shortcut legend",
      close: "Close legend",
    },
    loading: "Calibrating optical module...",
    footerLeft: "LUMINA RAYTRACE PBR v3.0 // COOK-TORRANCE GGX + SAH-BVH + CAUCHY SPECTRAL LAB",
    footerRight: "FASTAPI PYTHON 3.12 + REACT 18 THREE.JS // ZERO-EVAL STRICT CSP",
  },
  vi: {
    brandTitle: "LUMINA RAYTRACE PBR",
    brandSubtitle: "Phòng Thí Nghiệm Dò Tia Vật Lý, Cây Tăng Tốc SAH-BVH & Quang Học Phổ",
    versionBadge: "v3.0 VIP PRO",
    engineTwinBadge: "MÔ HÌNH QUANG HỌC CỤC BỘ // ĐỒNG BỘ 1:1",
    tabs: {
      stage: "01 // SÂN KHẤU PBR 3D & CÂY BVH",
      brdf: "02 // BRDF COOK-TORRANCE GGX & LĂNG KÍNH PHỔ",
      bvh: "03 // ĐO HIỆU NĂNG SAH-BVH 10 TRIỆU TAM GIÁC",
      export: "04 // XUẤT SHADER GLSL / WGSL & USD MATERIALX",
    },
    headerKpis: {
      f0: "Phản xạ F0",
      abbe: "Chỉ số Abbe",
      sahThroughput: "Thông lượng SAH",
      misVrf: "Giảm phương sai MIS",
    },
    stage: {
      viewportTitle: "Sân Khấu Hiệu Chỉnh Vật Liệu PBR 3D & Khung Dây SAH-BVH",
      viewportSubtitle: "MeshPhysicalMaterial thời gian thực với PMREM Phòng Tối, Hộp Bao AABB & Tia Tán Sắc Cauchy",
      cameraPresets: {
        studio: "STUDIO",
        bvh: "CÂY BVH",
        prism: "LĂNG KÍNH",
      },
      geometryLabel: "Mẫu vật",
      geometries: {
        sphere: "Cầu hiệu chuẩn",
        prism: "Lăng kính quang học",
        torusknot: "Nút cong PBR",
      },
      overlaysLabel: "Lớp hiển thị",
      showBvh: "Cây SAH-BVH",
      showRays: "Tia tán sắc",
      autoOrbit: "Tự xoay",
      bvhDepthLabel: "Độ sâu hiển thị BVH",
      controlsTitle: "Hiệu Chỉnh Vật Liệu Vật Lý",
      presetsLabel: "Vật liệu mẫu chuẩn",
      albedoLabel: "Màu nền Albedo",
      roughness: "Độ nhám (Roughness)",
      metalness: "Độ kim loại (Metalness)",
      ior: "Chiết suất (IOR)",
      clearcoat: "Lớp phủ bóng (Clearcoat)",
      transmission: "Độ truyền qua (Transmission)",
      incidentDeg: "Góc tia tới",
      readouts: {
        f0Dielectric: "F0 Điện môi",
        peakNdf: "Đỉnh D_GGX",
        fresnelGrazing: "Fresnel tại 88°",
        bvhNodes: "Nút khung SAH",
        energyStatus: "Bảo toàn năng lượng",
        energyPass: "ĐẠT CHUẨN (<= 1.0)",
        energyWarn: "ĐÃ GIỚI HẠN",
      },
      fallbackBanner: "CHẾ ĐỘ DỰ PHÒNG SVG QUANG HỌC // KHÔNG CÓ WEBGL",
      dragHint: "Kéo chuột để xoay camera | Cuộn để thu phóng",
      btnPause: "TẠM DỪNG",
      btnPlay: "CHẠY",
      btnResetCam: "ĐẶT LẠI",
      pausedGpu: "TẠM DỪNG | 0 GPU",
      reducedGpu: "GIẢM CHUYỂN ĐỘNG | 0 GPU",
    },
    brdf: {
      ggxTitle: "Phân Tích BRDF Vi Mặt Cook-Torrance GGX",
      ggxSubtitle: "Phân bố pháp tuyến D(h), Hình học che khuất Smith G(v,l) & Phản xạ Fresnel Schlick",
      polarTitle: "Thùy Phản Xạ Cực GGX & Mặt Phẳng Tới",
      sliceTitle: "Phân Rã Góc BRDF & Fresnel (-88° đến +88°)",
      prismTitle: "Khúc Xạ Snell & Tán Sắc Màu Cauchy (400nm - 700nm)",
      prismSubtitle: "Lăng kính tam giác, công thức Fresnel điện môi chính xác & ngưỡng phản xạ toàn phần TIR",
      opticalMedium: "Môi trường Thủy tinh / Tinh thể",
      prismApex: "Góc đỉnh lăng kính",
      incidentAngle: "Góc tia tới",
      legendSpecular: "Phản xạ GGX",
      legendDiffuse: "Khuếch tán Lambert",
      legendFresnel: "Fresnel Schlick",
      metrics: {
        alpha: "Hệ số vi mặt alpha",
        peakAngle: "Góc đỉnh phản xạ",
        fresnelIncident: "Fresnel góc tới",
        albedoIntegral: "Phản xạ bán cầu",
        abbeNumber: "Chỉ số Abbe (Vd)",
        angularSpread: "Độ trải phổ 400-700nm",
        brewsterAngle: "Góc Brewster",
        criticalAngle: "Góc giới hạn TIR",
        tirStatus: "Mặt thoát tia",
        tirActive: "PHẢN XẠ TOÀN PHẦN",
        tirClear: "TRUYỀN QUA",
      },
      tableHeaders: {
        wavelength: "Bước sóng",
        ior: "n(lambda)",
        refract: "Góc khúc xạ",
        deviation: "Góc lệch",
        fresnelR: "Fresnel R",
        status: "Trạng thái",
      },
    },
    bvh: {
      benchTitle: "Đo Hiệu Năng Duyệt Cây Tăng Tốc SAH-BVH (10K -> 10M Tam Giác)",
      benchSubtitle: "So sánh Chi phí Diện tích Bề mặt SAH-BVH vs Chia Trung vị vs Vét cạn O(N)",
      triangleBudget: "Số lượng tam giác cảnh",
      sceneSkew: "Độ lệch mật độ không gian",
      cTrav: "Chi phí duyệt hộp (C_trav)",
      cIsect: "Chi phí cắt tam giác (C_isect)",
      maxLeafTris: "Tam giác tối đa mỗi lá",
      rayCoherence: "Độ đồng bộ chùm tia",
      scalingChartTitle: "Biểu Đồ Log-Log Chi Phí Duyệt Tia (10K đến 10M Tam Giác)",
      strategies: {
        brute_force: "Vét cạn O(N)",
        median_split: "BVH Chia Trung Vị",
        sah_bvh: "SAH-BVH Phân Thùng",
      },
      colStrategy: "Bộ tăng tốc",
      colRayBox: "Cắt Hộp",
      colRayTri: "Cắt Tam Giác",
      colCost: "Chi phí",
      colMrays: "Triệu tia/s",
      colSpeedup: "vs Vét cạn",
      colDepth: "Độ sâu",
      colMemory: "RAM BVH",
      mcTitle: "Hội Tụ Phương Sai & RMSE Monte Carlo (1 -> 4096 SPP)",
      mcSubtitle: "Lấy mẫu Đa Trọng Số Veach MIS (GGX VNDF + Đèn Diện) vs Lấy mẫu Cosine & Đều",
      lightSolidAngle: "Góc khối đèn diện (sr)",
      powerBeta: "Số mũ MIS (beta)",
      targetRmse: "Ngưỡng RMSE mục tiêu",
      mcUniform: "Bán cầu Đều",
      mcCosine: "Trọng số Cosine",
      mcMis: "Veach MIS Lũy thừa",
      mcVrf: "Hệ số giảm phương sai",
      mcSlope: "Độ dốc Log-Log",
      mcSppCosine: "SPP Cosine đạt đích",
      mcSppMis: "SPP MIS đạt đích",
    },
    exportTab: {
      title: "Bộ Xuất Shader Sản Xuất & Mô Tả Vật Liệu USD",
      subtitle: "Tự động sinh mã nguồn đồng bộ trực tiếp với thông số vi mặt GGX & tán sắc Cauchy",
      glslLabel: "GLSL 450 Core (.frag.glsl)",
      wgslLabel: "WebGPU WGSL (.wgsl)",
      usdLabel: "OpenUSD / MaterialX (.usda)",
      copyBtn: "Sao chép mã",
      copiedBtn: "Đã sao chép",
      downloadBtn: "Tải tệp xuất",
      provenanceTitle: "Thông Tin Hiệu Chuẩn",
      provenanceItems: {
        preset: "Mẫu vật hiện tại",
        f0: "F0 Điện môi cơ sở",
        medium: "Môi trường Cauchy",
        energy: "Bảo toàn năng lượng",
        target: "Định dạng xuất",
      },
      pipelineNotesTitle: "Ghi Chú Tích Hợp Pipeline",
      pipelineNotes: [
        "GLSL 450 tích hợp hàm che khuất Smith GGX chính xác và độ lệch chiết suất RGB Cauchy cho Vulkan/OpenGL.",
        "WebGPU WGSL biên dịch sạch trên Naga/Tint và tách riêng năng lượng lớp phủ bóng Clearcoat.",
        "OpenUSD (.usda) gắn đồng thời UsdPreviewSurface và MaterialX ND_standard_surface kèm dữ liệu Cauchy A/B/C.",
      ],
    },
    shortcuts: {
      btnLabel: "PHÍM TẮT",
      title: "PHÍM TẮT PHÒNG TỐI QUANG HỌC",
      tabs: "Chuyển đổi 4 tab quang học",
      playPause: "Tạm dừng / chạy sân khấu PBR 3D",
      resetCam: "Đặt lại góc camera 3D mượt",
      locale: "Chuyển đổi ngôn ngữ EN / VI",
      legend: "Bật / tắt bảng phím tắt",
      close: "Đóng bảng phím tắt",
    },
    loading: "Đang hiệu chuẩn mô-đun quang học...",
    footerLeft: "LUMINA RAYTRACE PBR v3.0 // PHÒNG LAB GGX + SAH-BVH + QUANG HỌC PHỔ CAUCHY",
    footerRight: "FASTAPI PYTHON 3.12 + REACT 18 THREE.JS // BẢO MẬT CSP NGHIÊM NGẶT",
  },
};
