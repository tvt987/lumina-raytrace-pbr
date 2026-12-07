export type Locale = "en" | "vi";

export interface Dictionary {
  brandTitle: string;
  brandSubtitle: string;
  versionBadge: string;
  engineTwinBadge: string;
  nav: {
    bench: string;
    brdf: string;
    bvh: string;
    compare: string;
    export: string;
  };
  headerKpis: {
    f0: string;
    abbe: string;
    beerT: string;
    sahThroughput: string;
    misVrf: string;
  };
  stage: {
    viewportTitle: string;
    cameraLabel: string;
    zoomLabel: string;
    zoomIn: string;
    zoomOut: string;
    zoomHint: string;
    cameraPresets: {
      bench: string;
      prism: string;
      bvh: string;
      top: string;
    };
    lightingAtelier: string;
    lightingObsidian: string;
    wipeLabel: string;
    wipeLeft: string;
    wipeRight: string;
    toggleWipe: string;
    showBvh: string;
    toggleHeatmap: string;
    showRays: string;
    controlsTitle: string;
    collapseRail: string;
    expandRail: string;
    specimenLabel: string;
    specimens: {
      prism: string;
      gold_knot: string;
      titanium_ring: string;
      colorchecker: string;
    };
    opticalMediumLabel: string;
    presetsLabel: string;
    albedoLabel: string;
    roughness: string;
    metalness: string;
    ior: string;
    incidentDeg: string;
    prismApex: string;
    pathLengthMm: string;
    wipeSplit: string;
    bvhDepthLabel: string;
    readouts: {
      f0Dielectric: string;
      peakNdf: string;
      abbeNumber: string;
      beerT550: string;
      tirStatus: string;
      tirActive: string;
      tirClear: string;
      energyStatus: string;
      energyPass: string;
      energyWarn: string;
    };
    fallbackBanner: string;
    btnPause: string;
    btnPlay: string;
    btnResetCam: string;
    pausedGpu: string;
    soundOff: string;
    soundOn: string;
    soundAria: string;
    tourStart: string;
    tourStop: string;
    tourAria: string;
    tourBadge: string;
    tourStops: {
      prism_caustic: string;
      goniometer_detector_carriage: string;
      laser_collimator_rail: string;
      full_optical_bench: string;
    };
    livingLab: {
      barLabel: string;
      badge: string;
      autoOn: string;
      autoOff: string;
      phases: {
        laser_align: string;
        prism_split: string;
        caustic_focus: string;
        spectral_lock: string;
      };
      cues: {
        laser_align: string;
        prism_split: string;
        caustic_focus: string;
        spectral_lock: string;
      };
    };
  };
  brdf: {
    ggxTitle: string;
    ggxSubtitle: string;
    polarTitle: string;
    sliceTitle: string;
    prismTitle: string;
    prismSubtitle: string;
    beerTitle: string;
    beerSubtitle: string;
    opticalMedium: string;
    prismApex: string;
    incidentAngle: string;
    pathThickness: string;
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
      beerT550: string;
      beerOd550: string;
      beerMean: string;
    };
    tableHeaders: {
      wavelength: string;
      ior: string;
      refract: string;
      deviation: string;
      fresnelR: string;
      transmittance: string;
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
    colMemory: string;
    mcTitle: string;
    mcSubtitle: string;
    lightSolidAngle: string;
    powerBeta: string;
    mcUniform: string;
    mcCosine: string;
    mcMis: string;
    mcVrf: string;
    mcSlope: string;
    mcSppCosine: string;
    mcSppMis: string;
  };
  comparator: {
    title: string;
    subtitle: string;
    slotLabel: string;
    applyToBench: string;
    metricF0: string;
    metricAlpha: string;
    metricPeakNdf: string;
    metricAbbe: string;
    metricBeerT: string;
    metricAlbedo: string;
    metricMsBoost: string;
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
    printPdfBtn: string;
    downloadSpecBtn: string;
    provenanceTitle: string;
    provenanceItems: {
      preset: string;
      f0: string;
      medium: string;
      absorption: string;
      energy: string;
      target: string;
    };
    pipelineNotesTitle: string;
    pipelineNotes: string[];
  };
  shortcuts: {
    btnLabel: string;
    title: string;
    cameras: string;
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
    brandSubtitle: "Zeiss Darkroom Optical Bench, Cook-Torrance GGX & Spectral Path-Tracing Studio",
    versionBadge: "WAVE 11",
    engineTwinBadge: "DETERMINISTIC TWIN",
    nav: {
      bench: "3D Bench",
      brdf: "GGX & Prism",
      bvh: "SAH-BVH",
      compare: "Compare",
      export: "Export",
    },
    headerKpis: {
      f0: "F0 Base",
      abbe: "Abbe Vd",
      beerT: "Beer T550",
      sahThroughput: "SAH Speed",
      misVrf: "MIS Gain",
    },
    stage: {
      viewportTitle: "Zeiss M6 Optical Breadboard Photometric Bench",
      cameraLabel: "Camera presets",
      zoomLabel: "Camera zoom",
      zoomIn: "Zoom in",
      zoomOut: "Zoom out",
      zoomHint: "Ctrl+Scroll zoom",
      cameraPresets: {
        bench: "Bench Hero",
        prism: "Prism Macro",
        bvh: "SAH-BVH",
        top: "Top Axis",
      },
      lightingAtelier: "Atelier Lighting",
      lightingObsidian: "Obsidian Lighting",
      wipeLabel: "Single-scatter vs MIS split wipe",
      wipeLeft: "SINGLE-SCATTER GGX",
      wipeRight: "MIS MULTI-BOUNCE REF",
      toggleWipe: "Wipe Split",
      showBvh: "SAH Tree",
      toggleHeatmap: "BVH Heatmap",
      showRays: "Cauchy Rays",
      controlsTitle: "Optical Calibration",
      collapseRail: "Hide Rail",
      expandRail: "Show Rail",
      specimenLabel: "Bench Specimen",
      specimens: {
        prism: "Optical Prism",
        gold_knot: "Gold Knot",
        titanium_ring: "Titanium Ring",
        colorchecker: "ColorChecker",
      },
      opticalMediumLabel: "Prism Cauchy Glass",
      presetsLabel: "Material Presets",
      albedoLabel: "Base Albedo",
      roughness: "Roughness (r)",
      metalness: "Metalness (m)",
      ior: "Refractive Index (IOR)",
      incidentDeg: "Incident Angle (theta_i)",
      prismApex: "Prism Apex Angle",
      pathLengthMm: "Optical Path (mm)",
      wipeSplit: "Wipe Divider (%)",
      bvhDepthLabel: "SAH-BVH Depth",
      readouts: {
        f0Dielectric: "F0 Base",
        peakNdf: "Peak D_GGX",
        abbeNumber: "Abbe Vd",
        beerT550: "T(550nm)",
        tirStatus: "Exit Face",
        tirActive: "TIR ACTIVE",
        tirClear: "TRANSMIT",
        energyStatus: "Energy",
        energyPass: "PASS <= 1.0",
        energyWarn: "CLAMPED",
      },
      fallbackBanner: "WEBGL2 CONTEXT UNAVAILABLE // DETERMINISTIC OPTICS TWIN ACTIVE",
      btnPause: "Pause",
      btnPlay: "Play",
      btnResetCam: "Reset",
      pausedGpu: "PAUSED | 0 GPU",
      soundOff: "Sound: OFF",
      soundOn: "Sound: ON",
      soundAria: "Toggle procedural optical lab audio",
      tourStart: "Tour",
      tourStop: "Stop",
      tourAria: "Toggle 4-stop guided cinematic camera tour",
      tourBadge: "TOUR",
      tourStops: {
        prism_caustic: "Glass Prism & Caustic Dispersion",
        goniometer_detector_carriage: "Motorized Goniometer & Spectral Detector",
        laser_collimator_rail: "Laser Collimator Rail",
        full_optical_bench: "Full Optical Bench",
      },
      livingLab: {
        barLabel: "Optical Bench Living Experiment Director",
        badge: "LIVE LAB",
        autoOn: "Auto: On",
        autoOff: "Auto: Off",
        phases: {
          laser_align: "Laser Align",
          prism_split: "Prism Split",
          caustic_focus: "Caustic Focus",
          spectral_lock: "Spectral Lock",
        },
        cues: {
          laser_align: "MICROMETER ZERO",
          prism_split: "5-BAND RAINBOW",
          caustic_focus: "SPECTRAL SCAN",
          spectral_lock: "COHERENCE LOCKED",
        },
      },
    },
    brdf: {
      ggxTitle: "Cook-Torrance GGX Microfacet BRDF",
      ggxSubtitle: "Trowbridge-Reitz NDF D(h), exact Smith G(v,l) & Schlick Fresnel F(v,h)",
      polarTitle: "Polar Specular Lobe & Incidence Plane",
      sliceTitle: "Angular BRDF & Fresnel Slice (-88 to +88 deg)",
      prismTitle: "Snell Refraction, Cauchy Dispersion & Beer-Lambert Lab",
      prismSubtitle: "Dielectric prism refraction (400-700nm), TIR boundary & exponential spectral attenuation",
      beerTitle: "Beer-Lambert Spectral Transmittance T(lambda) = exp(-sigma_a * d)",
      beerSubtitle: "UV Urbach edge + IR phonon + chromatic band optical attenuation",
      opticalMedium: "Dielectric Prism Medium",
      prismApex: "Prism Apex",
      incidentAngle: "Incident Angle",
      pathThickness: "Path Length (mm)",
      legendSpecular: "Specular GGX",
      legendDiffuse: "Lambert Diffuse",
      legendFresnel: "Schlick Fresnel",
      metrics: {
        alpha: "GGX alpha",
        peakAngle: "Specular Peak",
        fresnelIncident: "Fresnel @ Inc",
        albedoIntegral: "Hemisph. Albedo",
        abbeNumber: "Abbe Vd",
        angularSpread: "400-700nm Fan",
        brewsterAngle: "Brewster Angle",
        criticalAngle: "Critical TIR",
        tirStatus: "Prism Exit",
        tirActive: "TIR ACTIVE",
        tirClear: "TRANSMITTED",
        beerT550: "T @ 550nm",
        beerOd550: "OD @ 550nm",
        beerMean: "Mean T (400-700)",
      },
      tableHeaders: {
        wavelength: "Lambda",
        ior: "n(lam)",
        refract: "Refract",
        deviation: "Dev",
        fresnelR: "Fresnel R",
        transmittance: "Beer T",
        status: "Path",
      },
    },
    bvh: {
      benchTitle: "SAH-BVH Traversal Benchmark (10K to 10M Tris)",
      benchSubtitle: "Binned Surface Area Heuristic C_SAH vs Median-Split vs Brute-Force O(N)",
      triangleBudget: "Triangle Budget",
      sceneSkew: "Spatial Skew",
      cTrav: "AABB Trav Cost",
      cIsect: "Tri Isect Cost",
      maxLeafTris: "Max Leaf Tris",
      rayCoherence: "Ray Coherence",
      scalingChartTitle: "Log-Log Traversal Cost Units (10K to 10M Triangles)",
      strategies: {
        brute_force: "Brute-Force O(N)",
        median_split: "Median-Split BVH",
        sah_bvh: "Binned SAH-BVH",
      },
      colStrategy: "Accelerator",
      colRayBox: "Ray-Box",
      colRayTri: "Ray-Tri",
      colCost: "Cost",
      colMrays: "Mrays/s",
      colSpeedup: "vs Brute",
      colMemory: "RAM",
      mcTitle: "Monte Carlo Variance & Veach MIS Convergence (1 to 4096 SPP)",
      mcSubtitle: "Power Heuristic MIS (GGX VNDF + Area Light) vs Cosine-Weighted & Uniform",
      lightSolidAngle: "Light Solid Angle",
      powerBeta: "MIS Beta",
      mcUniform: "Uniform",
      mcCosine: "Cosine",
      mcMis: "Veach MIS",
      mcVrf: "Variance Gain",
      mcSlope: "Log-Log Slope",
      mcSppCosine: "Cosine SPP",
      mcSppMis: "MIS SPP",
    },
    comparator: {
      title: "3-Material Photometric Preset Comparator",
      subtitle: "Side-by-side Cook-Torrance GGX, Kulla-Conty multi-scatter boost, Abbe Vd & Beer-Lambert T",
      slotLabel: "Slot",
      applyToBench: "Load to Bench",
      metricF0: "Dielectric F0",
      metricAlpha: "GGX alpha",
      metricPeakNdf: "Peak D_GGX",
      metricAbbe: "Abbe Number Vd",
      metricBeerT: "Beer T (550nm)",
      metricAlbedo: "Hemisph. Albedo",
      metricMsBoost: "Multi-Scatter Boost",
    },
    exportTab: {
      title: "Production Shader & A4 Photometric Spec Exporter",
      subtitle: "Calibrated GLSL 450, WebGPU WGSL, OpenUSD MaterialX (.usda) & printable A4 spec dossier",
      glslLabel: "GLSL 450",
      wgslLabel: "WebGPU WGSL",
      usdLabel: "OpenUSD MtlX",
      copyBtn: "Copy Source",
      copiedBtn: "Copied",
      downloadBtn: "Download File",
      printPdfBtn: "Print A4 PDF",
      downloadSpecBtn: "Export Spec JSON",
      provenanceTitle: "Calibration Provenance",
      provenanceItems: {
        preset: "Active Preset",
        f0: "Dielectric F0",
        medium: "Cauchy Medium",
        absorption: "Beer-Lambert T550",
        energy: "BRDF Energy",
        target: "Active Target",
      },
      pipelineNotesTitle: "Photometric Pipeline Notes",
      pipelineNotes: [
        "Single-pass OpticalBrdfWipeGLSL compares Single-Scatter GGX vs Kulla-Conty Multi-Scatter MIS with zero dual-FBO overhead.",
        "Cauchy spectral dispersion rays pierce strictly the dielectric optical prism; opaque gold and titanium specimens exhibit pure microfacet reflection.",
        "Shared tests/golden_vectors.json locks exact numerical parity across TypeScript Vitest and Python FastAPI pytest.",
      ],
    },
    shortcuts: {
      btnLabel: "Keys",
      title: "Optical Studio Shortcuts",
      cameras: "Switch 1-4 camera views",
      playPause: "Play / Pause turntable",
      resetCam: "Reset camera view",
      locale: "Switch EN / VI locale",
      legend: "Toggle shortcut legend",
      close: "Close",
    },
    loading: "Calibrating photometric module...",
    footerLeft: "LUMINA RAYTRACE PBR // ZEISS DARKROOM BENCH + GGX + CAUCHY + BEER-LAMBERT + SAH-BVH",
    footerRight: "FASTAPI PYTHON 3.12 + REACT 18 THREE.JS // ZERO-EVAL STRICT CSP",
  },
  vi: {
    brandTitle: "LUMINA RAYTRACE PBR",
    brandSubtitle: "Bàn Quang Học Zeiss, BRDF Cook-Torrance GGX & Phòng Lab Dò Tia Phổ",
    versionBadge: "WAVE 11",
    engineTwinBadge: "MÔ HÌNH ĐỒNG BỘ",
    nav: {
      bench: "Bàn 3D",
      brdf: "GGX & Phổ",
      bvh: "SAH-BVH",
      compare: "So Sánh",
      export: "Xuất Mã",
    },
    headerKpis: {
      f0: "F0 Gốc",
      abbe: "Abbe Vd",
      beerT: "Beer T550",
      sahThroughput: "Tốc độ SAH",
      misVrf: "Lợi MIS",
    },
    stage: {
      viewportTitle: "Bàn Quang Học M6 Zeiss & Lăng Kính Tán Sắc",
      cameraLabel: "Góc máy",
      zoomLabel: "Thu phóng",
      zoomIn: "Phóng to",
      zoomOut: "Thu nhỏ",
      zoomHint: "Ctrl+Cuộn thu phóng",
      cameraPresets: {
        bench: "Toàn Cảnh",
        prism: "Lăng Kính",
        bvh: "Cây BVH",
        top: "Trục Đỉnh",
      },
      lightingAtelier: "Đèn Softbox",
      lightingObsidian: "Phòng Lab",
      wipeLabel: "Thanh gạt GGX và MIS",
      wipeLeft: "GGX ĐƠN TÁN XẠ",
      wipeRight: "MIS ĐA PHẢN XẠ CHUẨN",
      toggleWipe: "Thanh Gạt",
      showBvh: "Cây SAH",
      toggleHeatmap: "Bản Đồ Nhiệt",
      showRays: "Tia Cauchy",
      controlsTitle: "Hiệu Chỉnh Quang Học",
      collapseRail: "Ẩn Bảng",
      expandRail: "Mở Bảng",
      specimenLabel: "Mẫu Vật Bàn Đo",
      specimens: {
        prism: "Lăng Kính",
        gold_knot: "Nút Vàng",
        titanium_ring: "Vòng Titan",
        colorchecker: "Bảng Màu",
      },
      opticalMediumLabel: "Thủy Tinh Cauchy",
      presetsLabel: "Mẫu Vật Liệu",
      albedoLabel: "Màu Albedo",
      roughness: "Độ Nhám (r)",
      metalness: "Kim Loại (m)",
      ior: "Chiết Suất (IOR)",
      incidentDeg: "Góc Tia Tới",
      prismApex: "Góc Đỉnh Lăng Kính",
      pathLengthMm: "Quang Trình (mm)",
      wipeSplit: "Vị Trí Thanh Gạt (%)",
      bvhDepthLabel: "Độ Sâu SAH-BVH",
      readouts: {
        f0Dielectric: "F0 Gốc",
        peakNdf: "Đỉnh D_GGX",
        abbeNumber: "Abbe Vd",
        beerT550: "T(550nm)",
        tirStatus: "Mặt Thoát",
        tirActive: "PHẢN XẠ TIR",
        tirClear: "TRUYỀN QUA",
        energyStatus: "Năng Lượng",
        energyPass: "ĐẠT <= 1.0",
        energyWarn: "GIỚI HẠN",
      },
      fallbackBanner: "KHÔNG CÓ WEBGL2 // ĐANG CHẠY MÔ HÌNH QUANG HỌC CỤC BỘ",
      btnPause: "Dừng",
      btnPlay: "Chạy",
      btnResetCam: "Đặt Lại",
      pausedGpu: "TẠM DỪNG | 0 GPU",
      soundOff: "Âm: TẮT",
      soundOn: "Âm: BẬT",
      soundAria: "Bật tắt âm thanh phòng quang học",
      tourStart: "Tham Quan",
      tourStop: "Dừng",
      tourAria: "Bật tắt tham quan 4 góc máy quang học",
      tourBadge: "TOUR",
      tourStops: {
        prism_caustic: "Lăng Kính & Tụ Quang Tán Sắc",
        goniometer_detector_carriage: "Goniometer Cơ Giới & Đầu Dò Quang Phổ",
        laser_collimator_rail: "Đường Ray Chuẩn Trực Laser",
        full_optical_bench: "Toàn Cảnh Bàn Quang Học",
      },
      livingLab: {
        barLabel: "Điều Khiển Thí Nghiệm Quang Học Sống",
        badge: "LAB SỐNG",
        autoOn: "Tự Động: Bật",
        autoOff: "Tự Động: Tắt",
        phases: {
          laser_align: "Căn Chỉnh Tia Laser",
          prism_split: "Tán Sắc Quang Phổ",
          caustic_focus: "Hội Tụ Tụ Quang PBR",
          spectral_lock: "Chốt Chuẩn Quang Học",
        },
        cues: {
          laser_align: "CHỈNH VI CẤP",
          prism_split: "PHỔ 5 DẢI MÀU",
          caustic_focus: "QUÉT ĐẦU DÒ PHỔ",
          spectral_lock: "KHÓA ĐỒNG BỘ",
        },
      },
    },
    brdf: {
      ggxTitle: "Phân Tích BRDF Vi Mặt Cook-Torrance GGX",
      ggxSubtitle: "Hàm phân bố D(h), che khuất Smith G(v,l) và phản xạ Fresnel Schlick",
      polarTitle: "Thùy Phản Xạ Cực GGX & Mặt Phẳng Tới",
      sliceTitle: "Đường Cong BRDF & Fresnel (-88 đến +88 độ)",
      prismTitle: "Khúc Xạ Snell, Tán Sắc Cauchy & Hấp Thụ Beer-Lambert",
      prismSubtitle: "Lăng kính điện môi (400-700nm), ngưỡng TIR & suy hao quang học theo độ dày",
      beerTitle: "Độ Truyền Qua Phổ Beer-Lambert T(lambda) = exp(-sigma_a * d)",
      beerSubtitle: "Bờ hấp thụ UV Urbach + IR phonon + dải hấp thụ màu thủy tinh quang học",
      opticalMedium: "Môi Trường Lăng Kính",
      prismApex: "Góc Đỉnh",
      incidentAngle: "Góc Tia Tới",
      pathThickness: "Độ Dày (mm)",
      legendSpecular: "Phản Xạ GGX",
      legendDiffuse: "Khuếch Tán",
      legendFresnel: "Fresnel",
      metrics: {
        alpha: "Hệ số alpha",
        peakAngle: "Góc Đỉnh",
        fresnelIncident: "Fresnel Tới",
        albedoIntegral: "Albedo Bán Cầu",
        abbeNumber: "Chỉ Số Abbe",
        angularSpread: "Trải Phổ",
        brewsterAngle: "Góc Brewster",
        criticalAngle: "Góc Giới Hạn",
        tirStatus: "Mặt Thoát",
        tirActive: "PHẢN XẠ TIR",
        tirClear: "TRUYỀN QUA",
        beerT550: "T tại 550nm",
        beerOd550: "Mật Độ OD",
        beerMean: "T Trung Bình",
      },
      tableHeaders: {
        wavelength: "Bước Sóng",
        ior: "n(lam)",
        refract: "Khúc Xạ",
        deviation: "Lệch",
        fresnelR: "Fresnel R",
        transmittance: "Beer T",
        status: "Trạng Thái",
      },
    },
    bvh: {
      benchTitle: "Đo Hiệu Năng SAH-BVH (10K đến 10M Tam Giác)",
      benchSubtitle: "So sánh chi phí SAH-BVH phân thùng với Chia Trung Vị và Vét Cạn O(N)",
      triangleBudget: "Số Tam Giác",
      sceneSkew: "Độ Lệch Cảnh",
      cTrav: "Chi Phí Hộp",
      cIsect: "Chi Phí Tam Giác",
      maxLeafTris: "Tam Giác Lá",
      rayCoherence: "Độ Đồng Bộ Tia",
      scalingChartTitle: "Biểu Đồ Log-Log Chi Phí Duyệt Tia (10K đến 10M)",
      strategies: {
        brute_force: "Vét Cạn O(N)",
        median_split: "BVH Trung Vị",
        sah_bvh: "SAH-BVH",
      },
      colStrategy: "Bộ Tăng Tốc",
      colRayBox: "Cắt Hộp",
      colRayTri: "Cắt Tam Giác",
      colCost: "Chi Phí",
      colMrays: "Mrays/s",
      colSpeedup: "vs Vét Cạn",
      colMemory: "RAM",
      mcTitle: "Hội Tụ Phương Sai Monte Carlo & Veach MIS (1 đến 4096 SPP)",
      mcSubtitle: "Lấy mẫu đa trọng số MIS (GGX VNDF + Đèn Diện) so với Cosine và Đều",
      lightSolidAngle: "Góc Khối Đèn",
      powerBeta: "Số Mũ MIS",
      mcUniform: "Đều",
      mcCosine: "Cosine",
      mcMis: "Veach MIS",
      mcVrf: "Giảm Phương Sai",
      mcSlope: "Độ Dốc Log",
      mcSppCosine: "SPP Cosine",
      mcSppMis: "SPP MIS",
    },
    comparator: {
      title: "So Sánh 3 Mẫu Vật Liệu Quang Học",
      subtitle: "Đối chiếu Cook-Torrance GGX, bù năng lượng Kulla-Conty, Abbe Vd & truyền qua Beer-Lambert",
      slotLabel: "Mẫu",
      applyToBench: "Nạp Lên Bàn",
      metricF0: "F0 Điện Môi",
      metricAlpha: "Hệ số alpha",
      metricPeakNdf: "Đỉnh D_GGX",
      metricAbbe: "Chỉ số Abbe Vd",
      metricBeerT: "Beer T (550nm)",
      metricAlbedo: "Albedo Bán Cầu",
      metricMsBoost: "Bù Đa Tán Xạ",
    },
    exportTab: {
      title: "Xuất Shader Sản Xuất & Hồ Sơ Kỹ Thuật A4 PDF",
      subtitle: "Sinh mã GLSL 450, WebGPU WGSL, OpenUSD MaterialX (.usda) & in phiếu quang học A4",
      glslLabel: "GLSL 450",
      wgslLabel: "WebGPU WGSL",
      usdLabel: "OpenUSD MtlX",
      copyBtn: "Sao Chép",
      copiedBtn: "Đã Chép",
      downloadBtn: "Tải Tệp",
      printPdfBtn: "In PDF A4",
      downloadSpecBtn: "Tải Spec JSON",
      provenanceTitle: "Thông Tin Hiệu Chuẩn",
      provenanceItems: {
        preset: "Mẫu Hiện Tại",
        f0: "F0 Điện Môi",
        medium: "Môi Trường Cauchy",
        absorption: "Beer-Lambert T550",
        energy: "Bảo Toàn BRDF",
        target: "Định Dạng Xuất",
      },
      pipelineNotesTitle: "Ghi Chú Tích Hợp",
      pipelineNotes: [
        "Shader đơn lượt OpticalBrdfWipeGLSL đối chiếu GGX đơn tán xạ và MIS đa phản xạ không tốn FBO kép.",
        "Chùm tia tán sắc Cauchy chỉ xuyên qua lăng kính điện môi; vàng và titan chỉ có phản xạ vi mặt GGX.",
        "Tệp tests/golden_vectors.json khóa đồng nhất toán học giữa TypeScript Vitest và Python FastAPI pytest.",
      ],
    },
    shortcuts: {
      btnLabel: "Phím",
      title: "Phím Tắt Phòng Quang Học",
      cameras: "Chuyển 4 góc máy (1-4)",
      playPause: "Chạy / Dừng xoay mẫu",
      resetCam: "Đặt lại góc nhìn",
      locale: "Đổi ngôn ngữ EN / VI",
      legend: "Mở / Đóng bảng phím",
      close: "Đóng",
    },
    loading: "Đang hiệu chuẩn mô-đun quang học...",
    footerLeft: "LUMINA RAYTRACE PBR // BÀN QUANG HỌC ZEISS + GGX + CAUCHY + BEER-LAMBERT + SAH-BVH",
    footerRight: "FASTAPI PYTHON 3.12 + REACT 18 THREE.JS // BẢO MẬT CSP NGHIÊM NGẶT",
  },
};
