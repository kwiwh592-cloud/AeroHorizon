import {
  AircraftId,
  AircraftSpec,
  Airport,
  AirportRunway,
  FlightSchedule,
  Waypoint,
} from '../types/aviation';

export const AIRCRAFT_FLEET: Record<AircraftId, AircraftSpec> = {
  [AircraftId.A320]: {
    id: AircraftId.A320,
    name: 'Airbus A320neo',
    manufacturer: 'Airbus',
    variant: 'A320-251N · CFM LEAP-1A',
    description:
      'Dòng tàu bay thân hẹp tầm trung hiện đại bậc nhất với hệ thống điều khiển Fly-by-Wire, cần điều khiển Sidestick và màn hình EFIS đặc trưng của Airbus.',
    cockpitType: 'airbus_sidestick',
    lengthM: 37.57,
    wingspanM: 35.8,
    wingAreaM2: 124,
    fuselageRadiusM: 1.98,
    tailHeightM: 11.76,
    emptyMassKg: 44300,
    maxFuelKg: 21000,
    maxTakeoffMassKg: 79000,
    maxThrustN: 241000,
    cruiseMach: 0.78,
    vMoKts: 350,
    vStallCleanKts: 132,
    vStallFullFlapKts: 106,
    vRotateKts: 142,
    vRefKts: 134,
    rangeKm: 6300,
    serviceCeilingFt: 39800,
    cl0: 0.24,
    clAlpha: 5.1,
    clMaxClean: 1.48,
    clMaxFlapsFull: 2.38,
    cd0: 0.021,
    inducedDragFactor: 0.043,
    pitchAuthority: 1.15,
    rollAuthority: 1.45,
    yawAuthority: 0.75,
    enginesLabel: '2 × CFM International LEAP-1A26',
    liveries: [
      {
        id: 'vna',
        name: 'Vietnam Airlines',
        fuselageColor: '#005c7a',
        tailColor: '#00526e',
        accentColor: '#e5a93b',
        secondaryAccentColor: '#f8fafc',
        engineColor: '#005c7a',
        bellyColor: '#dce4ec',
        textColor: '#f3c352',
        registration: 'VN-A320',
        pattern: 'vna_lotus',
      },
      {
        id: 'vj',
        name: 'Vietjet Air',
        fuselageColor: '#f8fafc',
        tailColor: '#dc2626',
        accentColor: '#facc15',
        secondaryAccentColor: '#dc2626',
        engineColor: '#dc2626',
        bellyColor: '#e2e8f0',
        textColor: '#dc2626',
        registration: 'VN-A688',
        pattern: 'vj_ribbon',
      },
      {
        id: 'sq',
        name: 'Singapore Airlines',
        fuselageColor: '#f8fafc',
        tailColor: '#0f234b',
        accentColor: '#eab308',
        secondaryAccentColor: '#0f234b',
        engineColor: '#0f234b',
        bellyColor: '#cbd5e1',
        textColor: '#0f234b',
        registration: '9V-SQA',
        pattern: 'sq_kris',
      },
      {
        id: 'airbus_house',
        name: 'Airbus neo House',
        fuselageColor: '#f8fafc',
        tailColor: '#0f2d6b',
        accentColor: '#0ea5e9',
        secondaryAccentColor: '#38bdf8',
        engineColor: '#0f2d6b',
        bellyColor: '#cbd5e1',
        textColor: '#0f2d6b',
        registration: 'F-WWBA',
        cockpitMask: true,
        pattern: 'airbus_wave',
      },
    ],
  },
  [AircraftId.B737]: {
    id: AircraftId.B737,
    name: 'Boeing 737-800 NG',
    manufacturer: 'Boeing',
    variant: '737-800 · CFM56-7B26',
    description:
      'Biểu tượng hàng không thương mại với cần lái Yoke cơ học truyền thống, cánh Winglet vểnh kép, buồng lái EICAS/EFIS cổ điển và phản hồi khí động học sắc nét.',
    cockpitType: 'boeing_yoke',
    lengthM: 39.47,
    wingspanM: 35.79,
    wingAreaM2: 124.6,
    fuselageRadiusM: 1.88,
    tailHeightM: 12.55,
    emptyMassKg: 41413,
    maxFuelKg: 20894,
    maxTakeoffMassKg: 79015,
    maxThrustN: 234000,
    cruiseMach: 0.785,
    vMoKts: 340,
    vStallCleanKts: 136,
    vStallFullFlapKts: 110,
    vRotateKts: 146,
    vRefKts: 138,
    rangeKm: 5436,
    serviceCeilingFt: 41000,
    cl0: 0.22,
    clAlpha: 4.95,
    clMaxClean: 1.44,
    clMaxFlapsFull: 2.32,
    cd0: 0.022,
    inducedDragFactor: 0.045,
    pitchAuthority: 1.25,
    rollAuthority: 1.55,
    yawAuthority: 0.8,
    enginesLabel: '2 × CFM56-7B26 Turbofan',
    liveries: [
      {
        id: 'boeing_house',
        name: 'Boeing Dreamliner Blue',
        fuselageColor: '#f8fafc',
        tailColor: '#1d4ed8',
        accentColor: '#38bdf8',
        secondaryAccentColor: '#1e40af',
        engineColor: '#1d4ed8',
        bellyColor: '#cbd5e1',
        textColor: '#1e3a8a',
        registration: 'N737BX',
        pattern: 'boeing_swoosh',
      },
      {
        id: 'ana',
        name: 'All Nippon Airways',
        fuselageColor: '#f8fafc',
        tailColor: '#0c2340',
        accentColor: '#0284c7',
        secondaryAccentColor: '#38bdf8',
        engineColor: '#f1f5f9',
        bellyColor: '#cbd5e1',
        textColor: '#0c2340',
        registration: 'JA73AN',
        pattern: 'ana_triton',
      },
      {
        id: 'united',
        name: 'Pacific Star',
        fuselageColor: '#f1f5f9',
        tailColor: '#0f2942',
        accentColor: '#0ea5e9',
        secondaryAccentColor: '#f59e0b',
        engineColor: '#0f2942',
        bellyColor: '#0f2942',
        textColor: '#0f2942',
        registration: 'N372PS',
        pattern: 'pacific_globe',
      },
    ],
  },
  [AircraftId.A321]: {
    id: AircraftId.A321,
    name: 'Airbus A321neo',
    manufacturer: 'Airbus',
    variant: 'A321-271NX · PW1133G',
    description:
      'Phiên bản thân dài sức chở lớn của dòng A320 với lực đẩy vượt trội, cánh tà hai rãnh hiệu suất cao và quán tính lớn hơn trong các pha cất hạ cánh.',
    cockpitType: 'airbus_sidestick',
    lengthM: 44.51,
    wingspanM: 35.8,
    wingAreaM2: 128,
    fuselageRadiusM: 1.98,
    tailHeightM: 11.76,
    emptyMassKg: 50100,
    maxFuelKg: 26730,
    maxTakeoffMassKg: 97000,
    maxThrustN: 294000,
    cruiseMach: 0.79,
    vMoKts: 350,
    vStallCleanKts: 140,
    vStallFullFlapKts: 112,
    vRotateKts: 152,
    vRefKts: 142,
    rangeKm: 7400,
    serviceCeilingFt: 39800,
    cl0: 0.25,
    clAlpha: 5.15,
    clMaxClean: 1.5,
    clMaxFlapsFull: 2.48,
    cd0: 0.023,
    inducedDragFactor: 0.044,
    pitchAuthority: 1.02,
    rollAuthority: 1.32,
    yawAuthority: 0.72,
    enginesLabel: '2 × Pratt & Whitney PW1133G-JM',
    liveries: [
      {
        id: 'vna_321',
        name: 'Vietnam Airlines Lotus',
        fuselageColor: '#005c7a',
        tailColor: '#00526e',
        accentColor: '#e5a93b',
        secondaryAccentColor: '#f8fafc',
        engineColor: '#005c7a',
        bellyColor: '#dce4ec',
        textColor: '#f3c352',
        registration: 'VN-A321',
        pattern: 'vna_lotus',
      },
      {
        id: 'bamboo',
        name: 'Bamboo Airways',
        fuselageColor: '#f8fafc',
        tailColor: '#0284c7',
        accentColor: '#15803d',
        secondaryAccentColor: '#22c55e',
        engineColor: '#15803d',
        bellyColor: '#dce4ec',
        textColor: '#15803d',
        registration: 'VN-A588',
        cockpitMask: true,
        pattern: 'bamboo_leaf',
      },
      {
        id: 'lufthansa',
        name: 'EuroExpress',
        fuselageColor: '#f8fafc',
        tailColor: '#0b1f3a',
        accentColor: '#f59e0b',
        secondaryAccentColor: '#1e3a8a',
        engineColor: '#f8fafc',
        bellyColor: '#cbd5e1',
        textColor: '#0b1f3a',
        registration: 'D-AEEA',
        cockpitMask: true,
        pattern: 'euro_crest',
      },
    ],
  },
  [AircraftId.B787]: {
    id: AircraftId.B787,
    name: 'Boeing 787-9 Dreamliner',
    manufacturer: 'Boeing',
    variant: '787-9 · GEnx-1B74',
    description:
      'Máy bay thân rộng đường dài thế hệ mới với vật liệu composite nhẹ, cánh uốn cong khí động học cùng đầu cánh raked wingtip, động cơ vỏ răng cưa giảm ồn và buồng lái 5 màn hình kính rộng kèm HUD.',
    cockpitType: 'boeing_yoke',
    lengthM: 62.81,
    wingspanM: 60.12,
    wingAreaM2: 377,
    fuselageRadiusM: 2.88,
    tailHeightM: 17.02,
    emptyMassKg: 128850,
    maxFuelKg: 101500,
    maxTakeoffMassKg: 254011,
    maxThrustN: 658000,
    cruiseMach: 0.85,
    vMoKts: 360,
    vStallCleanKts: 144,
    vStallFullFlapKts: 116,
    vRotateKts: 156,
    vRefKts: 144,
    rangeKm: 14010,
    serviceCeilingFt: 43100,
    cl0: 0.24,
    clAlpha: 5.25,
    clMaxClean: 1.54,
    clMaxFlapsFull: 2.46,
    cd0: 0.019,
    inducedDragFactor: 0.036,
    pitchAuthority: 0.96,
    rollAuthority: 1.12,
    yawAuthority: 0.68,
    enginesLabel: '2 × GE Aviation GEnx-1B74',
    liveries: [
      {
        id: 'vna_787',
        name: 'Vietnam Airlines 787',
        fuselageColor: '#005c7a',
        tailColor: '#00526e',
        accentColor: '#e5a93b',
        secondaryAccentColor: '#f8fafc',
        engineColor: '#005c7a',
        bellyColor: '#dce4ec',
        textColor: '#f3c352',
        registration: 'VN-A868',
        pattern: 'vna_lotus',
      },
      {
        id: 'b787_house',
        name: 'Boeing Dreamliner',
        fuselageColor: '#f8fafc',
        tailColor: '#0b2545',
        accentColor: '#0284c7',
        secondaryAccentColor: '#38bdf8',
        engineColor: '#0b2545',
        bellyColor: '#cbd5e1',
        textColor: '#0b2545',
        registration: 'N7879',
        cockpitMask: true,
        pattern: 'b787_house',
      },
      {
        id: 'ana_787',
        name: 'All Nippon Airways',
        fuselageColor: '#f8fafc',
        tailColor: '#0c2340',
        accentColor: '#0284c7',
        secondaryAccentColor: '#38bdf8',
        engineColor: '#f1f5f9',
        bellyColor: '#cbd5e1',
        textColor: '#0c2340',
        registration: 'JA873A',
        pattern: 'ana_triton',
      },
      {
        id: 'sq_787',
        name: 'Singapore Airlines',
        fuselageColor: '#f8fafc',
        tailColor: '#0f234b',
        accentColor: '#eab308',
        secondaryAccentColor: '#0f234b',
        engineColor: '#0f234b',
        bellyColor: '#cbd5e1',
        textColor: '#0f234b',
        registration: '9V-SCA',
        pattern: 'sq_kris',
      },
    ],
  },
};

export const AIRPORTS: Airport[] = [
  {
    icao: 'VVTS',
    iata: 'SGN',
    name: 'Tân Sơn Nhất Intl',
    city: 'TP. Hồ Chí Minh',
    country: 'Việt Nam',
    lat: 10.8188,
    lon: 106.6519,
    elevationFt: 33,
    runwayHeadingDeg: 251,
    runwayName: '25L',
    runwayLengthM: 3800,
    ilsFreq: '110.50',
    runways: [
      { id: '25L', headingDeg: 251, lengthM: 3800, widthM: 45, ilsFreq: '110.50', hasIls: true, offsetEastM: 0, offsetNorthM: 0, reciprocalId: '07R' },
      { id: '07R', headingDeg: 71, lengthM: 3800, widthM: 45, ilsFreq: '109.50', hasIls: true, offsetEastM: 0, offsetNorthM: 0, reciprocalId: '25L' },
      { id: '25R', headingDeg: 251, lengthM: 3048, widthM: 45, ilsFreq: '108.90', hasIls: true, offsetEastM: -119, offsetNorthM: 345, reciprocalId: '07L' },
      { id: '07L', headingDeg: 71, lengthM: 3048, widthM: 45, ilsFreq: '108.30', hasIls: true, offsetEastM: -119, offsetNorthM: 345, reciprocalId: '25R' },
    ],
  },
  {
    icao: 'VVNB',
    iata: 'HAN',
    name: 'Nội Bài Intl',
    city: 'Hà Nội',
    country: 'Việt Nam',
    lat: 21.2212,
    lon: 105.8072,
    elevationFt: 39,
    runwayHeadingDeg: 111,
    runwayName: '11R',
    runwayLengthM: 3800,
    ilsFreq: '108.30',
    runways: [
      { id: '11R', headingDeg: 111, lengthM: 3800, widthM: 45, ilsFreq: '108.30', hasIls: true, offsetEastM: 0, offsetNorthM: 0, reciprocalId: '29L' },
      { id: '29L', headingDeg: 291, lengthM: 3800, widthM: 45, ilsFreq: '110.10', hasIls: true, offsetEastM: 0, offsetNorthM: 0, reciprocalId: '11R' },
      { id: '11L', headingDeg: 111, lengthM: 3200, widthM: 45, ilsFreq: '111.30', hasIls: true, offsetEastM: 90, offsetNorthM: 233, reciprocalId: '29R' },
      { id: '29R', headingDeg: 291, lengthM: 3200, widthM: 45, ilsFreq: '109.70', hasIls: true, offsetEastM: 90, offsetNorthM: 233, reciprocalId: '11L' },
    ],
  },
  {
    icao: 'VVDN',
    iata: 'DAD',
    name: 'Đà Nẵng Intl',
    city: 'Đà Nẵng',
    country: 'Việt Nam',
    lat: 16.0439,
    lon: 108.1994,
    elevationFt: 33,
    runwayHeadingDeg: 352,
    runwayName: '35R',
    runwayLengthM: 3048,
    ilsFreq: '109.90',
    runways: [
      { id: '35R', headingDeg: 352, lengthM: 3048, widthM: 45, ilsFreq: '109.90', hasIls: true, offsetEastM: 0, offsetNorthM: 0, reciprocalId: '17L' },
      { id: '17L', headingDeg: 172, lengthM: 3048, widthM: 45, ilsFreq: '109.10', hasIls: true, offsetEastM: 0, offsetNorthM: 0, reciprocalId: '35R' },
      { id: '35L', headingDeg: 352, lengthM: 3500, widthM: 45, ilsFreq: '110.90', hasIls: true, offsetEastM: -213, offsetNorthM: -30, reciprocalId: '17R' },
      { id: '17R', headingDeg: 172, lengthM: 3500, widthM: 45, ilsFreq: '108.50', hasIls: true, offsetEastM: -213, offsetNorthM: -30, reciprocalId: '35L' },
    ],
  },
  {
    icao: 'WSSS',
    iata: 'SIN',
    name: 'Singapore Changi',
    city: 'Singapore',
    country: 'Singapore',
    lat: 1.3644,
    lon: 103.9915,
    elevationFt: 22,
    runwayHeadingDeg: 23,
    runwayName: '02C',
    runwayLengthM: 4000,
    ilsFreq: '108.90',
    runways: [
      { id: '02C', headingDeg: 23, lengthM: 4000, widthM: 60, ilsFreq: '108.90', hasIls: true, offsetEastM: 0, offsetNorthM: 0, reciprocalId: '20C' },
      { id: '20C', headingDeg: 203, lengthM: 4000, widthM: 60, ilsFreq: '109.70', hasIls: true, offsetEastM: 0, offsetNorthM: 0, reciprocalId: '02C' },
      { id: '02L', headingDeg: 23, lengthM: 4000, widthM: 60, ilsFreq: '110.90', hasIls: true, offsetEastM: -331, offsetNorthM: 141, reciprocalId: '20R' },
      { id: '20R', headingDeg: 203, lengthM: 4000, widthM: 60, ilsFreq: '108.30', hasIls: true, offsetEastM: -331, offsetNorthM: 141, reciprocalId: '02L' },
      { id: '02R', headingDeg: 23, lengthM: 4000, widthM: 60, ilsFreq: '110.10', hasIls: true, offsetEastM: 1105, offsetNorthM: -469, reciprocalId: '20L' },
      { id: '20L', headingDeg: 203, lengthM: 4000, widthM: 60, ilsFreq: '111.50', hasIls: true, offsetEastM: 1105, offsetNorthM: -469, reciprocalId: '02R' },
    ],
  },
  {
    icao: 'RJTT',
    iata: 'HND',
    name: 'Tokyo Haneda Intl',
    city: 'Tokyo',
    country: 'Nhật Bản',
    lat: 35.5494,
    lon: 139.7798,
    elevationFt: 21,
    runwayHeadingDeg: 337,
    runwayName: '34R',
    runwayLengthM: 3360,
    ilsFreq: '108.90',
    runways: [
      { id: '34R', headingDeg: 337, lengthM: 3360, widthM: 60, ilsFreq: '108.90', hasIls: true, offsetEastM: 0, offsetNorthM: 0, reciprocalId: '16L' },
      { id: '16L', headingDeg: 157, lengthM: 3360, widthM: 60, ilsFreq: '110.50', hasIls: true, offsetEastM: 0, offsetNorthM: 0, reciprocalId: '34R' },
      { id: '34L', headingDeg: 337, lengthM: 3000, widthM: 60, ilsFreq: '111.50', hasIls: true, offsetEastM: -1012, offsetNorthM: -430, reciprocalId: '16R' },
      { id: '16R', headingDeg: 157, lengthM: 3000, widthM: 60, ilsFreq: '109.90', hasIls: true, offsetEastM: -1012, offsetNorthM: -430, reciprocalId: '34L' },
      { id: '05', headingDeg: 47, lengthM: 2500, widthM: 60, ilsFreq: '111.70', hasIls: true, offsetEastM: 650, offsetNorthM: -1650, reciprocalId: '23' },
      { id: '23', headingDeg: 227, lengthM: 2500, widthM: 60, ilsFreq: '111.90', hasIls: true, offsetEastM: 650, offsetNorthM: -1650, reciprocalId: '05' },
      { id: '04', headingDeg: 42, lengthM: 2500, widthM: 60, ilsFreq: '109.30', hasIls: true, offsetEastM: -650, offsetNorthM: -1250, reciprocalId: '22' },
      { id: '22', headingDeg: 222, lengthM: 2500, widthM: 60, ilsFreq: '109.50', hasIls: true, offsetEastM: -650, offsetNorthM: -1250, reciprocalId: '04' },
    ],
  },
  {
    icao: 'KSFO',
    iata: 'SFO',
    name: 'San Francisco Intl',
    city: 'San Francisco',
    country: 'Hoa Kỳ',
    lat: 37.6213,
    lon: -122.379,
    elevationFt: 13,
    runwayHeadingDeg: 284,
    runwayName: '28R',
    runwayLengthM: 3618,
    ilsFreq: '111.70',
    runways: [
      { id: '28R', headingDeg: 284, lengthM: 3618, widthM: 60, ilsFreq: '111.70', hasIls: true, offsetEastM: 0, offsetNorthM: 0, reciprocalId: '10L' },
      { id: '10L', headingDeg: 104, lengthM: 3618, widthM: 60, ilsFreq: '109.55', hasIls: true, offsetEastM: 0, offsetNorthM: 0, reciprocalId: '28R' },
      { id: '28L', headingDeg: 284, lengthM: 3469, widthM: 60, ilsFreq: '109.55', hasIls: true, offsetEastM: -55, offsetNorthM: -222, reciprocalId: '10R' },
      { id: '10R', headingDeg: 104, lengthM: 3469, widthM: 60, ilsFreq: '110.75', hasIls: true, offsetEastM: -55, offsetNorthM: -222, reciprocalId: '28L' },
      { id: '01R', headingDeg: 14, lengthM: 2636, widthM: 60, ilsFreq: '110.30', hasIls: true, offsetEastM: -420, offsetNorthM: -60, reciprocalId: '19L' },
      { id: '19L', headingDeg: 194, lengthM: 2636, widthM: 60, ilsFreq: '108.90', hasIls: true, offsetEastM: -420, offsetNorthM: -60, reciprocalId: '01R' },
      { id: '01L', headingDeg: 14, lengthM: 2332, widthM: 60, ilsFreq: '108.70', hasIls: true, offsetEastM: -642, offsetNorthM: -5, reciprocalId: '19R' },
      { id: '19R', headingDeg: 194, lengthM: 2332, widthM: 60, ilsFreq: '111.10', hasIls: true, offsetEastM: -642, offsetNorthM: -5, reciprocalId: '01L' },
    ],
  },
  {
    icao: 'LFPG',
    iata: 'CDG',
    name: 'Paris Charles de Gaulle',
    city: 'Paris',
    country: 'Pháp',
    lat: 49.0097,
    lon: 2.5479,
    elevationFt: 392,
    runwayHeadingDeg: 266,
    runwayName: '27L',
    runwayLengthM: 4215,
    ilsFreq: '110.35',
    runways: [
      { id: '27L', headingDeg: 266, lengthM: 4215, widthM: 45, ilsFreq: '110.35', hasIls: true, offsetEastM: 0, offsetNorthM: 0, reciprocalId: '09R' },
      { id: '09R', headingDeg: 86, lengthM: 4215, widthM: 45, ilsFreq: '110.75', hasIls: true, offsetEastM: 0, offsetNorthM: 0, reciprocalId: '27L' },
      { id: '27R', headingDeg: 266, lengthM: 2700, widthM: 45, ilsFreq: '109.10', hasIls: true, offsetEastM: 26, offsetNorthM: 380, reciprocalId: '09L' },
      { id: '09L', headingDeg: 86, lengthM: 2700, widthM: 45, ilsFreq: '110.15', hasIls: true, offsetEastM: 26, offsetNorthM: 380, reciprocalId: '27R' },
      { id: '26R', headingDeg: 266, lengthM: 4200, widthM: 45, ilsFreq: '111.15', hasIls: true, offsetEastM: -110, offsetNorthM: -1550, reciprocalId: '08L' },
      { id: '08L', headingDeg: 86, lengthM: 4200, widthM: 45, ilsFreq: '108.35', hasIls: true, offsetEastM: -110, offsetNorthM: -1550, reciprocalId: '26R' },
      { id: '26L', headingDeg: 266, lengthM: 2700, widthM: 45, ilsFreq: '108.55', hasIls: true, offsetEastM: -136, offsetNorthM: -1930, reciprocalId: '08R' },
      { id: '08R', headingDeg: 86, lengthM: 2700, widthM: 45, ilsFreq: '110.90', hasIls: true, offsetEastM: -136, offsetNorthM: -1930, reciprocalId: '26L' },
    ],
  },
  {
    icao: 'LOWI',
    iata: 'INN',
    name: 'Innsbruck Kranebitten',
    city: 'Innsbruck',
    country: 'Áo',
    lat: 47.2602,
    lon: 11.344,
    elevationFt: 1906,
    runwayHeadingDeg: 259,
    runwayName: '26',
    runwayLengthM: 2000,
    ilsFreq: '111.10',
    runways: [
      { id: '26', headingDeg: 259, lengthM: 2000, widthM: 45, ilsFreq: '111.10', hasIls: true, offsetEastM: 0, offsetNorthM: 0, reciprocalId: '08' },
      { id: '08', headingDeg: 79, lengthM: 2000, widthM: 45, ilsFreq: '109.70', hasIls: true, offsetEastM: 0, offsetNorthM: 0, reciprocalId: '26' },
    ],
  },
];

export const AIRPORT_MAP: Record<string, Airport> = Object.fromEntries(
  AIRPORTS.map((a) => [a.icao, a]),
);

export function resolveAirportWithRunway(airport: Airport, runwayId?: string): Airport {
  const chosen =
    (runwayId ? airport.runways.find((r) => r.id === runwayId) : undefined) ??
    airport.runways.find((r) => r.id === airport.runwayName) ??
    airport.runways[0];
  if (!chosen) return airport;
  return {
    ...airport,
    runwayName: chosen.id,
    runwayHeadingDeg: chosen.headingDeg,
    runwayLengthM: chosen.lengthM,
    ilsFreq: chosen.ilsFreq,
    activeRunwayOffsetEastM: chosen.offsetEastM ?? 0,
    activeRunwayOffsetNorthM: chosen.offsetNorthM ?? 0,
    activeRunwayWidthM: chosen.widthM ?? 52,
  };
}

export interface PhysicalRunwayStrip {
  primary: AirportRunway;
  reciprocal?: AirportRunway;
  offsetEastM: number;
  offsetNorthM: number;
  widthM: number;
}

export function getPhysicalRunwayStrips(airport: Airport): PhysicalRunwayStrip[] {
  const seen = new Set<string>();
  const strips: PhysicalRunwayStrip[] = [];
  for (const r of airport.runways) {
    if (seen.has(r.id)) continue;
    seen.add(r.id);
    const rec = r.reciprocalId ? airport.runways.find((x) => x.id === r.reciprocalId) : undefined;
    if (rec) seen.add(rec.id);
    strips.push({
      primary: r,
      reciprocal: rec,
      offsetEastM: r.offsetEastM ?? 0,
      offsetNorthM: r.offsetNorthM ?? 0,
      widthM: Math.max(45, r.widthM ?? 52),
    });
  }
  return strips;
}

export const FLIGHT_SCHEDULES: FlightSchedule[] = [
  {
    id: 'VN240',
    callsign: 'HVN240',
    airline: 'Vietnam Airlines',
    departureIcao: 'VVTS',
    arrivalIcao: 'VVNB',
    recommendedAircraft: AircraftId.A321,
    cruiseAltFt: 35000,
    description: 'Đường bay trục Bắc – Nam từ Tân Sơn Nhất đi Nội Bài qua hành lang biển miền Trung.',
    waypoints: [
      { ident: 'VVTS', lat: 10.8188, lon: 106.6519, altFt: 33, type: 'DEP' },
      { ident: 'ANLOC', lat: 11.65, lon: 106.78, altFt: 12000, type: 'FIX' },
      { ident: 'BMT', lat: 12.668, lon: 108.12, altFt: 31000, type: 'VOR' },
      { ident: 'DAN', lat: 16.0439, lon: 108.199, altFt: 35000, type: 'VOR' },
      { ident: 'VIH', lat: 18.737, lon: 105.671, altFt: 24000, type: 'VOR' },
      { ident: 'NOB', lat: 21.02, lon: 105.55, altFt: 6000, type: 'APP' },
      { ident: 'VVNB', lat: 21.2212, lon: 105.8072, altFt: 39, type: 'ARR' },
    ],
  },
  {
    id: 'VJ124',
    callsign: 'VJC124',
    airline: 'Vietjet Air',
    departureIcao: 'VVTS',
    arrivalIcao: 'VVDN',
    recommendedAircraft: AircraftId.A320,
    cruiseAltFt: 33000,
    description: 'Chuyến bay tầm trung qua cao nguyên Nam Trung Bộ tiếp cận đường băng 35R Đà Nẵng.',
    waypoints: [
      { ident: 'VVTS', lat: 10.8188, lon: 106.6519, altFt: 33, type: 'DEP' },
      { ident: 'TANOS', lat: 11.42, lon: 107.18, altFt: 14000, type: 'FIX' },
      { ident: 'PCA', lat: 13.97, lon: 108.01, altFt: 33000, type: 'VOR' },
      { ident: 'CHU', lat: 15.41, lon: 108.7, altFt: 11000, type: 'APP' },
      { ident: 'VVDN', lat: 16.0439, lon: 108.1994, altFt: 33, type: 'ARR' },
    ],
  },
  {
    id: 'SQ178',
    callsign: 'SIA178',
    airline: 'Singapore Airlines',
    departureIcao: 'WSSS',
    arrivalIcao: 'VVTS',
    recommendedAircraft: AircraftId.A320,
    cruiseAltFt: 34000,
    description: 'Hành trình quốc tế vượt Vịnh Thái Lan từ Changi về Tân Sơn Nhất.',
    waypoints: [
      { ident: 'WSSS', lat: 1.3644, lon: 103.9915, altFt: 22, type: 'DEP' },
      { ident: 'TOMAN', lat: 2.35, lon: 104.58, altFt: 16000, type: 'FIX' },
      { ident: 'IGARI', lat: 6.92, lon: 103.58, altFt: 34000, type: 'FIX' },
      { ident: 'CONSN', lat: 8.73, lon: 106.62, altFt: 14000, type: 'VOR' },
      { ident: 'VVTS', lat: 10.8188, lon: 106.6519, altFt: 33, type: 'ARR' },
    ],
  },
  {
    id: 'NH204',
    callsign: 'ANA204',
    airline: 'All Nippon Airways',
    departureIcao: 'RJTT',
    arrivalIcao: 'RJTT',
    recommendedAircraft: AircraftId.B737,
    cruiseAltFt: 8000,
    description: 'Bay huấn luyện vòng lượn vịnh Tokyo – núi Phú Sĩ với Boeing 737-800.',
    waypoints: [
      { ident: 'RJTT', lat: 35.5494, lon: 139.7798, altFt: 21, type: 'DEP' },
      { ident: 'KISAR', lat: 35.38, lon: 139.92, altFt: 4500, type: 'FIX' },
      { ident: 'FUJI', lat: 35.3606, lon: 138.7274, altFt: 14000, type: 'VOR' },
      { ident: 'JYOGA', lat: 35.14, lon: 139.62, altFt: 4000, type: 'APP' },
      { ident: 'RJTT', lat: 35.5494, lon: 139.7798, altFt: 21, type: 'ARR' },
    ],
  },
  {
    id: 'UA738',
    callsign: 'UAL738',
    airline: 'Pacific Star',
    departureIcao: 'KSFO',
    arrivalIcao: 'KSFO',
    recommendedAircraft: AircraftId.B737,
    cruiseAltFt: 6500,
    description: 'Bay ngắm cảnh vịnh San Francisco & cầu Cổng Vàng, tiếp cận ILS 28R.',
    waypoints: [
      { ident: 'KSFO', lat: 37.6213, lon: -122.379, altFt: 13, type: 'DEP' },
      { ident: 'GGATE', lat: 37.8199, lon: -122.4783, altFt: 3500, type: 'FIX' },
      { ident: 'OAK', lat: 37.7213, lon: -122.221, altFt: 5500, type: 'VOR' },
      { ident: 'BRIXX', lat: 37.54, lon: -122.14, altFt: 2500, type: 'APP' },
      { ident: 'KSFO', lat: 37.6213, lon: -122.379, altFt: 13, type: 'ARR' },
    ],
  },
  {
    id: 'OE101',
    callsign: 'AUA101',
    airline: 'EuroExpress',
    departureIcao: 'LOWI',
    arrivalIcao: 'LOWI',
    recommendedAircraft: AircraftId.A320,
    cruiseAltFt: 11000,
    description: 'Thử thách thung lũng Alps tại sân bay Innsbruck nổi tiếng với địa hình núi cao.',
    waypoints: [
      { ident: 'LOWI', lat: 47.2602, lon: 11.344, altFt: 1906, type: 'DEP' },
      { ident: 'RTT', lat: 47.43, lon: 11.94, altFt: 9500, type: 'VOR' },
      { ident: 'KTI', lat: 47.57, lon: 12.16, altFt: 11000, type: 'FIX' },
      { ident: 'ABSAM', lat: 47.29, lon: 11.51, altFt: 4800, type: 'APP' },
      { ident: 'LOWI', lat: 47.2602, lon: 11.344, altFt: 1906, type: 'ARR' },
    ],
  },
  {
    id: 'VN300',
    callsign: 'HVN300',
    airline: 'Vietnam Airlines',
    departureIcao: 'VVTS',
    arrivalIcao: 'RJTT',
    recommendedAircraft: AircraftId.B787,
    cruiseAltFt: 39000,
    description: 'Đường bay thân rộng đường dài từ Tân Sơn Nhất đi Tokyo Haneda trên Boeing 787-9 Dreamliner.',
    waypoints: [
      { ident: 'VVTS', lat: 10.8188, lon: 106.6519, altFt: 33, type: 'DEP' },
      { ident: 'CAMRN', lat: 11.998, lon: 109.219, altFt: 24000, type: 'VOR' },
      { ident: 'DAN', lat: 16.0439, lon: 108.199, altFt: 39000, type: 'VOR' },
      { ident: 'OSHIMA', lat: 34.78, lon: 139.36, altFt: 16000, type: 'VOR' },
      { ident: 'KADET', lat: 35.42, lon: 139.42, altFt: 6000, type: 'APP' },
      { ident: 'RJTT', lat: 35.5494, lon: 139.7798, altFt: 21, type: 'ARR' },
    ],
  },
];

export function buildCustomRouteWaypoints(
  dep: Airport,
  arr: Airport,
  cruiseAltFt: number,
): Waypoint[] {
  if (dep.icao === arr.icao) {
    // Local traffic pattern loop ~ 12 NM out
    const hdgRad = (dep.runwayHeadingDeg * Math.PI) / 180;
    const dLat1 = (Math.cos(hdgRad) * 14) / 60;
    const dLon1 = (Math.sin(hdgRad) * 14) / (60 * Math.cos((dep.lat * Math.PI) / 180));
    const crossRad = hdgRad + Math.PI / 2;
    const dLat2 = (Math.cos(crossRad) * 10) / 60;
    const dLon2 = (Math.sin(crossRad) * 10) / (60 * Math.cos((dep.lat * Math.PI) / 180));
    return [
      { ident: dep.icao, lat: dep.lat, lon: dep.lon, altFt: dep.elevationFt, type: 'DEP' },
      { ident: 'UPWND', lat: dep.lat + dLat1, lon: dep.lon + dLon1, altFt: 4500, type: 'FIX' },
      {
        ident: 'DWIND',
        lat: dep.lat + dLat1 * 0.4 + dLat2,
        lon: dep.lon + dLon1 * 0.4 + dLon2,
        altFt: Math.min(cruiseAltFt, 6500),
        type: 'VOR',
      },
      {
        ident: 'FINAL',
        lat: dep.lat - dLat1 * 0.65,
        lon: dep.lon - dLon1 * 0.65,
        altFt: 2500,
        type: 'APP',
      },
      { ident: arr.icao, lat: arr.lat, lon: arr.lon, altFt: arr.elevationFt, type: 'ARR' },
    ];
  }

  const mid1Lat = dep.lat + (arr.lat - dep.lat) * 0.25;
  const mid1Lon = dep.lon + (arr.lon - dep.lon) * 0.25;
  const mid2Lat = dep.lat + (arr.lat - dep.lat) * 0.55;
  const mid2Lon = dep.lon + (arr.lon - dep.lon) * 0.55;
  const appLat = dep.lat + (arr.lat - dep.lat) * 0.85;
  const appLon = dep.lon + (arr.lon - dep.lon) * 0.85;

  return [
    { ident: dep.icao, lat: dep.lat, lon: dep.lon, altFt: dep.elevationFt, type: 'DEP' },
    { ident: 'SID01', lat: mid1Lat, lon: mid1Lon, altFt: Math.round(cruiseAltFt * 0.6), type: 'FIX' },
    { ident: 'ENRT1', lat: mid2Lat, lon: mid2Lon, altFt: cruiseAltFt, type: 'VOR' },
    { ident: 'STAR1', lat: appLat, lon: appLon, altFt: 6000, type: 'APP' },
    { ident: arr.icao, lat: arr.lat, lon: arr.lon, altFt: arr.elevationFt, type: 'ARR' },
  ];
}

export function haversineDistanceNm(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const R_NM = 3440.065;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLon = ((lon2 - lon1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos((lat1 * Math.PI) / 180) *
      Math.cos((lat2 * Math.PI) / 180) *
      Math.sin(dLon / 2) *
      Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return R_NM * c;
}

export function initialBearingDeg(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const phi1 = (lat1 * Math.PI) / 180;
  const phi2 = (lat2 * Math.PI) / 180;
  const lam = ((lon2 - lon1) * Math.PI) / 180;
  const y = Math.sin(lam) * Math.cos(phi2);
  const x = Math.cos(phi1) * Math.sin(phi2) - Math.sin(phi1) * Math.cos(phi2) * Math.cos(lam);
  const brng = (Math.atan2(y, x) * 180) / Math.PI;
  return (brng + 360) % 360;
}

export const EXTRA_NAV_FIXES: Waypoint[] = [
  { ident: 'AC', lat: 10.75, lon: 106.48, altFt: 4000, type: 'VOR' },
  { ident: 'LANHI', lat: 11.18, lon: 106.92, altFt: 9000, type: 'FIX' },
  { ident: 'TSN', lat: 10.822, lon: 106.661, altFt: 3000, type: 'VOR' },
  { ident: 'PHANTH', lat: 10.92, lon: 108.11, altFt: 24000, type: 'FIX' },
  { ident: 'CAMRN', lat: 11.998, lon: 109.219, altFt: 29000, type: 'VOR' },
  { ident: 'QUYNH', lat: 13.95, lon: 109.04, altFt: 33000, type: 'FIX' },
  { ident: 'PHUBAI', lat: 16.401, lon: 107.702, altFt: 26000, type: 'VOR' },
  { ident: 'DONGA', lat: 19.72, lon: 105.91, altFt: 16000, type: 'FIX' },
  { ident: 'NAMHA', lat: 20.45, lon: 106.15, altFt: 9000, type: 'VOR' },
  { ident: 'NOIBAI', lat: 21.22, lon: 105.81, altFt: 2500, type: 'VOR' },
  { ident: 'VPH', lat: 21.29, lon: 105.62, altFt: 4000, type: 'VOR' },
  { ident: 'PNH', lat: 11.546, lon: 104.844, altFt: 26000, type: 'VOR' },
  { ident: 'BKK', lat: 13.69, lon: 100.75, altFt: 32000, type: 'VOR' },
  { ident: 'VKL', lat: 2.745, lon: 101.709, altFt: 28000, type: 'VOR' },
  { ident: 'BOBOB', lat: 4.92, lon: 103.85, altFt: 34000, type: 'FIX' },
  { ident: 'ENREP', lat: 7.42, lon: 105.12, altFt: 30000, type: 'FIX' },
  { ident: 'KADET', lat: 35.42, lon: 139.42, altFt: 8000, type: 'FIX' },
  { ident: 'OSHIMA', lat: 34.78, lon: 139.36, altFt: 11000, type: 'VOR' },
  { ident: 'PYE', lat: 38.07, lon: -122.87, altFt: 9000, type: 'VOR' },
  { ident: 'MOD', lat: 37.62, lon: -120.95, altFt: 12000, type: 'VOR' },
  { ident: 'MOBLO', lat: 48.62, lon: 2.15, altFt: 10000, type: 'FIX' },
  { ident: 'PGS', lat: 49.02, lon: 2.65, altFt: 4500, type: 'VOR' },
  { ident: 'MUN', lat: 48.18, lon: 11.81, altFt: 14000, type: 'VOR' },
];

export const ALL_KNOWN_WAYPOINTS: Waypoint[] = (() => {
  const seen = new Map<string, Waypoint>();
  for (const ap of AIRPORTS) {
    seen.set(ap.icao, {
      ident: ap.icao,
      lat: ap.lat,
      lon: ap.lon,
      altFt: ap.elevationFt,
      type: 'VOR',
    });
  }
  for (const sched of FLIGHT_SCHEDULES) {
    for (const wp of sched.waypoints) {
      if (!seen.has(wp.ident)) seen.set(wp.ident, wp);
    }
  }
  for (const fx of EXTRA_NAV_FIXES) {
    if (!seen.has(fx.ident)) seen.set(fx.ident, fx);
  }
  return Array.from(seen.values());
})();

/**
 * Resolves a waypoint identifier from:
 * 1) Known nav database (ICAO airports, VORs, Fixes)
 * 2) Place/Bearing/Distance format e.g. `VVTS/251/15`
 * 3) Direct forward offset if a custom 3-5 char ident is typed by user (creates valid coordinates ahead of reference)
 */
export function resolveNavWaypoint(
  rawInput: string,
  refLat: number,
  refLon: number,
  defaultAltFt: number,
): Waypoint | null {
  const clean = rawInput.trim().toUpperCase();
  if (!clean) return null;

  // Place/Bearing/Dist e.g. VVTS/251/15
  const pbdMatch = /^([A-Z0-9]{2,5})\/(\d{1,3})\/(\d{1,3}(?:\.\d+)?)$/.exec(clean);
  if (pbdMatch) {
    const base = ALL_KNOWN_WAYPOINTS.find((w) => w.ident === pbdMatch[1]);
    if (!base) return null;
    const brngRad = (Number(pbdMatch[2]) * Math.PI) / 180;
    const distNm = Number(pbdMatch[3]);
    const cosLat = Math.max(0.2, Math.cos((base.lat * Math.PI) / 180));
    const lat = base.lat + (Math.cos(brngRad) * distNm) / 60;
    const lon = base.lon + (Math.sin(brngRad) * distNm) / (60 * cosLat);
    return {
      ident: `${pbdMatch[1].slice(0, 3)}${Math.round(distNm)}`.slice(0, 5),
      lat,
      lon,
      altFt: defaultAltFt,
      type: 'FIX',
    };
  }

  const found = ALL_KNOWN_WAYPOINTS.find((w) => w.ident === clean);
  if (found) {
    return {
      ...found,
      altFt: found.type === 'DEP' || found.type === 'ARR' ? found.altFt : defaultAltFt,
    };
  }

  // Fallback for custom user fix name (3-5 alphanumeric chars): places 18 NM ahead of ref point
  if (/^[A-Z0-9]{2,6}$/.test(clean)) {
    const cosLat = Math.max(0.2, Math.cos((refLat * Math.PI) / 180));
    return {
      ident: clean.slice(0, 5),
      lat: refLat + 0.18,
      lon: refLon + 0.18 / cosLat,
      altFt: defaultAltFt,
      type: 'FIX',
    };
  }

  return null;
}

