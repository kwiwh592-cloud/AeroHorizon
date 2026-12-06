import * as THREE from 'three';
import {
  AIRPORT_MAP,
  haversineDistanceNm,
  initialBearingDeg,
  resolveAirportWithRunway,
} from '../data/aviationData';
import {
  AircraftSpec,
  Airport,
  FlightPhaseStart,
  FlightSchedule,
  FlightState,
  WeatherData,
} from '../types/aviation';
import {
  computeAtmosphereISA,
  computeAerodynamicForcesInto,
  computeCenterOfGravityInto,
  computeTrimAoaRad,
  createAerodynamicForces,
  createAerodynamicInput,
  createAtmosphereSample,
  createCenterOfGravityState,
  GRAVITY_SEA_LEVEL,
  sampleAtmosphereInto,
  SEA_LEVEL_RHO,
} from './AerodynamicsSystem';
import {
  computeEconSpeedTargets,
  createInitialFmsState,
  recomputeFmsCalculations,
} from './FmsSystem';

const DEG2RAD = Math.PI / 180;
const RAD2DEG = 180 / Math.PI;
const M_TO_FT = 3.28084;
const FT_TO_M = 0.3048;
const MS_TO_KTS = 1.943844;
const KTS_TO_MS = 1 / MS_TO_KTS;
const METERS_PER_DEG_LAT = 111320;
const GRAVITY = GRAVITY_SEA_LEVEL;

// Reusable math & aerodynamics objects (Zero-GC in animation loop)
const _euler = new THREE.Euler(0, 0, 0, 'YXZ');
const _quat = new THREE.Quaternion();
const _invQuat = new THREE.Quaternion();
const _fwd = new THREE.Vector3();
const _up = new THREE.Vector3();
const _right = new THREE.Vector3();
const _velWorld = new THREE.Vector3();
const _windWorld = new THREE.Vector3();
const _relAirWorld = new THREE.Vector3();
const _relAirLocal = new THREE.Vector3();
const _forceWorld = new THREE.Vector3();
const _liftDir = new THREE.Vector3();
const _dragDir = new THREE.Vector3();
const _atmoSample = createAtmosphereSample();
const _aeroInput = createAerodynamicInput();
const _aeroForces = createAerodynamicForces();

export function latLonToWorldXZ(
  lat: number,
  lon: number,
  originLat: number,
  originLon: number,
): { x: number; z: number } {
  const cosLat = Math.cos(originLat * DEG2RAD);
  const x = (lon - originLon) * METERS_PER_DEG_LAT * cosLat;
  const z = -(lat - originLat) * METERS_PER_DEG_LAT;
  return { x, z };
}

export function worldXZToLatLon(
  x: number,
  z: number,
  originLat: number,
  originLon: number,
): { lat: number; lon: number } {
  const cosLat = Math.max(0.1, Math.cos(originLat * DEG2RAD));
  const lat = originLat - z / METERS_PER_DEG_LAT;
  const lon = originLon + x / (METERS_PER_DEG_LAT * cosLat);
  return { lat, lon };
}

function wrapAngleRad(rad: number): number {
  let a = rad % (Math.PI * 2);
  if (a < 0) a += Math.PI * 2;
  return a;
}

function angleDiffDeg(target: number, current: number): number {
  return ((target - current + 540) % 360) - 180;
}

export function createInitialFlightState(
  aircraft: AircraftSpec,
  depAirport: Airport,
  arrAirport: Airport,
  schedule: FlightSchedule,
  phase: FlightPhaseStart,
  weather?: WeatherData,
): FlightState {
  const rwyHdgRad = depAirport.runwayHeadingDeg * DEG2RAD;
  const arrHdgRad = arrAirport.runwayHeadingDeg * DEG2RAD;

  // Base state on selected departure takeoff runway (lineup ~36% behind runway center so full takeoff distance lies ahead)
  const depOffsetX = depAirport.activeRunwayOffsetEastM ?? 0;
  const depOffsetZ = -(depAirport.activeRunwayOffsetNorthM ?? 0);
  const lineupBackM = depAirport.runwayLengthM * 0.36;
  let x = depOffsetX - Math.sin(rwyHdgRad) * lineupBackM;
  let z = depOffsetZ + Math.cos(rwyHdgRad) * lineupBackM;
  let y = 0;
  const initLl = worldXZToLatLon(x, z, depAirport.lat, depAirport.lon);
  let lat = initLl.lat;
  let lon = initLl.lon;
  let heading = rwyHdgRad;
  let pitch = 0;
  let roll = 0;
  let vx = 0;
  let vy = 0;
  let vz = 0;
  let gearDown = true;
  let gearPosition = 1;
  let gearDoorPosition = 0;
  let gearNoseCompression = 0.44;
  let gearLeftCompression = 0.52;
  let gearRightCompression = 0.52;
  const gearNoseSteerDeg = 0;
  let gearBogieTiltDeg = 0;
  let flapsDetent = 1;
  let flapsActual = 0.25;
  let throttle = 0;
  let parkingBrake = false;
  let batteryOn = true;
  let avionicsOn = true;
  let apuMasterOn = false;
  let apuStartSwitch = false;
  let apuAvail = false;
  let apuN1 = 0;
  let apuEgt = weather?.temperatureC ?? 26;
  let apuGenOn = false;
  let apuBleedOn = false;
  let engBleed1On = true;
  let engBleed2On = true;
  let crossBleedOpen = false;
  let packsOn = true;
  let fuelPumpsOn = true;
  let eng1StarterOn = false;
  let eng2StarterOn = false;
  let eng1FuelOpen = true;
  let eng2FuelOpen = true;
  let eng1Running = true;
  let eng2Running = true;
  let eng1N1 = 22;
  let eng2N1 = 22;
  let eng1N2 = 62;
  let eng2N2 = 62;
  let eng1Egt = 410;
  let eng2Egt = 410;
  let ductPressurePsi = 30;
  let onGround = true;
  let apMaster = false;
  let apFlightDirector = true;
  let autoThrottle = false;
  let apHeadingHold = false;
  let apLnav = false;
  let apVnav = false;
  let apAltHold = false;
  let apVsHold = false;
  let apFlc = false;
  let apApproach = false;
  let apSpeedMode: 'IAS' | 'MACH' = 'IAS';
  let targetSpeedKts = 250;
  let targetMach = aircraft.cruiseMach;
  let targetHeadingDeg = depAirport.runwayHeadingDeg;
  let targetAltitudeFt = Math.min(schedule.cruiseAltFt, 12000);
  let targetVsFpm = 1800;
  let autobrakeMode: 'OFF' | 'LOW' | 'MED' | 'MAX' = 'MAX';
  let autolandPhase: 'NONE' | 'LOC_GS' | 'FLARE' | 'ROLLOUT' = 'NONE';
  let landingLights = true;
  let strobeLights = true;
  let navLights = true;
  let taxiLights = true;
  let activeWaypointIndex = 1;

  const initialFms = createInitialFmsState(
    aircraft,
    depAirport,
    arrAirport,
    schedule,
    phase,
    weather,
  );
  const nominalFuelKg = initialFms.blockFuelKg;
  const nominalMassKg = aircraft.emptyMassKg + initialFms.payloadKg + nominalFuelKg;

  if (phase === FlightPhaseStart.COLD_DARK) {
    flapsDetent = 0;
    flapsActual = 0;
    parkingBrake = true;
    batteryOn = false;
    avionicsOn = false;
    apuMasterOn = false;
    apuStartSwitch = false;
    apuAvail = false;
    apuN1 = 0;
    apuEgt = weather?.temperatureC ?? 26;
    apuGenOn = false;
    apuBleedOn = false;
    engBleed1On = true;
    engBleed2On = true;
    crossBleedOpen = false;
    packsOn = true;
    fuelPumpsOn = false;
    eng1StarterOn = false;
    eng2StarterOn = false;
    eng1FuelOpen = false;
    eng2FuelOpen = false;
    eng1Running = false;
    eng2Running = false;
    eng1N1 = 0;
    eng2N1 = 0;
    eng1N2 = 0;
    eng2N2 = 0;
    eng1Egt = weather?.temperatureC ?? 26;
    eng2Egt = weather?.temperatureC ?? 26;
    ductPressurePsi = 0;
    landingLights = false;
    strobeLights = false;
    taxiLights = false;
  } else if (phase === FlightPhaseStart.APPROACH) {
    // 4.5 NM final approach aligned with selected landing runway aiming point
    const arrOrigin = latLonToWorldXZ(arrAirport.lat, arrAirport.lon, depAirport.lat, depAirport.lon);
    const arrCenterX = arrOrigin.x + (arrAirport.activeRunwayOffsetEastM ?? 0);
    const arrCenterZ = arrOrigin.z - (arrAirport.activeRunwayOffsetNorthM ?? 0);
    const arrAimX = arrCenterX - Math.sin(arrHdgRad) * (arrAirport.runwayLengthM * 0.34);
    const arrAimZ = arrCenterZ + Math.cos(arrHdgRad) * (arrAirport.runwayLengthM * 0.34);
    const distM = 4.5 * 1852;
    const backX = -Math.sin(arrHdgRad) * distM;
    const backZ = Math.cos(arrHdgRad) * distM;
    x = arrAimX + backX;
    z = arrAimZ + backZ;
    const arrElevM = (arrAirport.elevationFt - depAirport.elevationFt) * FT_TO_M;
    const altAglM = 1480 * FT_TO_M; // ~3 deg glideslope at 4.5 NM
    y = Math.max(0, arrElevM) + altAglM;
    const ll = worldXZToLatLon(x, z, depAirport.lat, depAirport.lon);
    lat = ll.lat;
    lon = ll.lon;
    heading = arrHdgRad;

    const { rho } = computeAtmosphereISA(y, weather?.temperatureC ?? 15, weather?.pressureHpa ?? 1013.25);
    const iasTargetMs = (aircraft.vRefKts + 6) * KTS_TO_MS;
    const tasMs = iasTargetMs / Math.sqrt(rho / SEA_LEVEL_RHO);
    const gsAngleRad = 3.0 * DEG2RAD;
    vx = Math.sin(heading) * tasMs * Math.cos(gsAngleRad);
    vz = -Math.cos(heading) * tasMs * Math.cos(gsAngleRad);
    vy = -tasMs * Math.sin(gsAngleRad);

    onGround = false;
    gearDown = true;
    gearPosition = 1;
    gearDoorPosition = 0;
    gearNoseCompression = 0;
    gearLeftCompression = 0;
    gearRightCompression = 0;
    gearBogieTiltDeg = 12.5;
    flapsDetent = 3;
    flapsActual = 0.75;
    // Compute exact equilibrium pitch for 3-deg glideslope
    const qDynInit = 0.5 * rho * tasMs * tasMs;
    const trimAoa = computeTrimAoaRad(aircraft, nominalMassKg, qDynInit, flapsActual, 0);
    pitch = trimAoa - gsAngleRad;

    throttle = 0.54;
    eng1N1 = 60;
    eng2N1 = 60;
    eng1N2 = 79;
    eng2N2 = 79;
    eng1Egt = 550;
    eng2Egt = 550;
    apMaster = true;
    apFlightDirector = true;
    autoThrottle = true;
    apApproach = true;
    autobrakeMode = 'MED';
    autolandPhase = 'LOC_GS';
    targetSpeedKts = aircraft.vRefKts + 6;
    targetHeadingDeg = arrAirport.runwayHeadingDeg;
    targetAltitudeFt = arrAirport.elevationFt;
    activeWaypointIndex = Math.max(0, schedule.waypoints.length - 1);
  } else if (phase === FlightPhaseStart.CRUISE) {
    // Airborne 3 NM past departure runway climbing/cruising
    const distM = 3 * 1852;
    x = Math.sin(rwyHdgRad) * distM;
    z = -Math.cos(rwyHdgRad) * distM;
    const altFt = 8500;
    y = altFt * FT_TO_M;
    const ll = worldXZToLatLon(x, z, depAirport.lat, depAirport.lon);
    lat = ll.lat;
    lon = ll.lon;
    heading = rwyHdgRad;

    const { rho } = computeAtmosphereISA(y, weather?.temperatureC ?? 15, weather?.pressureHpa ?? 1013.25);
    const iasMs = 265 * KTS_TO_MS;
    const tasMs = iasMs / Math.sqrt(rho / SEA_LEVEL_RHO);
    vx = Math.sin(heading) * tasMs;
    vz = -Math.cos(heading) * tasMs;

    onGround = false;
    gearDown = false;
    gearPosition = 0;
    gearDoorPosition = 0;
    gearNoseCompression = 0;
    gearLeftCompression = 0;
    gearRightCompression = 0;
    gearBogieTiltDeg = 0;
    flapsDetent = 0;
    flapsActual = 0;

    const qDynInit = 0.5 * rho * tasMs * tasMs;
    pitch = computeTrimAoaRad(aircraft, nominalMassKg, qDynInit, 0, 0);

    throttle = 0.68;
    eng1N1 = 76;
    eng2N1 = 76;
    eng1N2 = 86;
    eng2N2 = 86;
    eng1Egt = 630;
    eng2Egt = 630;
    apMaster = true;
    apFlightDirector = true;
    autoThrottle = true;
    apLnav = true;
    apAltHold = true;
    autobrakeMode = 'LOW';
    targetSpeedKts = 265;
    targetHeadingDeg = depAirport.runwayHeadingDeg;
    targetAltitudeFt = depAirport.elevationFt + altFt;
    landingLights = false;
    taxiLights = false;
  } else {
    // RUNWAY ready for takeoff
    x = -Math.sin(rwyHdgRad) * 1400;
    z = Math.cos(rwyHdgRad) * 1400;
    const ll = worldXZToLatLon(x, z, depAirport.lat, depAirport.lon);
    lat = ll.lat;
    lon = ll.lon;
    y = 0;
  }

  const distDest = haversineDistanceNm(lat, lon, arrAirport.lat, arrAirport.lon);
  const brngDest = initialBearingDeg(lat, lon, arrAirport.lat, arrAirport.lon);
  const { rho: initRho, speedOfSound: initSos, gravityMs2: initG } = computeAtmosphereISA(
    y,
    weather?.temperatureC ?? 15,
    weather?.pressureHpa ?? 1013.25,
  );
  const initTasMs = Math.hypot(vx, vy, vz);
  const initIasMs = initTasMs * Math.sqrt(initRho / SEA_LEVEL_RHO);

  _aeroInput.tasMs = initTasMs;
  _aeroInput.altM = y;
  _aeroInput.aglM = y;
  _aeroInput.aoaRad = pitch;
  _aeroInput.sideslipRad = 0;
  _aeroInput.rollRad = roll;
  _aeroInput.gForce = 1.0;
  _aeroInput.totalMassKg = nominalMassKg;
  _aeroInput.payloadKg = initialFms.payloadKg;
  _aeroInput.fuelKg = nominalFuelKg;
  _aeroInput.zfwCgPct = initialFms.zfwCgPct;
  _aeroInput.elevatorInput = 0;
  _aeroInput.pitchTrim = initialFms.takeoffTrimDeg;
  _aeroInput.flapsActual = flapsActual;
  _aeroInput.gearPosition = gearPosition;
  _aeroInput.spoilersDetent = 0;
  _aeroInput.onGround = onGround;
  const initCg = computeCenterOfGravityInto(
    aircraft,
    _aeroInput,
    aircraft.cl0,
    initTasMs / initSos,
    createCenterOfGravityState(),
  );

  return {
    x,
    y,
    z,
    lat,
    lon,
    pitch,
    roll,
    heading,
    vx,
    vy,
    vz,
    tasKts: initTasMs * MS_TO_KTS,
    iasKts: initIasMs * MS_TO_KTS,
    groundSpeedKts: Math.hypot(vx, vz) * MS_TO_KTS,
    verticalSpeedFpm: vy * M_TO_FT * 60,
    mach: initTasMs / initSos,
    altitudeFt: depAirport.elevationFt + y * M_TO_FT,
    radioAltFt: y * M_TO_FT,
    aoaDeg: pitch * RAD2DEG,
    sideslipDeg: 0,
    gForce: 1.0,
    liftKn: 0,
    dragKn: 0,
    thrustKn: 0,
    weightKn: (nominalMassKg * initG) / 1000,
    liftToDrag: 0,
    cgPctMac: initCg.cgPctMac,
    cgOffsetZM: initCg.cgOffsetZM,
    staticMarginPct: initCg.staticMarginPct,
    pitchingMomentCm: initCg.pitchingMomentCm,
    stabTrimDeg: initCg.idealStabTrimDeg,
    noseGearLoadPct: initCg.noseGearLoadPct,
    vStallCurrentKts: aircraft.vStallCleanKts,
    specificExcessPowerFpm: 0,
    wingFlexRatio: 0,
    thrustLapsePct: 100,
    stallWarning: false,
    overspeedWarning: false,
    onGround,
    elevatorInput: 0,
    aileronInput: 0,
    rudderInput: 0,
    pitchTrim: initialFms.takeoffTrimDeg,
    throttle,
    reverseThrust: false,
    flapsDetent,
    flapsActual,
    gearDown,
    gearPosition,
    gearDoorPosition,
    gearNoseCompression,
    gearLeftCompression,
    gearRightCompression,
    gearNoseSteerDeg,
    gearBogieTiltDeg,
    gearMainWheelRadSec: initTasMs > 1 && onGround ? initTasMs / 0.6 : 0,
    gearNoseWheelRadSec: initTasMs > 1 && onGround ? initTasMs / 0.45 : 0,
    spoilersDetent: 0,
    spoilersArmed: false,
    parkingBrake,
    wheelBrake: 0,
    batteryOn,
    avionicsOn,
    apuMasterOn,
    apuStartSwitch,
    apuAvail,
    apuN1,
    apuEgt,
    apuGenOn,
    apuBleedOn,
    engBleed1On,
    engBleed2On,
    crossBleedOpen,
    packsOn,
    fuelPumpsOn,
    eng1StarterOn,
    eng2StarterOn,
    eng1FuelOpen,
    eng2FuelOpen,
    eng1Running,
    eng2Running,
    eng1N1,
    eng2N1,
    eng1N2,
    eng2N2,
    eng1Egt,
    eng2Egt,
    ductPressurePsi,
    fuelKg: nominalFuelKg,
    fuelFlowKgH: eng1Running ? 1200 : 0,
    landingLights,
    strobeLights,
    navLights,
    taxiLights,
    apMaster,
    apFlightDirector,
    autoThrottle,
    apHeadingHold,
    apLnav,
    apVnav,
    apAltHold,
    apVsHold,
    apFlc,
    apApproach,
    apSpeedMode,
    targetSpeedKts,
    targetMach,
    targetHeadingDeg,
    targetAltitudeFt,
    targetVsFpm,
    autobrakeMode,
    autolandPhase,
    fdPitchCmdDeg: pitch * RAD2DEG,
    fdRollCmdDeg: 0,
    crossTrackNm: 0,
    fmaThrustMode: autoThrottle ? 'SPEED' : 'MAN',
    fmaVertMode: apApproach ? 'G/S' : apAltHold ? 'ALT' : 'FD',
    fmaLatMode: apApproach ? 'LOC' : apLnav ? 'NAV' : apHeadingHold ? 'HDG' : 'FD',
    activeWaypointIndex,
    distanceToNextNm: distDest,
    distanceToDestNm: distDest,
    bearingToDestDeg: brngDest,
    ilsLocDeviation: 0,
    ilsGsDeviation: 0,
    flightTimeSec: 0,
    maxAltFt: depAirport.elevationFt + y * M_TO_FT,
    lastTouchdownFpm: null,
    ecamPage: 'AUTO',
    ecamAllCycling: false,
    ecamAllTimerSec: 0,
    ecamUpperBrightness: 1,
    ecamLowerBrightness: 1,
    ecamEmerCancel: false,
    ecamToConfigTested: false,
    ecamToConfigTimerSec: 0,
    ecamClearedMsgs: [],
    fms: initialFms,
  };
}

export function computePneumaticDuctPsi(state: FlightState): {
  leftPsi: number;
  rightPsi: number;
  manifoldPsi: number;
} {
  const apuSupply = state.apuAvail && state.apuBleedOn ? 41 : 0;
  const eng1Supply = state.eng1Running && state.engBleed1On ? 38 : 0;
  const eng2Supply = state.eng2Running && state.engBleed2On ? 38 : 0;

  let leftPsi = Math.max(apuSupply, eng1Supply);
  let rightPsi = eng2Supply;

  if (state.crossBleedOpen) {
    const shared = Math.max(leftPsi, rightPsi);
    leftPsi = shared;
    rightPsi = shared;
  }

  // Packs draw bleed air: 1 source with packs ON drops below 24 PSI start threshold (~21 PSI);
  // dual running engines keep normal ~28 PSI even with packs ON.
  if (state.packsOn) {
    const dualEng = eng1Supply > 0 && eng2Supply > 0;
    const packDrop = dualEng ? 10 : 20;
    if (leftPsi > 0) leftPsi = Math.max(12, leftPsi - packDrop);
    if (rightPsi > 0) rightPsi = Math.max(12, rightPsi - packDrop);
  }

  if (state.eng1StarterOn && !state.eng1Running && leftPsi > 0) {
    leftPsi = Math.max(0, leftPsi - 4);
  }
  if (state.eng2StarterOn && !state.eng2Running && rightPsi > 0) {
    rightPsi = Math.max(0, rightPsi - 4);
  }

  return {
    leftPsi,
    rightPsi,
    manifoldPsi: Math.max(leftPsi, rightPsi),
  };
}

export function stepFlightPhysics(
  state: FlightState,
  aircraft: AircraftSpec,
  weather: WeatherData,
  depAirport: Airport,
  arrAirport: Airport,
  schedule: FlightSchedule,
  getGroundHeightM: (x: number, z: number) => number,
  dtRaw: number,
): void {
  const dt = Math.min(0.05, Math.max(0.001, dtRaw));
  const prevSecBucket = Math.floor(state.flightTimeSec);
  state.flightTimeSec += dt;

  // Smooth gear door & hydraulic strut actuator sequencing
  const gearTarget = state.gearDown ? 1 : 0;
  const gearInTransit =
    (state.gearDown && state.gearPosition < 0.985) ||
    (!state.gearDown && state.gearPosition > 0.015);
  const doorTarget = gearInTransit ? 1 : 0;
  state.gearDoorPosition +=
    (doorTarget - state.gearDoorPosition) * Math.min(1, dt * (doorTarget > 0.5 ? 4.2 : 2.6));
  if (!gearInTransit) {
    state.gearPosition = gearTarget;
  } else if (state.gearDoorPosition > 0.62) {
    const rate = state.gearDown ? 0.34 : 0.3;
    const step = rate * dt;
    state.gearPosition =
      gearTarget > state.gearPosition
        ? Math.min(gearTarget, state.gearPosition + step)
        : Math.max(gearTarget, state.gearPosition - step);
  }
  const flapsTarget = state.flapsDetent / 4;
  state.flapsActual += (flapsTarget - state.flapsActual) * Math.min(1, dt * 1.8);

  // Electrical power & APU sequence
  if (!state.batteryOn) {
    state.apuStartSwitch = false;
    state.apuAvail = false;
    state.apuGenOn = false;
    if (!state.eng1Running && !state.eng2Running) {
      state.avionicsOn = false;
    }
  }

  const apuFuelFeed = state.fuelKg > 0 && (state.fuelPumpsOn || state.apuMasterOn);
  if (state.batteryOn && state.apuMasterOn && state.apuStartSwitch && apuFuelFeed) {
    state.apuN1 = Math.min(100, state.apuN1 + 18 * dt);
    const egtPeak = state.apuN1 < 75 ? 590 : 395;
    const apuTargetEgt = weather.temperatureC + (state.apuN1 / 100) * (egtPeak - weather.temperatureC);
    state.apuEgt += (apuTargetEgt - state.apuEgt) * Math.min(1, dt * 2.4);
    if (state.apuN1 >= 95) {
      state.apuAvail = true;
      state.apuGenOn = true;
    }
  } else {
    state.apuAvail = false;
    state.apuGenOn = false;
    state.apuN1 = Math.max(0, state.apuN1 - 16 * dt);
    state.apuEgt += (weather.temperatureC - state.apuEgt) * Math.min(1, dt * 1.4);
  }

  // Pneumatic duct pressure
  const duct = computePneumaticDuctPsi(state);
  state.ductPressurePsi += (duct.manifoldPsi - state.ductPressurePsi) * Math.min(1, dt * 5.0);

  // Engine 1 & 2 sequential start, N2 motoring, fuel ignition, and steady spooling
  const stepSingleEngine = (
    engNum: 1 | 2,
    ductPsi: number,
  ) => {
    const is1 = engNum === 1;
    let running = is1 ? state.eng1Running : state.eng2Running;
    let starterOn = is1 ? state.eng1StarterOn : state.eng2StarterOn;
    const fuelOpen = is1 ? state.eng1FuelOpen : state.eng2FuelOpen;
    let n1 = is1 ? state.eng1N1 : state.eng2N1;
    let n2 = is1 ? state.eng1N2 : state.eng2N2;
    let egt = is1 ? state.eng1Egt : state.eng2Egt;

    if (running) {
      if (!fuelOpen || !state.fuelPumpsOn || state.fuelKg <= 0) {
        running = false;
      } else {
        const tgtN1 =
          state.reverseThrust && state.onGround ? 68 : 21 + state.throttle * 79;
        const tgtN2 = 62 + ((tgtN1 - 21) / 79) * 35;
        const tgtEgt = 385 + (n1 / 100) * 485;
        n1 += (tgtN1 - n1) * Math.min(1, dt * 2.2);
        n2 += (tgtN2 - n2) * Math.min(1, dt * 2.5);
        egt += (tgtEgt - egt) * Math.min(1, dt * 1.5);
      }
    }

    if (!running) {
      const canMotor = state.batteryOn && starterOn && ductPsi >= 24;
      const hasIgnition = canMotor && fuelOpen && state.fuelPumpsOn && state.fuelKg > 0 && n2 >= 18;

      if (hasIgnition) {
        n2 = Math.min(62, n2 + 11.5 * dt);
        n1 = Math.min(21, n1 + 5.0 * dt);
        const targetLightOffEgt = n2 < 45 ? 545 : 410;
        egt += (targetLightOffEgt - egt) * Math.min(1, dt * 2.2);
        if (n2 >= 52) {
          running = true;
          starterOn = false;
        }
      } else if (canMotor) {
        // Pneumatic starter motoring N2 without fuel
        n2 += (26 - n2) * Math.min(1, dt * 0.9);
        n1 += (4.5 - n1) * Math.min(1, dt * 0.8);
        egt += (weather.temperatureC - egt) * Math.min(1, dt * 1.5);
      } else {
        // Spooling down
        if (!state.batteryOn || ductPsi < 10) {
          // Valve loses pneumatic assist if unpowered
        }
        n2 = Math.max(0, n2 - 8.5 * dt);
        n1 = Math.max(0, n1 - 7.5 * dt);
        egt += (weather.temperatureC - egt) * Math.min(1, dt * 1.3);
      }
    }

    if (is1) {
      state.eng1Running = running;
      state.eng1StarterOn = starterOn;
      state.eng1N1 = n1;
      state.eng1N2 = n2;
      state.eng1Egt = egt;
    } else {
      state.eng2Running = running;
      state.eng2StarterOn = starterOn;
      state.eng2N1 = n1;
      state.eng2N2 = n2;
      state.eng2Egt = egt;
    }
  };

  stepSingleEngine(1, duct.leftPsi);
  stepSingleEngine(2, duct.rightPsi);

  const avgN1 = (state.eng1N1 + state.eng2N1) * 0.5;
  const apuBurnKgH = state.apuN1 > 10 ? 110 : 0;
  state.fuelFlowKgH =
    (state.eng1Running || state.eng2Running ? 450 + Math.pow(avgN1 / 100, 1.8) * 4600 : 0) +
    apuBurnKgH;
  state.fuelKg = Math.max(0, state.fuelKg - (state.fuelFlowKgH / 3600) * dt);
  if (state.fuelKg <= 0) {
    state.eng1Running = false;
    state.eng2Running = false;
    state.eng1FuelOpen = false;
    state.eng2FuelOpen = false;
    state.apuStartSwitch = false;
    state.apuAvail = false;
  }

  // Atmosphere (ISA Troposphere + Lower Stratosphere with QNH & temperature offsets)
  const atmo = sampleAtmosphereInto(state.y, weather.temperatureC, weather.pressureHpa, _atmoSample);
  const rho = atmo.rho;
  const speedOfSound = atmo.speedOfSound;
  const localGravity = atmo.gravityMs2;

  // Wind vector (meteorological wind direction is FROM, so air moves toward +180 deg)
  const windToRad = ((weather.windDirectionDeg + 180) % 360) * DEG2RAD;
  const windFactor = state.onGround ? 0.45 : 1.0 + Math.min(0.6, Math.max(0, state.y) / 8000);
  const windMs = weather.windSpeedKts * KTS_TO_MS * windFactor;
  const turb = weather.turbulenceLevel;
  const gustTime = state.flightTimeSec;
  const gustX = turb * (Math.sin(gustTime * 1.7) * 2.0 + Math.cos(gustTime * 4.3) * 0.9);
  const gustY = state.onGround
    ? 0
    : turb * (Math.sin(gustTime * 2.9) * 1.6 + Math.cos(gustTime * 5.1) * 0.8);
  const gustZ = turb * (Math.cos(gustTime * 1.9) * 2.0 + Math.sin(gustTime * 3.7) * 0.9);

  _windWorld.set(
    Math.sin(windToRad) * windMs + gustX,
    gustY,
    -Math.cos(windToRad) * windMs + gustZ,
  );

  // Compute aircraft orientation basis
  _euler.set(state.pitch, -state.heading, -state.roll, 'YXZ');
  _quat.setFromEuler(_euler);
  _invQuat.copy(_quat).invert();

  _fwd.set(0, 0, -1).applyQuaternion(_quat).normalize();
  _up.set(0, 1, 0).applyQuaternion(_quat).normalize();
  _right.set(1, 0, 0).applyQuaternion(_quat).normalize();

  // Relative airspeed
  _velWorld.set(state.vx, state.vy, state.vz);
  _relAirWorld.copy(_velWorld).sub(_windWorld);
  const tasMs = _relAirWorld.length();
  const iasMs = tasMs * Math.sqrt(rho / 1.225);

  state.tasKts = tasMs * MS_TO_KTS;
  state.iasKts = iasMs * MS_TO_KTS;
  state.groundSpeedKts = Math.hypot(state.vx, state.vz) * MS_TO_KTS;
  state.mach = tasMs / speedOfSound;
  state.verticalSpeedFpm = state.vy * M_TO_FT * 60;

  // Local airspeed components: Forward = -Z, Up = +Y, Right = +X
  _relAirLocal.copy(_relAirWorld).applyQuaternion(_invQuat);
  const airFwd = -_relAirLocal.z;
  const airUp = _relAirLocal.y;
  const airRight = _relAirLocal.x;

  // On very low speed / stationary ground, keep AoA & sideslip clean without wind-artifact spikes
  const aoaRad =
    state.onGround && state.groundSpeedKts < 12
      ? state.pitch
      : Math.atan2(-airUp, Math.max(8, airFwd));
  const sideslipRad =
    state.onGround && state.groundSpeedKts < 12
      ? 0
      : Math.atan2(airRight, Math.max(8, airFwd));

  state.aoaDeg = THREE.MathUtils.clamp(aoaRad * RAD2DEG, -45, 45);
  state.sideslipDeg = THREE.MathUtils.clamp(sideslipRad * RAD2DEG, -45, 45);

  // Mass & Trim AoA needed for 1G equilibrium flight at current airspeed/flaps
  const totalMassKg = aircraft.emptyMassKg + state.fms.payloadKg + state.fuelKg;
  const qDyn = 0.5 * rho * tasMs * tasMs;
  const trimAoaRad = computeTrimAoaRad(aircraft, totalMassKg, qDyn, state.flapsActual, state.roll, localGravity);
  const trimAoaDeg = trimAoaRad * RAD2DEG;

  // Navigation & ILS calculations (using live FMS arrival airport & selected arrival runway)
  const effectiveArrBase = AIRPORT_MAP[state.fms.arrivalIcao] ?? arrAirport;
  const effectiveArrAirport = resolveAirportWithRunway(effectiveArrBase, state.fms.arrivalRunway);
  const activeRoute = state.fms.waypoints.length > 0 ? state.fms.waypoints : schedule.waypoints;
  const arrOrigin = latLonToWorldXZ(
    effectiveArrAirport.lat,
    effectiveArrAirport.lon,
    depAirport.lat,
    depAirport.lon,
  );
  const distToDestNm = haversineDistanceNm(
    state.lat,
    state.lon,
    effectiveArrAirport.lat,
    effectiveArrAirport.lon,
  );
  state.distanceToDestNm = distToDestNm;
  state.bearingToDestDeg = initialBearingDeg(
    state.lat,
    state.lon,
    effectiveArrAirport.lat,
    effectiveArrAirport.lon,
  );

  // Waypoint sequencing & Cross-Track Error (LNAV)
  let legCourseDeg = state.bearingToDestDeg;
  state.crossTrackNm = 0;
  if (activeRoute.length > 0) {
    const wpIdx = Math.min(state.activeWaypointIndex, activeRoute.length - 1);
    const wp = activeRoute[wpIdx];
    const prevWp = wpIdx > 0 ? activeRoute[wpIdx - 1] : null;
    const dWp = haversineDistanceNm(state.lat, state.lon, wp.lat, wp.lon);
    state.distanceToNextNm = dWp;

    const brngToWp = initialBearingDeg(state.lat, state.lon, wp.lat, wp.lon);
    if (prevWp) {
      legCourseDeg = initialBearingDeg(prevWp.lat, prevWp.lon, wp.lat, wp.lon);
      const legBrngFromPrev = initialBearingDeg(prevWp.lat, prevWp.lon, state.lat, state.lon);
      const dFromPrev = haversineDistanceNm(prevWp.lat, prevWp.lon, state.lat, state.lon);
      const angDiffRad = angleDiffDeg(legBrngFromPrev, legCourseDeg) * DEG2RAD;
      state.crossTrackNm = dFromPrev * Math.sin(angDiffRad);
    } else {
      legCourseDeg = brngToWp;
    }

    const leadTurnNm = THREE.MathUtils.clamp(state.groundSpeedKts / 140, 1.2, 3.8);
    if (dWp < leadTurnNm && wpIdx < activeRoute.length - 1) {
      state.activeWaypointIndex = wpIdx + 1;
    }
  }

  // ILS Localizer & Glideslope relative to selected arrival runway aiming point
  const arrHdgRad = effectiveArrAirport.runwayHeadingDeg * DEG2RAD;
  const arrFwdX = Math.sin(arrHdgRad);
  const arrFwdZ = -Math.cos(arrHdgRad);
  const arrRightX = Math.cos(arrHdgRad);
  const arrRightZ = Math.sin(arrHdgRad);
  const arrAimX =
    arrOrigin.x +
    (effectiveArrAirport.activeRunwayOffsetEastM ?? 0) -
    arrFwdX * (effectiveArrAirport.runwayLengthM * 0.34);
  const arrAimZ =
    arrOrigin.z -
    (effectiveArrAirport.activeRunwayOffsetNorthM ?? 0) -
    arrFwdZ * (effectiveArrAirport.runwayLengthM * 0.34);
  const dxArr = state.x - arrAimX;
  const dzArr = state.z - arrAimZ;
  const alongDistM = dxArr * arrFwdX + dzArr * arrFwdZ;
  const crossDistM = dxArr * arrRightX + dzArr * arrRightZ;
  const distBeforeThresholdM = Math.max(100, -alongDistM);
  const locAngleDeg = Math.atan2(crossDistM, distBeforeThresholdM) * RAD2DEG;
  state.ilsLocDeviation = THREE.MathUtils.clamp(-locAngleDeg / 2.5, -1, 1);

  const idealGsAltM = distBeforeThresholdM * Math.tan(3.0 * DEG2RAD);
  const arrElevM = (effectiveArrAirport.elevationFt - depAirport.elevationFt) * FT_TO_M;
  const gsAngleErrDeg =
    Math.atan2(state.y - Math.max(0, arrElevM) - idealGsAltM, distBeforeThresholdM) * RAD2DEG;
  state.ilsGsDeviation = THREE.MathUtils.clamp(-gsAngleErrDeg / 0.7, -1, 1);

  // ==========================================================
  // ENHANCED AUTOFLIGHT SYSTEM (FD, LNAV, VNAV, FLC, AUTOLAND)
  // ==========================================================
  const activeWp =
    activeRoute.length > 0
      ? activeRoute[Math.min(state.activeWaypointIndex, activeRoute.length - 1)]
      : null;

  if (state.avionicsOn && state.apVnav && activeWp && !state.apApproach) {
    state.targetAltitudeFt = activeWp.altFt;
    const wpSpeed = 'speedKts' in activeWp && typeof activeWp.speedKts === 'number' ? activeWp.speedKts : null;
    if (state.fms.approachPhaseActive) {
      state.targetSpeedKts = state.fms.vAppKts;
    } else if (wpSpeed !== null) {
      state.targetSpeedKts = state.altitudeFt < 10000 ? Math.min(250, wpSpeed) : wpSpeed;
    } else {
      const econ = computeEconSpeedTargets(aircraft, state.fms.costIndex, state.fms.cruiseAltFt);
      state.targetMach = econ.cruiseMach;
      state.targetSpeedKts = state.altitudeFt < 10000 ? 250 : econ.climbIasKts;
    }
  } else if (state.avionicsOn && state.fms.approachPhaseActive && state.autoThrottle && !state.apApproach) {
    state.targetSpeedKts = state.fms.vAppKts;
  }

  const effectiveTargetIasKts =
    state.apSpeedMode === 'MACH'
      ? state.targetMach * speedOfSound * Math.sqrt(rho / 1.225) * MS_TO_KTS
      : state.targetSpeedKts;

  // Autoland Phase state machine
  if (state.avionicsOn && state.apMaster && state.apApproach) {
    if (state.onGround) {
      state.autolandPhase = 'ROLLOUT';
    } else if (state.radioAltFt <= 55 && state.distanceToDestNm < 2.5) {
      state.autolandPhase = 'FLARE';
    } else {
      state.autolandPhase = 'LOC_GS';
    }
  } else {
    state.autolandPhase = 'NONE';
  }

  // Lateral Flight Director Guidance
  let desiredHdgDeg = state.targetHeadingDeg;
  if (state.apApproach) {
    const locCorrection = state.ilsLocDeviation * 32;
    desiredHdgDeg = (effectiveArrAirport.runwayHeadingDeg + locCorrection + 360) % 360;
    state.fmaLatMode =
      state.autolandPhase === 'ROLLOUT'
        ? 'ROLLOUT'
        : Math.abs(state.ilsLocDeviation) < 0.8
          ? 'LOC'
          : 'LOC*';
  } else if (state.apLnav && activeWp) {
    const brngWp = initialBearingDeg(state.lat, state.lon, activeWp.lat, activeWp.lon);
    const xtkCorr = THREE.MathUtils.clamp(-state.crossTrackNm * 14, -35, 35);
    desiredHdgDeg =
      state.distanceToNextNm < 6 ? brngWp : (legCourseDeg + xtkCorr + 360) % 360;
    state.fmaLatMode = 'NAV';
  } else if (state.apHeadingHold) {
    desiredHdgDeg = state.targetHeadingDeg;
    state.fmaLatMode = 'HDG';
  } else {
    state.fmaLatMode = state.apFlightDirector ? 'HDG SEL' : 'MAN';
  }

  const maxBankDeg = state.apApproach ? 18 : 25;
  const hdgErrDeg = angleDiffDeg(desiredHdgDeg, state.heading * RAD2DEG);
  const fdBankDeg = THREE.MathUtils.clamp(hdgErrDeg * 1.25, -maxBankDeg, maxBankDeg);
  state.fdRollCmdDeg = fdBankDeg;

  // Vertical Flight Director Guidance (physics-based flight path + trim AoA)
  const altErrFt = state.targetAltitudeFt - state.altitudeFt;
  let desiredVsFpm = 0;

  if (state.autolandPhase === 'FLARE') {
    desiredVsFpm = -120;
    state.fmaVertMode = 'FLARE';
  } else if (state.autolandPhase === 'ROLLOUT') {
    desiredVsFpm = 0;
    state.fmaVertMode = 'ROLLOUT';
  } else if (state.apApproach) {
    // Follow 3-deg glideslope geometry: V_gs = -GS_kts * 101.27 * tan(3 deg)
    const gsSlopeFpm = -Math.max(100, state.groundSpeedKts) * 5.31;
    desiredVsFpm = THREE.MathUtils.clamp(gsSlopeFpm + state.ilsGsDeviation * 650, -1600, 300);
    state.fmaVertMode = Math.abs(state.ilsGsDeviation) < 0.75 ? 'G/S' : 'G/S*';
  } else if (state.apFlc || state.apVnav) {
    if (Math.abs(altErrFt) < 280) {
      desiredVsFpm = THREE.MathUtils.clamp(altErrFt * 3.0, -1500, 1500);
      state.fmaVertMode = Math.abs(altErrFt) < 40 ? 'ALT' : 'ALT*';
    } else if (state.apVnav && activeWp) {
      const dAlt = activeWp.altFt - state.altitudeFt;
      const timeToWpMin = Math.max(
        0.5,
        (state.distanceToNextNm / Math.max(120, state.groundSpeedKts)) * 60,
      );
      const reqVs = THREE.MathUtils.clamp(dAlt / timeToWpMin, -2800, 2600);
      desiredVsFpm = Math.abs(reqVs) < 150 ? dAlt * 2.5 : reqVs;
      state.fmaVertMode = dAlt > 200 ? 'VNAV CLB' : dAlt < -200 ? 'VNAV DES' : 'VNAV PTH';
    } else {
      const spdDiff = state.iasKts - effectiveTargetIasKts;
      if (altErrFt > 0) {
        desiredVsFpm = THREE.MathUtils.clamp(1900 + spdDiff * 35, 300, 3400);
        state.fmaVertMode = 'OP CLB';
      } else {
        desiredVsFpm = THREE.MathUtils.clamp(-1800 + spdDiff * 35, -3400, -300);
        state.fmaVertMode = 'OP DES';
      }
    }
  } else if (state.apVsHold) {
    if (Math.abs(altErrFt) < 260 && Math.sign(state.targetVsFpm) === Math.sign(altErrFt)) {
      desiredVsFpm = THREE.MathUtils.clamp(altErrFt * 2.8, -1200, 1200);
      state.fmaVertMode = 'ALT*';
      if (Math.abs(altErrFt) < 35) {
        state.apVsHold = false;
        state.apAltHold = true;
      }
    } else {
      desiredVsFpm = state.targetVsFpm;
      state.fmaVertMode = 'V/S';
    }
  } else if (state.apAltHold) {
    desiredVsFpm = THREE.MathUtils.clamp(altErrFt * 3.2, -2400, 2400);
    state.fmaVertMode = Math.abs(altErrFt) > 120 ? 'ALT*' : 'ALT';
  } else {
    state.fmaVertMode = state.apFlightDirector ? 'FD' : 'MAN';
  }

  // Convert desired V/S into target Flight Path Angle (gamma) + Equilibrium Trim AoA
  const desiredVsMs = desiredVsFpm / (M_TO_FT * 60);
  const gammaSin = THREE.MathUtils.clamp(desiredVsMs / Math.max(45, tasMs), -0.35, 0.35);
  const targetGammaDeg = Math.asin(gammaSin) * RAD2DEG;
  const vsDampDeg = THREE.MathUtils.clamp((desiredVsFpm - state.verticalSpeedFpm) * 0.0022, -4.5, 4.5);

  const fdPitchDeg =
    state.autolandPhase === 'FLARE'
      ? THREE.MathUtils.clamp(trimAoaDeg + 0.8 + vsDampDeg * 0.4, 3.5, 9.5)
      : THREE.MathUtils.clamp(targetGammaDeg + trimAoaDeg + vsDampDeg, -14, 18);
  state.fdPitchCmdDeg = fdPitchDeg;

  // Auto-Throttle & Alpha-Floor Protection
  const alphaFloor = !state.onGround && state.avionicsOn && state.aoaDeg > 14.5;
  if (alphaFloor) {
    state.throttle = 1.0;
    state.fmaThrustMode = 'A.FLOOR';
  } else if (state.avionicsOn && state.autolandPhase === 'FLARE' && state.radioAltFt <= 26) {
    state.throttle = THREE.MathUtils.damp(state.throttle, 0, 5, dt);
    state.fmaThrustMode = 'RETARD';
  } else if (state.avionicsOn && state.autolandPhase === 'ROLLOUT') {
    state.throttle = 0;
    state.fmaThrustMode = 'IDLE';
  } else if (state.avionicsOn && state.autoThrottle && !state.onGround) {
    if (state.apFlc && Math.abs(altErrFt) > 300) {
      if (altErrFt > 0) {
        state.throttle = THREE.MathUtils.damp(state.throttle, 0.92, 3, dt);
        state.fmaThrustMode = 'THR CLB';
      } else {
        state.throttle = THREE.MathUtils.damp(state.throttle, 0.08, 3, dt);
        state.fmaThrustMode = 'THR IDLE';
      }
    } else {
      const spdErr = effectiveTargetIasKts - state.iasKts;
      const thrustGain = state.apApproach ? 0.015 : 0.011;
      state.throttle = THREE.MathUtils.clamp(
        state.throttle + spdErr * thrustGain * dt * 5,
        0.04,
        1,
      );
      state.fmaThrustMode = state.apSpeedMode === 'MACH' ? 'MACH' : 'SPEED';
    }
  } else {
    const isTakeoffThrustRegime =
      (state.onGround || state.radioAltFt < state.fms.accelAltFt) &&
      state.throttle >= 0.82 &&
      state.throttle < 0.97 &&
      !state.reverseThrust;
    if (isTakeoffThrustRegime && aircraft.manufacturer === 'Airbus' && state.fms.flexTempC) {
      state.fmaThrustMode = `MAN FLX ${Math.round(state.fms.flexTempC)}`;
    } else if (isTakeoffThrustRegime && aircraft.manufacturer === 'Boeing' && state.fms.boeingDerate !== 'TO') {
      state.fmaThrustMode = `D-${state.fms.boeingDerate}`;
    } else {
      state.fmaThrustMode = state.reverseThrust
        ? 'REV'
        : state.throttle > 0.93
          ? 'TOGA'
          : 'MAN THR';
    }
  }

  let cmdPitchRate = 0;
  let cmdRollRate = 0;
  let cmdYawRate = 0;

  if (state.avionicsOn && state.apMaster && !state.onGround) {
    if (state.apHeadingHold || state.apLnav || state.apApproach) {
      const bankErr = fdBankDeg * DEG2RAD - state.roll;
      cmdRollRate = THREE.MathUtils.clamp(bankErr * 2.1, -0.52, 0.52);
    }
    const pitchErrRad = fdPitchDeg * DEG2RAD - state.pitch;
    cmdPitchRate = THREE.MathUtils.clamp(pitchErrRad * 1.85, -0.42, 0.42);

    if (Math.abs(state.elevatorInput) > 0.45 || Math.abs(state.aileronInput) > 0.45) {
      state.apMaster = false;
    }
  } else {
    const qControl = THREE.MathUtils.clamp((state.iasKts - 35) / 100, 0.05, 1.15);
    cmdPitchRate =
      (state.elevatorInput + state.pitchTrim * 0.25) * aircraft.pitchAuthority * qControl * 0.72;
    cmdRollRate = state.aileronInput * aircraft.rollAuthority * qControl * 1.15;
    cmdYawRate = state.rudderInput * aircraft.yawAuthority * qControl * 0.55;
  }

  // Aerodynamic forces (Lift, Drag, Weight/Gravity, Thrust) via zero-GC AerodynamicsSystem
  const groundY = getGroundHeightM(state.x, state.z);
  const aglM = Math.max(0, state.y - groundY);

  let derateScale = 1.0;
  if (
    !state.autoThrottle &&
    !state.reverseThrust &&
    (state.onGround || state.radioAltFt < state.fms.accelAltFt) &&
    state.throttle >= 0.82 &&
    state.throttle < 0.97
  ) {
    if (aircraft.manufacturer === 'Airbus' && state.fms.flexTempC) {
      derateScale = THREE.MathUtils.clamp(
        1 - Math.max(0, state.fms.flexTempC - weather.temperatureC) * 0.004,
        0.82,
        1.0,
      );
    } else if (aircraft.manufacturer === 'Boeing') {
      derateScale =
        state.fms.boeingDerate === 'TO-2' ? 0.84 : state.fms.boeingDerate === 'TO-1' ? 0.91 : 1.0;
    }
  }

  _aeroInput.tasMs = tasMs;
  _aeroInput.altM = state.y;
  _aeroInput.aglM = aglM;
  _aeroInput.aoaRad = aoaRad;
  _aeroInput.sideslipRad = sideslipRad;
  _aeroInput.rollRad = state.roll;
  _aeroInput.gForce = state.gForce;
  _aeroInput.totalMassKg = totalMassKg;
  _aeroInput.payloadKg = state.fms.payloadKg;
  _aeroInput.fuelKg = state.fuelKg;
  _aeroInput.zfwCgPct = state.fms.zfwCgPct;
  _aeroInput.elevatorInput = state.elevatorInput;
  _aeroInput.pitchTrim = state.pitchTrim;
  _aeroInput.flapsActual = state.flapsActual;
  _aeroInput.gearPosition = state.gearPosition;
  _aeroInput.spoilersDetent = state.spoilersDetent;
  _aeroInput.onGround = state.onGround;
  _aeroInput.eng1Running = state.eng1Running;
  _aeroInput.eng2Running = state.eng2Running;
  _aeroInput.eng1N1 = state.eng1N1;
  _aeroInput.eng2N1 = state.eng2N1;
  _aeroInput.reverseThrust = state.reverseThrust;
  _aeroInput.derateScale = derateScale;
  _aeroInput.seaLevelTempC = weather.temperatureC;
  _aeroInput.seaLevelQnhHpa = weather.pressureHpa;

  const forces = computeAerodynamicForcesInto(aircraft, _aeroInput, atmo, _aeroForces);
  const liftN = forces.liftN;
  const dragN = forces.dragN;
  const thrustN = forces.thrustN;
  const weightN = forces.weightN;

  state.liftKn = liftN / 1000;
  state.dragKn = dragN / 1000;
  state.thrustKn = thrustN / 1000;
  state.weightKn = weightN / 1000;
  state.liftToDrag = forces.liftToDrag;
  state.cgPctMac = forces.cg.cgPctMac;
  state.cgOffsetZM = forces.cg.cgOffsetZM;
  state.staticMarginPct = forces.cg.staticMarginPct;
  state.pitchingMomentCm = forces.cg.pitchingMomentCm;
  state.stabTrimDeg = THREE.MathUtils.damp(
    state.stabTrimDeg,
    state.apMaster ? forces.cg.idealStabTrimDeg : state.pitchTrim * 0.7 + forces.cg.idealStabTrimDeg * 0.3,
    4,
    dt,
  );
  state.noseGearLoadPct = forces.cg.noseGearLoadPct;
  state.vStallCurrentKts = forces.vStallCurrentKts;
  state.specificExcessPowerFpm = forces.specificExcessPowerFpm;
  state.wingFlexRatio = forces.wingFlexRatio;
  state.thrustLapsePct = forces.thrustLapsePct;
  state.stallWarning = forces.stallWarning;
  state.overspeedWarning = forces.overspeedWarning;

  // Compute force vectors in World Space (Gravity + Thrust + Drag + Lift + SideForce)
  _forceWorld.set(0, -weightN, 0);
  _forceWorld.addScaledVector(_fwd, thrustN);

  if (tasMs > 0.5) {
    _dragDir.copy(_relAirWorld).normalize().negate();
    _forceWorld.addScaledVector(_dragDir, dragN);

    _liftDir.crossVectors(_right, _relAirWorld).normalize();
    if (_liftDir.lengthSq() < 0.01) _liftDir.copy(_up);
    _forceWorld.addScaledVector(_liftDir, liftN);

    _forceWorld.addScaledVector(_right, forces.sideForceN);
  }

  // Integrate velocity
  const accelX = _forceWorld.x / totalMassKg;
  const accelY = _forceWorld.y / totalMassKg;
  const accelZ = _forceWorld.z / totalMassKg;

  state.vx += accelX * dt;
  state.vy += accelY * dt;
  state.vz += accelZ * dt;

  // G-force load factor along aircraft Up
  const netLiftAcc = _forceWorld.dot(_up) / totalMassKg + localGravity * _up.y;
  state.gForce += (netLiftAcc / localGravity - state.gForce) * Math.min(1, dt * 8);

  // Integrate position
  state.x += state.vx * dt;
  state.y += state.vy * dt;
  state.z += state.vz * dt;

  // Ground contact & realistic 3-point oleo-pneumatic landing gear physics
  const newGroundY = getGroundHeightM(state.x, state.z);
  const gearClearanceM = 0.0;
  const wasOnGround = state.onGround;
  const mainTireRadiusM = aircraft.id === 'B787' ? 0.62 : 0.52;
  const noseTireRadiusM = aircraft.id === 'B787' ? 0.45 : 0.36;

  if (state.y <= newGroundY + gearClearanceM) {
    const sinkRateMs = -state.vy;
    if (!wasOnGround && sinkRateMs > 0.35) {
      state.lastTouchdownFpm = Math.round(state.vy * M_TO_FT * 60);
      if (state.spoilersArmed) {
        state.spoilersDetent = 1;
        state.spoilersArmed = false;
      }
      if (state.gearPosition > 0.65) {
        // Touchdown oleo shock absorption spike proportional to vertical sink velocity
        const sinkImpact = THREE.MathUtils.clamp(sinkRateMs / 3.4, 0, 0.85);
        const rollBias = THREE.MathUtils.clamp(state.roll * 2.5, -0.25, 0.25);
        state.gearLeftCompression = THREE.MathUtils.clamp(0.36 + sinkImpact * 0.64 - rollBias, 0.1, 1);
        state.gearRightCompression = THREE.MathUtils.clamp(0.36 + sinkImpact * 0.64 + rollBias, 0.1, 1);
        if (state.pitch < 0.03) {
          state.gearNoseCompression = THREE.MathUtils.clamp(0.3 + sinkImpact * 0.55, 0.05, 1);
        }
      }
    }
    state.y = newGroundY + gearClearanceM;
    // Slight damped oleo rebound only on very hard (> 530 fpm) un-flared impacts
    if (!wasOnGround && sinkRateMs > 2.7 && state.gearPosition > 0.65) {
      state.vy = Math.min(0.95, (sinkRateMs - 2.6) * 0.24);
    } else if (state.vy < 0) {
      state.vy = 0;
    }
    state.onGround = true;

    const groundSpd = Math.hypot(state.vx, state.vz);
    const autobrakeForce =
      !state.onGround || state.throttle > 0.25 || state.autobrakeMode === 'OFF' || groundSpd < 10
        ? 0
        : state.autobrakeMode === 'MAX'
          ? 0.65
          : state.autobrakeMode === 'MED'
            ? 0.4
            : 0.22;

    let appliedDecelMs2 = 0;
    const brakeEffort = state.parkingBrake ? 1 : Math.max(state.wheelBrake, autobrakeForce > 0 ? autobrakeForce / 0.65 : 0);

    if (groundSpd > 0.05) {
      const rollingMu = state.gearPosition > 0.5 ? 0.014 : 0.34;
      const brakeMu = state.gearPosition > 0.5
        ? (state.parkingBrake ? 0.45 : Math.max(state.wheelBrake * 0.38, autobrakeForce))
        : 0.25;
      const totalMu = rollingMu + brakeMu;
      const normalWeight = Math.max(0, totalMassKg * GRAVITY - liftN);
      const decel = (totalMu * normalWeight) / totalMassKg;
      appliedDecelMs2 = decel;
      const newSpd = Math.max(0, groundSpd - decel * dt);

      const fwdDot = state.vx * _fwd.x + state.vz * _fwd.z;
      const signedSpd = Math.sign(fwdDot || 1) * newSpd;
      state.vx = THREE.MathUtils.lerp(state.vx, _fwd.x * signedSpd, Math.min(1, dt * 6));
      state.vz = THREE.MathUtils.lerp(state.vz, _fwd.z * signedSpd, Math.min(1, dt * 6));
    } else if (state.parkingBrake || thrustN < totalMassKg * 0.15) {
      state.vx *= Math.max(0, 1 - dt * 8);
      state.vz *= Math.max(0, 1 - dt * 8);
    }

    // Ground attitude damping & smooth takeoff rotation
    state.roll *= Math.max(0, 1 - dt * 8);
    if (state.pitch < -0.025) state.pitch = THREE.MathUtils.damp(state.pitch, 0, 8, dt);

    if (state.iasKts > aircraft.vRotateKts * 0.65) {
      // Allow smooth rotation upward & downward, with mild nose-down settling only at low rotation speed
      const noseHeavy = state.iasKts < aircraft.vRotateKts * 0.85 ? -0.08 * state.pitch : 0;
      state.pitch = THREE.MathUtils.clamp(
        state.pitch + (cmdPitchRate * 0.85 + noseHeavy) * dt,
        -0.025,
        0.28,
      );
    } else {
      // Subtle nose-down pitch squat onto nose oleo under heavy braking
      const brakeDivePitch = -THREE.MathUtils.clamp((appliedDecelMs2 / GRAVITY) * 0.028, 0, 0.015);
      state.pitch = THREE.MathUtils.damp(state.pitch, brakeDivePitch, 5, dt);
    }

    // Nosewheel steering (manual or Autoland ROLLOUT)
    let steerInput = state.rudderInput + state.aileronInput * 0.45;
    if (state.autolandPhase === 'ROLLOUT' && groundSpd > 6) {
      const rwyErr = angleDiffDeg(effectiveArrAirport.runwayHeadingDeg, state.heading * RAD2DEG);
      steerInput = THREE.MathUtils.clamp(rwyErr * 0.08 + state.ilsLocDeviation * 0.7, -1, 1);
    }
    const steerScale =
      THREE.MathUtils.clamp(groundSpd / 12, 0, 1) *
      (1 - THREE.MathUtils.clamp(groundSpd / 110, 0, 0.7));
    state.heading = wrapAngleRad(state.heading + steerInput * steerScale * 0.45 * dt);

    // 3-point Oleo-Pneumatic Compression, Bogie Beam Tilt, Steering & Wheel Spin-Up
    if (state.gearPosition > 0.5) {
      const netWeightRatio = THREE.MathUtils.clamp(
        (totalMassKg * GRAVITY - liftN) / Math.max(1, totalMassKg * GRAVITY),
        0.04,
        1.75,
      );
      const decelG = appliedDecelMs2 / GRAVITY + (state.reverseThrust ? 0.14 : 0);
      const noseContactFrac = THREE.MathUtils.clamp(1 - (state.pitch - 0.012) / 0.042, 0, 1);
      const brakingWeightTransfer = THREE.MathUtils.clamp(decelG * 0.55, 0, 0.36);

      const cgNoseBias = THREE.MathUtils.clamp(state.noseGearLoadPct / 13.5, 0.55, 1.55);
      const targetNoseComp = THREE.MathUtils.clamp(
        (0.45 * netWeightRatio * cgNoseBias + brakingWeightTransfer) * noseContactFrac,
        0,
        1,
      );
      const aftShift = 1 + THREE.MathUtils.clamp(state.pitch * 1.4, 0, 0.28);
      const lateralTurnShift = THREE.MathUtils.clamp(
        steerInput * (groundSpd / 45) * 0.16 + state.roll * 2.2,
        -0.32,
        0.32,
      );
      const baseMainComp = THREE.MathUtils.clamp(0.52 * netWeightRatio * aftShift, 0.06, 1);
      const targetLeftComp = THREE.MathUtils.clamp(baseMainComp * (1 - lateralTurnShift), 0.05, 1);
      const targetRightComp = THREE.MathUtils.clamp(baseMainComp * (1 + lateralTurnShift), 0.05, 1);

      state.gearNoseCompression = THREE.MathUtils.damp(state.gearNoseCompression, targetNoseComp, 8.5, dt);
      state.gearLeftCompression = THREE.MathUtils.damp(state.gearLeftCompression, targetLeftComp, 8.5, dt);
      state.gearRightCompression = THREE.MathUtils.damp(state.gearRightCompression, targetRightComp, 8.5, dt);

      // Keep 4-wheel tandem bogie beam aligned parallel with runway during takeoff rotation / braking
      const targetBogieTiltDeg =
        -state.pitch * RAD2DEG - brakeEffort * THREE.MathUtils.clamp(groundSpd / 20, 0, 1) * 1.4;
      state.gearBogieTiltDeg = THREE.MathUtils.damp(state.gearBogieTiltDeg, targetBogieTiltDeg, 11, dt);

      // Nosewheel steering tiller/rudder sweep angle
      const highSpeedDamp = 1 - THREE.MathUtils.clamp(state.groundSpeedKts / 95, 0, 0.78);
      const targetSteerDeg =
        state.gearNoseCompression > 0.03
          ? THREE.MathUtils.clamp(steerInput * 52 * highSpeedDamp, -52, 52)
          : 0;
      state.gearNoseSteerDeg = THREE.MathUtils.damp(state.gearNoseSteerDeg, targetSteerDeg, 10, dt);

      // Wheel angular spin-up via runway contact
      const targetMainSpin = groundSpd / mainTireRadiusM;
      state.gearMainWheelRadSec = THREE.MathUtils.damp(state.gearMainWheelRadSec, targetMainSpin, 18, dt);

      if (state.gearNoseCompression > 0.03) {
        const targetNoseSpin = groundSpd / noseTireRadiusM;
        state.gearNoseWheelRadSec = THREE.MathUtils.damp(state.gearNoseWheelRadSec, targetNoseSpin, 18, dt);
      } else {
        // Nosewheels lifted during rotation: coast down via bearing drag
        state.gearNoseWheelRadSec = THREE.MathUtils.damp(state.gearNoseWheelRadSec, 0, 0.45, dt);
      }
    } else {
      state.gearNoseCompression = 0;
      state.gearLeftCompression = 0;
      state.gearRightCompression = 0;
      state.gearNoseSteerDeg = 0;
      state.gearMainWheelRadSec = 0;
      state.gearNoseWheelRadSec = 0;
    }
  } else {
    state.onGround = false;

    // Airborne landing gear extension/retraction kinematics
    state.gearNoseCompression = THREE.MathUtils.damp(state.gearNoseCompression, 0, 7, dt);
    state.gearLeftCompression = THREE.MathUtils.damp(state.gearLeftCompression, 0, 7, dt);
    state.gearRightCompression = THREE.MathUtils.damp(state.gearRightCompression, 0, 7, dt);
    state.gearNoseSteerDeg = THREE.MathUtils.damp(state.gearNoseSteerDeg, 0, 8, dt);

    // Authentic B787 hydraulic bogie beam tilt: +12.5 deg (aft wheels down) when extended in air, ~0 deg stowed
    const targetAirBogieDeg =
      state.gearPosition > 0.55 ? 12.5 * THREE.MathUtils.clamp((state.gearPosition - 0.55) / 0.35, 0, 1) : 0;
    state.gearBogieTiltDeg = THREE.MathUtils.damp(state.gearBogieTiltDeg, targetAirBogieDeg, 4.5, dt);

    // Airborne wheel spin coast-down (rapid hydraulic retraction braking when gear is selected UP)
    const wheelBrakeLambda = state.gearDown ? 0.35 : 5.5;
    state.gearMainWheelRadSec = THREE.MathUtils.damp(state.gearMainWheelRadSec, 0, wheelBrakeLambda, dt);
    state.gearNoseWheelRadSec = THREE.MathUtils.damp(state.gearNoseWheelRadSec, 0, wheelBrakeLambda, dt);

    // Airborne rotational kinematics & aerodynamic stability
    // Longitudinal stability seeks 1G trimmed AoA (not AoA=0 dive!), plus Airbus FBW gentle path-hold when stick neutral
    const isManualNeutral =
      !state.apMaster &&
      Math.abs(state.elevatorInput) < 0.04 &&
      aircraft.cockpitType === 'airbus_sidestick';
    const aoaRestoringTarget = isManualNeutral ? aoaRad : trimAoaRad - state.pitchTrim * 0.25;
    const cgStabilityGain = THREE.MathUtils.clamp(state.staticMarginPct / 13.0, 0.45, 1.55);
    const naturalPitchRestoring = state.apMaster
      ? 0
      : (aoaRestoringTarget - aoaRad) * 0.42 * cgStabilityGain;

    // Mild dihedral roll restoring when stick neutral
    const naturalRollDamp =
      !state.apMaster && Math.abs(state.aileronInput) < 0.04 && Math.abs(state.roll) < 0.14
        ? -state.roll * 0.18
        : -state.roll * 0.03;

    // Coordinated bank turn rate g * tan(phi) / V + positive weathercock directional stability (+sideslip)
    const coordinatedTurnYaw =
      (Math.tan(THREE.MathUtils.clamp(state.roll, -1.05, 1.05)) * GRAVITY) /
      Math.max(40, tasMs);
    const weathercockYaw = sideslipRad * 0.65;

    state.pitch = THREE.MathUtils.clamp(
      state.pitch + (cmdPitchRate + naturalPitchRestoring) * dt,
      -0.85,
      0.85,
    );
    state.roll = THREE.MathUtils.clamp(
      state.roll + (cmdRollRate + naturalRollDamp) * dt,
      -1.35,
      1.35,
    );
    state.heading = wrapAngleRad(
      state.heading + (cmdYawRate + coordinatedTurnYaw + weathercockYaw) * dt,
    );

    // Stall nose-drop buffet
    if (state.stallWarning && state.aoaDeg > 16) {
      state.pitch -= 0.18 * dt;
      state.roll += Math.sin(state.flightTimeSec * 9) * 0.12 * dt;
    }
  }

  // Sync lat/lon & altitude telemetry
  const coords = worldXZToLatLon(state.x, state.z, depAirport.lat, depAirport.lon);
  state.lat = coords.lat;
  state.lon = coords.lon;
  state.altitudeFt = depAirport.elevationFt + state.y * M_TO_FT;
  state.radioAltFt = Math.max(0, (state.y - newGroundY) * M_TO_FT);
  if (state.altitudeFt > state.maxAltFt) {
    state.maxAltFt = state.altitudeFt;
  }

  // Step ECAM Control Panel (ALL cycle & T.O CONFIG test timer)
  if (state.ecamAllCycling) {
    state.ecamAllTimerSec += dt;
    if (state.ecamAllTimerSec >= 2.0) {
      state.ecamAllTimerSec = 0;
      const cycleOrder: FlightState['ecamPage'][] = [
        'ENG',
        'BLEED',
        'PRESS',
        'ELEC',
        'HYD',
        'FUEL',
        'APU',
        'COND',
        'DOOR',
        'WHEEL',
        'F_CTL',
        'STS',
      ];
      const idx = cycleOrder.indexOf(state.ecamPage);
      state.ecamPage = cycleOrder[(idx + 1) % cycleOrder.length];
    }
  }
  if (state.ecamToConfigTested) {
    state.ecamToConfigTimerSec = Math.max(0, state.ecamToConfigTimerSec - dt);
    if (state.ecamToConfigTimerSec <= 0) {
      state.ecamToConfigTested = false;
    }
  }

  // Refresh live FMS fuel predictions, leg ETAs, and VREF once per second
  if (Math.floor(state.flightTimeSec) !== prevSecBucket) {
    recomputeFmsCalculations(state, aircraft, weather);
  }
}
