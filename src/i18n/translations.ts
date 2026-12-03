import {
  AircraftId,
  AppLanguage,
  FlightPhaseStart,
  WeatherPreset,
} from '../types/aviation';

export interface Translations {
  menu: {
    subtitle: string;
    headline: string;
    description: string;
    start: string;
    settings: string;
    about: string;
    fullscreen: string;
    exitFullscreen: string;
    orbitHint: string;
    languageLabel: string;
  };
  settings: {
    title: string;
    closeAria: string;
    languageTitle: string;
    languageDesc: string;
    uiScaleTitle: string;
    uiScalePresets: {
      small: string;
      default: string;
      large: string;
      xlarge: string;
    };
    uiScaleDesc: string;
    unitsTitle: string;
    unitsAviation: string;
    unitsMetric: string;
    graphicsTitle: string;
    satelliteLabel: string;
    satelliteDesc: string;
    on: string;
    off: string;
    cloudLabel: string;
    cloudDesc: string;
    high: string;
    low: string;
    audioTitle: string;
    masterVol: string;
    engineVol: string;
    alertsVol: string;
    controlsTitle: string;
    sensitivity: string;
    gyroLabel: string;
    gyroDesc: string;
    saveClose: string;
  };
  about: {
    title: string;
    closeAria: string;
    techHeading: string;
    techBody: string;
    cockpitHeading: string;
    cockpitBody: string;
    weatherHeading: string;
    weatherBody: string;
    shortcutsHeading: string;
    shortcuts: {
      pitch: string;
      pitchKeys: string;
      roll: string;
      rollKeys: string;
      yaw: string;
      yawKeys: string;
      throttle: string;
      throttleKeys: string;
      gear: string;
      gearKeys: string;
      flaps: string;
      flapsKeys: string;
      brakes: string;
      brakesKeys: string;
      camera: string;
      cameraKeys: string;
    };
    mobileHeading: string;
    mobileBody: string;
    tip: string;
    confirm: string;
  };
  setup: {
    menuBtn: string;
    title: string;
    settingsBtn: string;
    settingsTitle: string;
    launchBtn: string;
    step1: string;
    dragRotateHint: string;
    liveryLabel: string;
    dimensionsLabel: string;
    mtowLabel: string;
    tonsUnit: string;
    cruiseSpeedLabel: string;
    maxRangeLabel: string;
    step2: string;
    phases: Record<FlightPhaseStart, { label: string; desc: string }>;
    step3: string;
    presetMode: string;
    customMode: string;
    depAirportLabel: string;
    arrAirportLabel: string;
    cruiseAltLabel: string;
    depRunwayLabel: string;
    arrRunwayLabel: string;
    distTimeLabel: string;
    minUnit: string;
    realCoordsLabel: string;
    customDesc: (depCity: string, depIcao: string, arrCity: string, arrIcao: string) => string;
    step4: string;
    refreshMetar: string;
    weatherPresets: Record<WeatherPreset, string>;
    windLabel: string;
    tempQnhLabel: string;
    visLabel: string;
    cloudRainLabel: string;
  };
  sim: {
    webglRecoverTitle: string;
    webglRecoverBody: string;
    weatherSelectAria: string;
    weatherShort: Record<WeatherPreset, string>;
    toggleAudio: string;
    toggleTouch: string;
    fullscreenHint: string;
    exitFullscreenHint: string;
    uiScaleTitle: string;
    uiScaleLabel: string;
    settingsTitle: string;
    menuTitle: string;
    menuBtn: string;
    stallAlert: string;
    overspeedAlert: string;
    landingFpm: string;
    clickHint: string;
    showDock: string;
    collapseDock: string;
    camCockpit: string;
    camFirstPerson: string;
    camThirdPerson: string;
    camFree: string;
    subMain: string;
    subFirstOfficer: string;
    subPedestal: string;
    subOverhead: string;
    subWing: string;
    resetView: string;
    rudderHint: string;
    mcduBtn: string;
    mcduTitle: string;
  };
  minimap: {
    openBtn: string;
    openTitle: string;
    hideBtn: string;
    hideTitle: string;
    zoomIn: string;
    zoomOut: string;
    followAircraft: string;
    fitRoute: string;
    expandPanel: string;
    shrinkPanel: string;
  };
  techModal: {
    title: string;
    apTitle: string;
    fmsTitle: (count: number) => string;
    fmsHint: string;
    airspaceSpeed: string;
    openMcduBtn: string;
  };
  fms: {
    subtitleAirbus: string;
    subtitleBoeing: string;
    closeAria: string;
    pendingChanges: string;
    execCommitAirbus: string;
    execCommitBoeing: string;
    erasePending: string;
    tabs: {
      route: string;
      fuel: string;
      perf: string;
    };
    scratchpadHint: string;
    clearScratchpad: string;
    route: {
      flightNum: string;
      dep: string;
      arr: string;
      altn: string;
      cruiseFl: string;
      costIndex: string;
      applyRouteBtn: string;
      legHeader: string;
      ident: string;
      brgDist: string;
      spdAlt: string;
      efob: string;
      actions: string;
      dirTo: string;
      del: string;
      addPlaceholder: string;
      addPosEnd: string;
      addPosBefore: string;
      addBtn: string;
      pbdHint: string;
    };
    fuel: {
      payloadTitle: string;
      payloadKg: string;
      zfwCg: string;
      blockFuel: string;
      taxiFuel: string;
      reservePct: string;
      airborneLockNote: string;
      ledgerTitle: string;
      zfw: string;
      gw: string;
      mtow: string;
      tripFuel: string;
      contingency: string;
      altnFuel: string;
      finalRsv: string;
      efobDest: string;
      extraFuel: string;
      endurance: string;
      statusNominal: string;
      statusLow: string;
      statusOverweight: string;
      refuelPreset: string;
    };
    perf: {
      toTitle: string;
      flapsConfig: string;
      flexTemp: string;
      derateLabel: string;
      runwayCond: string;
      dry: string;
      wet: string;
      thrRedAccel: string;
      calcSyncBtn: string;
      syncedStatus: string;
      pendingSyncStatus: string;
      trimLabel: string;
      toDistLabel: string;
      rwyAvailLabel: string;
      appTitle: string;
      syncWeatherBtn: string;
      windLabel: string;
      qnhTempLabel: string;
      ldgFlaps: string;
      minimums: string;
      autobrake: string;
      ldgDistLabel: string;
      activateApprBtn: string;
      apprActiveStatus: string;
    };
  };
}

const VI: Translations = {
  menu: {
    subtitle: 'Mô phỏng Hàng không Dân dụng 3D',
    headline: 'Trải nghiệm buồng lái thương mại chân thực',
    description:
      'Điều khiển Airbus A320, Boeing 737, Boeing 787-9 Dreamliner và Airbus A321 với khí động học 6 bậc tự do, buồng lái tương tác toàn phần, bản đồ vệ tinh thực tế và thời tiết trực tuyến.',
    start: 'Bắt đầu',
    settings: 'Cài đặt',
    about: 'Giới thiệu',
    fullscreen: 'Toàn màn hình',
    exitFullscreen: 'Thu nhỏ màn hình',
    orbitHint: 'Kéo chuột hoặc chạm để xoay góc nhìn 3D',
    languageLabel: 'English',
  },
  settings: {
    title: 'Cài đặt mô phỏng',
    closeAria: 'Đóng cài đặt',
    languageTitle: 'Ngôn ngữ hiển thị',
    languageDesc: 'Chuyển đổi nhanh giữa Tiếng Việt và English',
    uiScaleTitle: 'Kích cỡ giao diện',
    uiScalePresets: {
      small: 'Nhỏ',
      default: 'Mặc định',
      large: 'Lớn',
      xlarge: 'Rất lớn',
    },
    uiScaleDesc:
      'Điều chỉnh kích thước chữ, nút bấm, HUD, bản đồ thu nhỏ và bảng điều khiển cho điện thoại hoặc màn hình lớn.',
    unitsTitle: 'Đơn vị đo hàng không',
    unitsAviation: 'Quốc tế (Knots / Feet / hPa)',
    unitsMetric: 'Hệ Mét (km/h / Mét)',
    graphicsTitle: 'Đồ họa & Bản đồ vệ tinh',
    satelliteLabel: 'Dữ liệu bản đồ vệ tinh thực tế',
    satelliteDesc: 'Tải ảnh vệ tinh Esri World Imagery theo tọa độ GPS thực',
    on: 'Bật',
    off: 'Tắt',
    cloudLabel: 'Mật độ mây 3D',
    cloudDesc: 'Giảm xuống Thấp để tối ưu hiệu năng trên điện thoại',
    high: 'Cao',
    low: 'Thấp',
    audioTitle: 'Âm thanh buồng lái & Động cơ',
    masterVol: 'Âm lượng tổng',
    engineVol: 'Tiếng động cơ phản lực & Gió',
    alertsVol: 'Cảnh báo GPWS & Công tắc',
    controlsTitle: 'Điều khiển (Máy tính & Điện thoại)',
    sensitivity: 'Độ nhạy cần lái',
    gyroLabel: 'Cảm biến nghiêng điện thoại (Gyroscope)',
    gyroDesc: 'Nghiêng thiết bị di động để điều khiển Pitch & Roll',
    saveClose: 'Lưu & Đóng',
  },
  about: {
    title: 'Giới thiệu & Hướng dẫn bay',
    closeAria: 'Đóng giới thiệu',
    techHeading: 'Công nghệ mô phỏng AeroHorizon 3D',
    techBody:
      'Ứng dụng kết hợp vật lý khí động học 6 bậc tự do (Lift, Drag, Thrust, Weight, hiệu ứng mặt đất và góc tấn Stall), dữ liệu ảnh vệ tinh thực tế từ Esri World Imagery, cùng hệ thống thời tiết thời gian thực qua Open-Meteo (gió, áp suất QNH, tầm nhìn, mây và mưa dông).',
    cockpitHeading: 'Buồng lái 3D tương tác',
    cockpitBody:
      'Nhấp trực tiếp vào các công tắc Overhead (BAT, AVIONICS, Đèn), nút Autopilot FCU (AP1, A/THR, HDG, ALT, V/S, APP), cần gạt càng đáp, cánh tà Flaps, Speedbrake và cần ga Thrust trong buồng lái 3D.',
    weatherHeading: 'Khí động học & Thời tiết thực',
    weatherBody:
      'Mật độ không khí thay đổi theo độ cao chuẩn ISA. Gió cạnh, nhiễu động và áp suất QNH tác động trực tiếp lên lực nâng, đường bay và đồng hồ đo cao độ.',
    shortcutsHeading: 'Phím tắt trên máy tính (Desktop)',
    shortcuts: {
      pitch: 'Ngóc/Chúi mũi (Pitch)',
      pitchKeys: 'W / S hoặc ↑ / ↓',
      roll: 'Nghiêng cánh (Roll)',
      rollKeys: 'A / D hoặc ← / →',
      yaw: 'Bánh lái đuôi (Yaw)',
      yawKeys: 'Q / E',
      throttle: 'Tăng / Giảm ga (Throttle)',
      throttleKeys: 'Shift / Ctrl (hoặc R / F)',
      gear: 'Càng đáp (Landing Gear)',
      gearKeys: 'G',
      flaps: 'Cánh tà (Flaps +/-)',
      flapsKeys: '] / [ (hoặc F1 / F2)',
      brakes: 'Phanh bánh / Đảo chiều',
      brakesKeys: 'Space / X',
      camera: 'Đổi góc Camera (1–5)',
      cameraKeys: 'C hoặc 1 / 2 / 3 / 4 / 5',
    },
    mobileHeading: 'Điều khiển trên điện thoại & Tablet',
    mobileBody:
      'Sử dụng cần lái ảo (Virtual Joystick) ở góc dưới bên trái, thanh trượt ga bên phải và chạm trực tiếp lên màn hình để xoay góc nhìn buồng lái hoặc bấm vào công tắc 3D.',
    tip: 'Mẹo cất cánh: Bật phanh đỗ tắt (Space), hạ Flaps mức 1, đẩy ga 100% TOGA, kéo nhẹ mũi lên khoảng 10° khi đạt tốc độ 145–155 kts và bấm G để thu càng đáp.',
    confirm: 'Đã hiểu',
  },
  setup: {
    menuBtn: 'Menu',
    title: 'Chuẩn bị chuyến bay',
    settingsBtn: 'Cài đặt',
    settingsTitle: 'Cài đặt & Kích cỡ giao diện',
    launchBtn: 'Bắt đầu bay',
    step1: '1. Chọn tàu bay',
    dragRotateHint: 'Kéo để xoay 360°',
    liveryLabel: 'Hãng hàng không (Livery):',
    dimensionsLabel: 'Chiều dài / Sải cánh',
    mtowLabel: 'MTOW',
    tonsUnit: 'tấn',
    cruiseSpeedLabel: 'Tốc độ hành trình',
    maxRangeLabel: 'Tầm bay tối đa',
    step2: '2. Trạng thái bắt đầu',
    phases: {
      [FlightPhaseStart.RUNWAY]: { label: 'Trên đường băng', desc: 'Động cơ sẵn sàng cất cánh' },
      [FlightPhaseStart.COLD_DARK]: { label: 'Cold & Dark', desc: 'Khởi động từ buồng lái tắt' },
      [FlightPhaseStart.APPROACH]: { label: 'Tiếp cận ILS', desc: '4.5 NM trước đường băng hạ cánh' },
      [FlightPhaseStart.CRUISE]: { label: 'Đang bay (8,500 ft)', desc: 'Autopilot hành trình trên không' },
    },
    step3: '3. Chọn sân bay & Lịch trình bay',
    presetMode: 'Lịch trình có sẵn',
    customMode: 'Tự chọn sân bay',
    depAirportLabel: 'Sân bay cất cánh',
    arrAirportLabel: 'Sân bay hạ cánh',
    cruiseAltLabel: 'Độ cao hành trình',
    depRunwayLabel: 'Đường băng cất cánh',
    arrRunwayLabel: 'Đường băng hạ cánh',
    distTimeLabel: 'Cự ly / Thời gian',
    minUnit: 'phút',
    realCoordsLabel: 'Tọa độ bản đồ thực',
    customDesc: (depCity, depIcao, arrCity, arrIcao) =>
      `Lịch trình tùy chỉnh từ ${depCity} (${depIcao}) đến ${arrCity} (${arrIcao}).`,
    step4: '4. Thời tiết thời gian thực',
    refreshMetar: 'Cập nhật METAR',
    weatherPresets: {
      [WeatherPreset.LIVE]: 'Thời gian thực',
      [WeatherPreset.CLEAR]: 'Trời quang',
      [WeatherPreset.SCATTERED]: 'Mây rải rác',
      [WeatherPreset.RAIN]: 'Mưa & Gió',
      [WeatherPreset.STORM]: 'Dông bão',
      [WeatherPreset.FOG]: 'Sương mù',
      [WeatherPreset.SUNSET]: 'Hoàng hôn',
      [WeatherPreset.NIGHT]: 'Ban đêm',
    },
    windLabel: 'Gió',
    tempQnhLabel: 'Nhiệt độ / QNH',
    visLabel: 'Tầm nhìn',
    cloudRainLabel: 'Mây / Mưa',
  },
  sim: {
    webglRecoverTitle: 'Đang khôi phục đồ họa 3D',
    webglRecoverBody: 'WebGL context tạm ngưng. Vui lòng đợi hoặc tải lại chuyến bay.',
    weatherSelectAria: 'Chọn thời tiết',
    weatherShort: {
      [WeatherPreset.LIVE]: 'Thời tiết thực',
      [WeatherPreset.CLEAR]: 'Trời quang',
      [WeatherPreset.SCATTERED]: 'Mây rải rác',
      [WeatherPreset.RAIN]: 'Mưa vừa',
      [WeatherPreset.STORM]: 'Dông bão',
      [WeatherPreset.FOG]: 'Sương mù',
      [WeatherPreset.SUNSET]: 'Hoàng hôn',
      [WeatherPreset.NIGHT]: 'Ban đêm',
    },
    toggleAudio: 'Bật/Tắt âm thanh',
    toggleTouch: 'Bật/Tắt điều khiển cảm ứng',
    fullscreenHint: 'Toàn màn hình (F)',
    exitFullscreenHint: 'Thoát toàn màn hình (F)',
    uiScaleTitle: 'Chỉnh sửa kích cỡ giao diện',
    uiScaleLabel: 'Kích cỡ giao diện',
    settingsTitle: 'Cài đặt',
    menuTitle: 'Về Menu chính',
    menuBtn: 'Menu',
    stallAlert: 'STALL WARNING · HẠ MŨI & TĂNG GA',
    overspeedAlert: 'OVERSPEED VMO · GIẢM GA',
    landingFpm: 'Hạ cánh:',
    clickHint: 'Nhấp:',
    showDock: 'Hiện bảng điều khiển (H)',
    collapseDock: 'Thu gọn (H)',
    camCockpit: 'Buồng lái',
    camFirstPerson: 'Góc nhìn 1',
    camThirdPerson: 'Góc nhìn 3',
    camFree: 'Tự do',
    subMain: 'Cơ trưởng',
    subFirstOfficer: 'Phi công phụ',
    subPedestal: 'Bệ ga',
    subOverhead: 'Trần',
    subWing: 'Cánh',
    resetView: 'Căn giữa góc nhìn (R)',
    rudderHint: 'Kéo trái/phải để lái Rudder — thả ra tự động về trung tâm (Q/E)',
    mcduBtn: 'FMS / MCDU',
    mcduTitle: 'Mở hệ thống quản lý bay FMS / MCDU (M)',
  },
  minimap: {
    openBtn: 'Mở bản đồ 2D',
    openTitle: 'Mở bản đồ thu nhỏ',
    hideBtn: 'Ẩn',
    hideTitle: 'Ẩn bản đồ',
    zoomIn: 'Phóng to bản đồ',
    zoomOut: 'Phóng nhỏ bản đồ',
    followAircraft: 'Theo dõi vị trí máy bay',
    fitRoute: 'Xem toàn bộ đường bay',
    expandPanel: 'Phóng to khung bản đồ',
    shrinkPanel: 'Thu nhỏ khung bản đồ',
  },
  techModal: {
    title: 'Bảng điều khiển kỹ thuật & Hệ thống bay',
    apTitle: 'Bộ điều khiển Autopilot (FCU / MCP & FMS)',
    fmsTitle: (count) => `FMS DIRECT-TO · LỘ TRÌNH (${count} điểm)`,
    fmsHint: 'Nhấp waypoint để bay thẳng (DIR TO)',
    airspaceSpeed: 'IAS / TAS / GS:',
    openMcduBtn: 'Mở MCDU / FMC',
  },
  fms: {
    subtitleAirbus: 'AIRBUS THALES FMGC · MCDU',
    subtitleBoeing: 'BOEING 737-800 NG SMITHS FMC · CDU',
    closeAria: 'Đóng hệ thống FMS',
    pendingChanges: 'TMPY F-PLN / MOD RTE CHƯA XÁC NHẬN',
    execCommitAirbus: 'INSERT* (Xác nhận)',
    execCommitBoeing: 'EXEC (Thực thi)',
    erasePending: 'ERASE (Hủy)',
    tabs: {
      route: 'Phi lộ bay',
      fuel: 'Nhiên liệu & Tải',
      perf: 'Cất & Hạ cánh',
    },
    scratchpadHint: 'Nhập qua phím MCDU hoặc bàn phím rồi nhấn nút LSK hai bên màn hình',
    clearScratchpad: 'Xóa ô nhập',
    route: {
      flightNum: 'Số hiệu chuyến bay',
      dep: 'Sân bay đi',
      arr: 'Sân bay đến',
      altn: 'Dự bị (ALTN)',
      cruiseFl: 'Mực bay (FL)',
      costIndex: 'Cost Index',
      applyRouteBtn: 'Nạp phi lộ tạm (TMPY)',
      legHeader: 'Danh sách điểm bay (Active Legs)',
      ident: 'Điểm',
      brgDist: 'Hướng / Cự ly',
      spdAlt: 'Giới hạn Tốc / Cao',
      efob: 'EFOB',
      actions: 'Thao tác',
      dirTo: 'DIR TO',
      del: 'Xóa',
      addPlaceholder: 'Nhập mã điểm (VD: DAN, VVTS/251/15)',
      addPosEnd: 'Trước điểm đến',
      addPosBefore: 'Sau điểm hiện tại',
      addBtn: 'Chèn điểm',
      pbdHint: 'Hỗ trợ tên VOR/FIX hoặc định dạng ĐIỂM/HƯỚNG/CỰ LY (VD: VVTS/251/15)',
    },
    fuel: {
      payloadTitle: 'Cân bằng Tải trọng & Tiếp nhiên liệu',
      payloadKg: 'Tải thương mại (Payload)',
      zfwCg: 'Trọng tâm ZFWCG (% MAC)',
      blockFuel: 'Nhiên liệu nạp (Block FOB)',
      taxiFuel: 'Nhiên liệu lăn (Taxi)',
      reservePct: 'Dự phòng đường bay (%)',
      airborneLockNote: 'Đang bay trên không: không thể tiếp thêm nhiên liệu (chỉ chỉnh dự phòng).',
      ledgerTitle: 'Dự toán tiêu thụ & Tầm bay',
      zfw: 'Trọng lượng không nhiên liệu (ZFW)',
      gw: 'Tổng trọng lượng (GW)',
      mtow: 'Giới hạn MTOW',
      tripFuel: 'Tiêu thụ chặng (TRIP / ETE)',
      contingency: 'Dự phòng (CONT RSV)',
      altnFuel: 'Bay dự bị (ALTN)',
      finalRsv: 'Dự phòng cuối (FINAL RSV)',
      efobDest: 'Còn lại tại đích (EFOB)',
      extraFuel: 'Nhiên liệu dư (EXTRA)',
      endurance: 'Thời gian bay tối đa',
      statusNominal: 'NHIÊN LIỆU ĐỦ CHUẨN',
      statusLow: 'CẢNH BÁO THIẾU DỰ PHÒNG',
      statusOverweight: 'QUÁ TẢI MTOW',
      refuelPreset: 'Mức nạp nhanh',
    },
    perf: {
      toTitle: 'Thông số Cất cánh (Takeoff Perf)',
      flapsConfig: 'Cấu hình Flaps',
      flexTemp: 'Nhiệt độ FLEX (°C)',
      derateLabel: 'Chế độ lực đẩy N1',
      runwayCond: 'Mặt đường băng',
      dry: 'KHÔ (DRY)',
      wet: 'ƯỚT (WET)',
      thrRedAccel: 'Độ cao giảm ga / tăng tốc',
      calcSyncBtn: 'Tính & Đồng bộ lên PFD',
      syncedStatus: 'ĐÃ ĐỒNG BỘ V1/VR/V2 LÊN PFD',
      pendingSyncStatus: 'CHƯA XÁC NHẬN V-SPEEDS',
      trimLabel: 'Pitch Trim cất cánh',
      toDistLabel: 'Chiều dài chạy đà dự kiến',
      rwyAvailLabel: 'Đường băng khả dụng',
      appTitle: 'Thông số Tiếp cận & Hạ cánh',
      syncWeatherBtn: 'Lấy thời tiết thực',
      windLabel: 'Gió sân bay đích',
      qnhTempLabel: 'Khí áp QNH / Nhiệt độ',
      ldgFlaps: 'Flaps hạ cánh',
      minimums: 'Độ cao quyết định',
      autobrake: 'Phanh tự động (Autobrake)',
      ldgDistLabel: 'Quãng đường hãm phanh',
      activateApprBtn: 'Kích hoạt pha tiếp cận (APPR)',
      apprActiveStatus: 'PHA TIẾP CẬN ĐANG KÍCH HOẠT',
    },
  },
};

const EN: Translations = {
  menu: {
    subtitle: '3D Commercial Flight Simulator',
    headline: 'Realistic commercial cockpit experience',
    description:
      'Fly Airbus A320, Boeing 737, Boeing 787-9 Dreamliner, and Airbus A321 with 6-DOF aerodynamics, a fully interactive 3D cockpit, real satellite terrain, and live weather.',
    start: 'Start Flight',
    settings: 'Settings',
    about: 'About',
    fullscreen: 'Fullscreen',
    exitFullscreen: 'Exit Fullscreen',
    orbitHint: 'Drag mouse or touch to orbit 3D view',
    languageLabel: 'Tiếng Việt',
  },
  settings: {
    title: 'Simulator Settings',
    closeAria: 'Close settings',
    languageTitle: 'Display Language',
    languageDesc: 'Switch between Vietnamese and English UI',
    uiScaleTitle: 'UI Size',
    uiScalePresets: {
      small: 'Small',
      default: 'Default',
      large: 'Large',
      xlarge: 'XL',
    },
    uiScaleDesc:
      'Adjust text, buttons, HUD, 2D minimap, and control panels for phones or large displays.',
    unitsTitle: 'Aviation Units',
    unitsAviation: 'International (Knots / Feet / hPa)',
    unitsMetric: 'Metric (km/h / Meters)',
    graphicsTitle: 'Graphics & Satellite Map',
    satelliteLabel: 'Real-World Satellite Terrain',
    satelliteDesc: 'Stream Esri World Imagery tiles from live GPS coordinates',
    on: 'On',
    off: 'Off',
    cloudLabel: '3D Cloud Density',
    cloudDesc: 'Set to Low for smoother mobile performance',
    high: 'High',
    low: 'Low',
    audioTitle: 'Cockpit & Engine Audio',
    masterVol: 'Master Volume',
    engineVol: 'Jet Engines & Wind',
    alertsVol: 'GPWS Alerts & Switches',
    controlsTitle: 'Controls (Desktop & Mobile)',
    sensitivity: 'Control Sensitivity',
    gyroLabel: 'Mobile Gyroscope Tilt',
    gyroDesc: 'Tilt your mobile device to control Pitch & Roll',
    saveClose: 'Save & Close',
  },
  about: {
    title: 'About & Flight Guide',
    closeAria: 'Close about modal',
    techHeading: 'AeroHorizon 3D Simulation Engine',
    techBody:
      'Combines 6-DOF aerodynamics (Lift, Drag, Thrust, Weight, ground effect, and Stall angle), real Esri World Imagery satellite terrain, and real-time Open-Meteo weather (wind, QNH pressure, visibility, clouds, and storms).',
    cockpitHeading: 'Interactive 3D Cockpit',
    cockpitBody:
      'Click directly on Overhead switches (BAT, AVIONICS, Lights), FCU Autopilot buttons (AP1, A/THR, HDG, ALT, V/S, APP), landing gear lever, flaps, speedbrake, and thrust levers inside the 3D cockpit.',
    weatherHeading: 'Aerodynamics & Live Weather',
    weatherBody:
      'Air density adapts to ISA altitude. Crosswinds, turbulence, and barometric QNH directly affect lift, flight path, and altimeter readings.',
    shortcutsHeading: 'Desktop Keyboard Shortcuts',
    shortcuts: {
      pitch: 'Pitch Up / Down',
      pitchKeys: 'W / S or ↑ / ↓',
      roll: 'Bank Left / Right (Roll)',
      rollKeys: 'A / D or ← / →',
      yaw: 'Rudder Yaw',
      yawKeys: 'Q / E',
      throttle: 'Increase / Decrease Thrust',
      throttleKeys: 'Shift / Ctrl (or R / F)',
      gear: 'Landing Gear',
      gearKeys: 'G',
      flaps: 'Flaps +/-',
      flapsKeys: '] / [ (or F1 / F2)',
      brakes: 'Wheel Brakes / Reverse',
      brakesKeys: 'Space / X',
      camera: 'Switch Camera (1–5)',
      cameraKeys: 'C or 1 / 2 / 3 / 4 / 5',
    },
    mobileHeading: 'Phone & Tablet Controls',
    mobileBody:
      'Use the Virtual Joystick on the bottom-left, throttle slider on the right, and touch/drag the screen to look around the cockpit or tap 3D switches.',
    tip: 'Takeoff Tip: Release parking brake (Space), set Flaps 1, advance thrust to 100% TOGA, rotate smoothly to 10° nose-up at 145–155 kts, and press G for gear up.',
    confirm: 'Got it',
  },
  setup: {
    menuBtn: 'Menu',
    title: 'Flight Preparation',
    settingsBtn: 'Settings',
    settingsTitle: 'Settings & UI Size',
    launchBtn: 'Launch Flight',
    step1: '1. Select Aircraft',
    dragRotateHint: 'Drag to orbit 360°',
    liveryLabel: 'Airline Livery:',
    dimensionsLabel: 'Length / Wingspan',
    mtowLabel: 'MTOW',
    tonsUnit: 'tons',
    cruiseSpeedLabel: 'Cruise Speed',
    maxRangeLabel: 'Max Range',
    step2: '2. Starting State',
    phases: {
      [FlightPhaseStart.RUNWAY]: { label: 'On Runway', desc: 'Engines running, ready for takeoff' },
      [FlightPhaseStart.COLD_DARK]: { label: 'Cold & Dark', desc: 'Start from powered-down cockpit' },
      [FlightPhaseStart.APPROACH]: { label: 'ILS Approach', desc: '4.5 NM final approach to runway' },
      [FlightPhaseStart.CRUISE]: { label: 'In Flight (8,500 ft)', desc: 'Airborne cruise with Autopilot' },
    },
    step3: '3. Airports & Flight Schedule',
    presetMode: 'Preset Schedules',
    customMode: 'Custom Route',
    depAirportLabel: 'Departure Airport',
    arrAirportLabel: 'Arrival Airport',
    cruiseAltLabel: 'Cruise Altitude',
    depRunwayLabel: 'Departure Runway',
    arrRunwayLabel: 'Arrival Runway',
    distTimeLabel: 'Distance / Est. Time',
    minUnit: 'min',
    realCoordsLabel: 'Real-World Coords',
    customDesc: (depCity, depIcao, arrCity, arrIcao) =>
      `Custom flight plan from ${depCity} (${depIcao}) to ${arrCity} (${arrIcao}).`,
    step4: '4. Real-Time Weather',
    refreshMetar: 'Refresh METAR',
    weatherPresets: {
      [WeatherPreset.LIVE]: 'Live Weather',
      [WeatherPreset.CLEAR]: 'Clear Sky',
      [WeatherPreset.SCATTERED]: 'Scattered Clouds',
      [WeatherPreset.RAIN]: 'Rain & Wind',
      [WeatherPreset.STORM]: 'Thunderstorm',
      [WeatherPreset.FOG]: 'Dense Fog',
      [WeatherPreset.SUNSET]: 'Golden Sunset',
      [WeatherPreset.NIGHT]: 'Night Flight',
    },
    windLabel: 'Wind',
    tempQnhLabel: 'Temp / QNH',
    visLabel: 'Visibility',
    cloudRainLabel: 'Clouds / Rain',
  },
  sim: {
    webglRecoverTitle: 'Restoring 3D Graphics',
    webglRecoverBody: 'WebGL context paused temporarily. Please wait or reload flight.',
    weatherSelectAria: 'Select weather',
    weatherShort: {
      [WeatherPreset.LIVE]: 'Live Weather',
      [WeatherPreset.CLEAR]: 'Clear',
      [WeatherPreset.SCATTERED]: 'Scattered',
      [WeatherPreset.RAIN]: 'Moderate Rain',
      [WeatherPreset.STORM]: 'Storm',
      [WeatherPreset.FOG]: 'Fog',
      [WeatherPreset.SUNSET]: 'Sunset',
      [WeatherPreset.NIGHT]: 'Night',
    },
    toggleAudio: 'Toggle Audio',
    toggleTouch: 'Toggle Touch Controls',
    fullscreenHint: 'Fullscreen (F)',
    exitFullscreenHint: 'Exit Fullscreen (F)',
    uiScaleTitle: 'Adjust UI Size',
    uiScaleLabel: 'UI Size',
    settingsTitle: 'Settings',
    menuTitle: 'Main Menu',
    menuBtn: 'Menu',
    stallAlert: 'STALL WARNING · PITCH DOWN & ADD THRUST',
    overspeedAlert: 'OVERSPEED VMO · REDUCE THRUST',
    landingFpm: 'Touchdown:',
    clickHint: 'Click:',
    showDock: 'Show Controls (H)',
    collapseDock: 'Hide (H)',
    camCockpit: 'Cockpit',
    camFirstPerson: '1st Person',
    camThirdPerson: '3rd Person',
    camFree: 'Free Cam',
    subMain: 'Captain',
    subFirstOfficer: 'Co-Pilot',
    subPedestal: 'Pedestal',
    subOverhead: 'Overhead',
    subWing: 'Wing',
    resetView: 'Center View (R)',
    rudderHint: 'Drag left/right for Rudder — auto-centers on release (Q/E)',
    mcduBtn: 'FMS / MCDU',
    mcduTitle: 'Open Flight Management System MCDU / FMC (M)',
  },
  minimap: {
    openBtn: 'Open 2D Map',
    openTitle: 'Open 2D Minimap',
    hideBtn: 'Hide',
    hideTitle: 'Hide Minimap',
    zoomIn: 'Zoom In Map',
    zoomOut: 'Zoom Out Map',
    followAircraft: 'Follow Aircraft',
    fitRoute: 'Fit Entire Route',
    expandPanel: 'Expand Map Panel',
    shrinkPanel: 'Shrink Map Panel',
  },
  techModal: {
    title: 'Technical Avionics & Flight Systems',
    apTitle: 'Autopilot Control Unit (FCU / MCP & FMS)',
    fmsTitle: (count) => `FMS DIRECT-TO · FLIGHT PLAN (${count} wpts)`,
    fmsHint: 'Click waypoint to fly Direct-To (DIR TO)',
    airspaceSpeed: 'IAS / TAS / GS:',
    openMcduBtn: 'Open MCDU / FMC',
  },
  fms: {
    subtitleAirbus: 'AIRBUS THALES FMGC · MCDU',
    subtitleBoeing: 'BOEING 737-800 NG SMITHS FMC · CDU',
    closeAria: 'Close FMS modal',
    pendingChanges: 'PENDING TMPY F-PLN / MOD RTE',
    execCommitAirbus: 'INSERT* (Commit)',
    execCommitBoeing: 'EXEC (Execute)',
    erasePending: 'ERASE',
    tabs: {
      route: 'Flight Plan',
      fuel: 'Fuel & Weight',
      perf: 'Takeoff & Landing',
    },
    scratchpadHint: 'Type via keypad or keyboard, then press a left/right LSK button',
    clearScratchpad: 'Clear Scratchpad',
    route: {
      flightNum: 'Flight Number',
      dep: 'Departure',
      arr: 'Arrival',
      altn: 'Alternate (ALTN)',
      cruiseFl: 'Cruise FL',
      costIndex: 'Cost Index',
      applyRouteBtn: 'Stage Route Edit',
      legHeader: 'Active Flight Plan Legs',
      ident: 'Fix',
      brgDist: 'HDG / Dist',
      spdAlt: 'SPD / ALT Cstr',
      efob: 'EFOB',
      actions: 'Actions',
      dirTo: 'DIR TO',
      del: 'Del',
      addPlaceholder: 'Fix or PBD (e.g. DAN, VVTS/251/15)',
      addPosEnd: 'Before Arrival',
      addPosBefore: 'After Active Leg',
      addBtn: 'Insert Fix',
      pbdHint: 'Supports known VOR/FIX or PLACE/BRG/DIST syntax (e.g. VVTS/251/15)',
    },
    fuel: {
      payloadTitle: 'Payload & Fuel Planning',
      payloadKg: 'Payload Weight',
      zfwCg: 'ZFWCG (% MAC)',
      blockFuel: 'Block Fuel (FOB)',
      taxiFuel: 'Taxi Fuel',
      reservePct: 'Route Reserve (%)',
      airborneLockNote: 'Airborne: fuel upload locked (reserve & alternate planning active).',
      ledgerTitle: 'Fuel Burn & Endurance Prediction',
      zfw: 'Zero Fuel Weight (ZFW)',
      gw: 'Gross Weight (GW)',
      mtow: 'Max Takeoff (MTOW)',
      tripFuel: 'Trip Fuel / ETE',
      contingency: 'Contingency (CONT)',
      altnFuel: 'Alternate (ALTN)',
      finalRsv: 'Final Reserve',
      efobDest: 'Est. Landing Fuel (EFOB)',
      extraFuel: 'Extra / Margin',
      endurance: 'Max Endurance',
      statusNominal: 'FUEL RESERVES NOMINAL',
      statusLow: 'LOW FUEL RESERVE WARNING',
      statusOverweight: 'EXCEEDS MTOW',
      refuelPreset: 'Quick Fuel Presets',
    },
    perf: {
      toTitle: 'Takeoff Performance',
      flapsConfig: 'Takeoff Flaps',
      flexTemp: 'FLEX Temp (°C)',
      derateLabel: 'N1 Thrust Rating',
      runwayCond: 'Runway Surface',
      dry: 'DRY',
      wet: 'WET',
      thrRedAccel: 'THR RED / ACCEL Alt',
      calcSyncBtn: 'Calculate & Sync to PFD',
      syncedStatus: 'V-SPEEDS SYNCED TO PFD',
      pendingSyncStatus: 'V-SPEEDS NOT CONFIRMED',
      trimLabel: 'Takeoff Pitch Trim',
      toDistLabel: 'Est. Takeoff Run',
      rwyAvailLabel: 'Runway Available',
      appTitle: 'Approach & Landing Performance',
      syncWeatherBtn: 'Sync Live WX',
      windLabel: 'Destination Wind',
      qnhTempLabel: 'Dest QNH / Temp',
      ldgFlaps: 'Landing Flaps',
      minimums: 'Decision Minimums',
      autobrake: 'Autobrake Setting',
      ldgDistLabel: 'Landing Distance Req.',
      activateApprBtn: 'Activate Approach Phase',
      apprActiveStatus: 'APPROACH PHASE ACTIVE',
    },
  },
};

const AIRCRAFT_DESC_EN: Record<AircraftId, string> = {
  [AircraftId.A320]:
    'Modern narrow-body jetliner featuring Airbus Fly-by-Wire flight laws, ergonomic Sidestick controls, and signature EIS2 glass avionics.',
  [AircraftId.B737]:
    'Commercial aviation icon equipped with traditional mechanical Yoke controls, split scimitar winglets, classic Boeing flight deck, and crisp aerodynamic handling.',
  [AircraftId.A321]:
    'Stretched high-capacity A320neo variant with high-thrust PW1133G engines, double-slotted flaps, and heavier inertia during takeoff and landing.',
  [AircraftId.B787]:
    'Next-generation composite widebody Dreamliner featuring swept raked wingtips with live aero wing flex, chevron GEnx-1B engines, dual 4-wheel bogies, and a 5-MFD glass flight deck with Captain HUD.',
};

const SCHEDULE_DESC_EN: Record<string, string> = {
  VN240: 'North–South trunk route from Ho Chi Minh City (Tan Son Nhat) to Hanoi (Noi Bai) along Vietnam’s central coast.',
  VN300: 'Long-haul international Boeing 787-9 Dreamliner service from Ho Chi Minh City across the South China Sea to Tokyo Narita.',
  VJ124: 'Medium-haul flight over the Central Highlands approaching Runway 35R at Da Nang Intl.',
  SQ178: 'International sector crossing the Gulf of Thailand from Singapore Changi to Tan Son Nhat.',
  NH204: 'Scenic Tokyo Bay & Mt. Fuji training loop flying the Boeing 737-800.',
  UA738: 'San Francisco Bay & Golden Gate scenic circuit with ILS Runway 28R approach.',
  OE101: 'Challenging Alpine valley approach into Innsbruck surrounded by high mountain terrain.',
};

const COUNTRY_EN: Record<string, string> = {
  'Việt Nam': 'Vietnam',
  Singapore: 'Singapore',
  'Nhật Bản': 'Japan',
  'Hoa Kỳ': 'United States',
  Pháp: 'France',
  Áo: 'Austria',
};

export function getTranslations(lang: AppLanguage): Translations {
  return lang === 'en' ? EN : VI;
}

export function getLocalizedAircraftDesc(id: AircraftId, fallbackVi: string, lang: AppLanguage): string {
  return lang === 'en' ? (AIRCRAFT_DESC_EN[id] ?? fallbackVi) : fallbackVi;
}

export function getLocalizedScheduleDesc(id: string, fallbackVi: string, lang: AppLanguage): string {
  return lang === 'en' ? (SCHEDULE_DESC_EN[id] ?? fallbackVi) : fallbackVi;
}

export function getLocalizedCountry(countryVi: string, lang: AppLanguage): string {
  return lang === 'en' ? (COUNTRY_EN[countryVi] ?? countryVi) : countryVi;
}
