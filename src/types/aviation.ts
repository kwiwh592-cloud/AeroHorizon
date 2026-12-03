export enum AircraftId {
  A320 = 'A320',
  B737 = 'B737',
  A321 = 'A321',
  B787 = 'B787',
}

export enum CameraMode {
  COCKPIT = 'COCKPIT',
  FIRST_PERSON = 'FIRST_PERSON',
  THIRD_PERSON = 'THIRD_PERSON',
  FREE_EXTERIOR = 'FREE_EXTERIOR',
}

export enum WeatherPreset {
  LIVE = 'LIVE',
  CLEAR = 'CLEAR',
  SCATTERED = 'SCATTERED',
  RAIN = 'RAIN',
  STORM = 'STORM',
  FOG = 'FOG',
  SUNSET = 'SUNSET',
  NIGHT = 'NIGHT',
}

export enum FlightPhaseStart {
  RUNWAY = 'RUNWAY',
  COLD_DARK = 'COLD_DARK',
  APPROACH = 'APPROACH',
  CRUISE = 'CRUISE',
}

export enum CockpitSubView {
  MAIN = 'MAIN',
  FIRST_OFFICER = 'FIRST_OFFICER',
  PEDESTAL = 'PEDESTAL',
  OVERHEAD = 'OVERHEAD',
  WING_LEFT = 'WING_LEFT',
}

export type LiveryPattern =
  | 'vna_lotus'
  | 'vj_ribbon'
  | 'sq_kris'
  | 'airbus_wave'
  | 'boeing_swoosh'
  | 'b787_house'
  | 'ana_triton'
  | 'pacific_globe'
  | 'bamboo_leaf'
  | 'euro_crest';

export interface AircraftLivery {
  id: string;
  name: string;
  fuselageColor: string;
  tailColor: string;
  accentColor: string;
  secondaryAccentColor?: string;
  engineColor: string;
  bellyColor: string;
  textColor?: string;
  registration?: string;
  cockpitMask?: boolean;
  pattern?: LiveryPattern;
}

export interface AircraftSpec {
  id: AircraftId;
  name: string;
  manufacturer: 'Airbus' | 'Boeing';
  variant: string;
  description: string;
  cockpitType: 'airbus_sidestick' | 'boeing_yoke';
  // Dimensions in meters
  lengthM: number;
  wingspanM: number;
  wingAreaM2: number;
  fuselageRadiusM: number;
  tailHeightM: number;
  // Aerodynamic & Performance parameters
  emptyMassKg: number;
  maxFuelKg: number;
  maxTakeoffMassKg: number;
  maxThrustN: number; // Combined twin engine sea-level static thrust (N)
  cruiseMach: number;
  vMoKts: number; // Max operating IAS
  vStallCleanKts: number;
  vStallFullFlapKts: number;
  vRotateKts: number;
  vRefKts: number;
  rangeKm: number;
  serviceCeilingFt: number;
  cl0: number;
  clAlpha: number; // per rad
  clMaxClean: number;
  clMaxFlapsFull: number;
  cd0: number;
  inducedDragFactor: number;
  pitchAuthority: number;
  rollAuthority: number;
  yawAuthority: number;
  enginesLabel: string;
  liveries: AircraftLivery[];
}

export interface Airport {
  icao: string;
  iata: string;
  name: string;
  city: string;
  country: string;
  lat: number;
  lon: number;
  elevationFt: number;
  runwayHeadingDeg: number;
  runwayName: string;
  runwayLengthM: number;
  ilsFreq: string;
}

export interface Waypoint {
  ident: string;
  lat: number;
  lon: number;
  altFt: number;
  type: 'DEP' | 'FIX' | 'VOR' | 'APP' | 'ARR';
}

export interface FlightSchedule {
  id: string;
  callsign: string;
  airline: string;
  departureIcao: string;
  arrivalIcao: string;
  recommendedAircraft: AircraftId;
  cruiseAltFt: number;
  waypoints: Waypoint[];
  description: string;
}

export interface WeatherData {
  preset: WeatherPreset;
  source: 'open-meteo' | 'preset';
  stationLabel: string;
  temperatureC: number;
  windSpeedKts: number;
  windDirectionDeg: number;
  pressureHpa: number;
  cloudCoverPct: number;
  precipitationMm: number;
  visibilityKm: number;
  turbulenceLevel: number; // 0 to 1
  timeOfDayHours: number; // 0 to 24
  weatherCode: number;
  conditionText: string;
  metarRaw: string;
  fetchedAt?: string;
}

export type AppLanguage = 'vi' | 'en';

export interface SimulatorSettings {
  language: AppLanguage;
  units: 'aviation' | 'metric';
  graphicsQuality: 'high' | 'medium';
  terrainTilesEnabled: boolean;
  cloudDensity: 'high' | 'low';
  uiScale: number; // 0.75 to 1.30
  controlSensitivity: number; // 0.5 to 2.0
  masterVolume: number; // 0 to 1
  engineVolume: number;
  alertsVolume: number;
  gyroEnabled: boolean;
  showControlHints: boolean;
}

export type FmsPageId =
  | 'INIT_A'
  | 'INIT_B'
  | 'F_PLN'
  | 'PERF_TO'
  | 'PERF_CLB'
  | 'PERF_CRZ'
  | 'PERF_APPR'
  | 'FUEL_PRED'
  | 'RAD_NAV'
  | 'DIR_TO'
  | 'PROG'
  | 'MENU';

export interface FmsWaypoint extends Waypoint {
  speedKts?: number;
  distanceFromPrevNm?: number;
  bearingDeg?: number;
  etaMin?: number;
  efobKg?: number;
}

export interface FmsState {
  flightNumber: string;
  costIndex: number; // 0..99
  cruiseAltFt: number;
  transitionAltFt: number;
  alternateIcao: string;
  // Weight & Fuel planning (kg / %)
  payloadKg: number;
  zfwCgPct: number; // 18..34% MAC
  blockFuelKg: number;
  taxiFuelKg: number;
  reservePct: number; // 0..20%
  finalReserveKg: number;
  altnFuelKg: number;
  tripFuelKg: number;
  estimatedLandingFuelKg: number;
  extraFuelKg: number;
  enduranceMin: number;
  // Takeoff performance
  takeoffFlapsDetent: number; // 1, 2, 3
  flexTempC: number | null; // Airbus FLEX temp or null = TOGA
  boeingDerate: 'TO' | 'TO-1' | 'TO-2';
  v1Kts: number;
  vrKts: number;
  v2Kts: number;
  takeoffTrimDeg: number;
  thrRedAltFt: number;
  accelAltFt: number;
  runwayCondition: 'DRY' | 'WET';
  vSpeedsConfirmed: boolean;
  takeoffDistM: number;
  // Approach & Landing performance
  landingFlapsDetent: number; // 3 or 4
  vRefKts: number;
  vAppKts: number;
  minimumsFt: number;
  minimumsType: 'BARO' | 'RADIO';
  approachPhaseActive: boolean;
  landingQnhHpa: number;
  landingTempC: number;
  landingWindDirDeg: number;
  landingWindKts: number;
  landingDistM: number;
  // Active & Pending Flight Plan
  departureIcao: string;
  arrivalIcao: string;
  waypoints: FmsWaypoint[];
  pendingWaypoints: FmsWaypoint[] | null;
  pendingDepartureIcao: string | null;
  pendingArrivalIcao: string | null;
  pendingCruiseAltFt: number | null;
  execPending: boolean;
  // Rad Nav
  ilsFreq: string;
  ilsCourseDeg: number;
  revision: number;
}

export interface FlightState {
  // Position in World Coordinates (meters relative to departure airport origin)
  x: number;
  y: number; // altitude AGL/MSL in meters (terrain base at origin = 0)
  z: number;
  lat: number;
  lon: number;
  // Attitude (radians)
  pitch: number;
  roll: number;
  heading: number; // 0..2PI radians (0 = North, PI/2 = East)
  // Velocities
  vx: number;
  vy: number;
  vz: number;
  tasKts: number;
  iasKts: number;
  groundSpeedKts: number;
  verticalSpeedFpm: number;
  mach: number;
  altitudeFt: number;
  radioAltFt: number;
  // Aerodynamics telemetry
  aoaDeg: number;
  sideslipDeg: number;
  gForce: number;
  liftKn: number;
  dragKn: number;
  thrustKn: number;
  stallWarning: boolean;
  overspeedWarning: boolean;
  onGround: boolean;
  // Control inputs (-1..1 or 0..1)
  elevatorInput: number;
  aileronInput: number;
  rudderInput: number;
  pitchTrim: number;
  throttle: number; // 0..1
  reverseThrust: boolean;
  flapsDetent: number; // 0, 1, 2, 3, 4 (FULL)
  flapsActual: number; // 0..1 smoothed
  gearDown: boolean;
  gearPosition: number; // 0..1 smoothed
  spoilersDetent: number; // 0..1 (0=RET, 0.5=HALF, 1=FULL)
  spoilersArmed: boolean;
  parkingBrake: boolean;
  wheelBrake: number; // 0..1
  // Engines & Systems
  batteryOn: boolean;
  avionicsOn: boolean;
  eng1Running: boolean;
  eng2Running: boolean;
  eng1N1: number; // %
  eng2N1: number; // %
  eng1Egt: number; // C
  eng2Egt: number; // C
  fuelKg: number;
  fuelFlowKgH: number;
  // Lights
  landingLights: boolean;
  strobeLights: boolean;
  navLights: boolean;
  taxiLights: boolean;
  // Autopilot / FCU / Autoflight
  apMaster: boolean;
  apFlightDirector: boolean;
  autoThrottle: boolean;
  apHeadingHold: boolean;
  apLnav: boolean;
  apVnav: boolean;
  apAltHold: boolean;
  apVsHold: boolean;
  apFlc: boolean;
  apApproach: boolean;
  apSpeedMode: 'IAS' | 'MACH';
  targetSpeedKts: number;
  targetMach: number;
  targetHeadingDeg: number;
  targetAltitudeFt: number;
  targetVsFpm: number;
  autobrakeMode: 'OFF' | 'LOW' | 'MED' | 'MAX';
  autolandPhase: 'NONE' | 'LOC_GS' | 'FLARE' | 'ROLLOUT';
  fdPitchCmdDeg: number;
  fdRollCmdDeg: number;
  crossTrackNm: number;
  fmaThrustMode: string;
  fmaVertMode: string;
  fmaLatMode: string;
  // Navigation
  activeWaypointIndex: number;
  distanceToNextNm: number;
  distanceToDestNm: number;
  bearingToDestDeg: number;
  ilsLocDeviation: number; // -1..1
  ilsGsDeviation: number; // -1..1
  // Flight score / session stats
  flightTimeSec: number;
  maxAltFt: number;
  lastTouchdownFpm: number | null;
  // Integrated FMS / MCDU computer state
  fms: FmsState;
}

export type CockpitControlId =
  | 'THROTTLE_LEVER'
  | 'FLAPS_LEVER'
  | 'GEAR_LEVER'
  | 'SPOILER_LEVER'
  | 'PARKING_BRAKE'
  | 'AP_MASTER'
  | 'AP_FD'
  | 'A_THR'
  | 'AP_HDG'
  | 'AP_LNAV'
  | 'AP_VNAV'
  | 'AP_ALT'
  | 'AP_VS'
  | 'AP_FLC'
  | 'AP_APP'
  | 'ENG1_MASTER'
  | 'ENG2_MASTER'
  | 'BAT_MASTER'
  | 'AVIONICS_MASTER'
  | 'LDG_LIGHTS'
  | 'STRB_LIGHTS'
  | 'TAXI_LIGHTS'
  | 'REV_THRUST'
  | 'OPEN_MCDU';
