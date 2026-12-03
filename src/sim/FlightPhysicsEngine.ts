import * as THREE from 'three';
import {
  AIRPORT_MAP,
  haversineDistanceNm,
  initialBearingDeg,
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
const GRAVITY = 9.80665;

// Reusable math objects (Zero-GC in animation loop)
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

function computeAirDensity(altM: number, seaLevelTempC = 15): { rho: number; speedOfSound: number } {
  const h = Math.max(0, altM);
  const tempK = Math.max(216.65, 273.15 + seaLevelTempC - 0.0065 * h);
  const pressureRatio = Math.pow(Math.max(0.05, 1 - 2.25577e-5 * h), 5.25588);
  const rho = 1.225 * pressureRatio * (288.15 / tempK);
  const speedOfSound = Math.sqrt(1.4 * 287.05 * tempK);
  return { rho, speedOfSound };
}

function computeTrimAoaRad(
  aircraft: AircraftSpec,
  massKg: number,
  qDyn: number,
  flapsActual: number,
  rollRad = 0,
): number {
  const bankLoadFactor = 1 / Math.max(0.5, Math.cos(rollRad));
  const requiredLiftN = massKg * GRAVITY * bankLoadFactor;
  const denom = Math.max(12000, qDyn * aircraft.wingAreaM2);
  const clReq = requiredLiftN / denom;
  const aoaRad = (clReq - aircraft.cl0 - flapsActual * 0.85) / aircraft.clAlpha;
  return THREE.MathUtils.clamp(aoaRad, -0.06, 0.24);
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

  // Base state on departure runway
  let x = 0;
  let z = 0;
  let y = 0;
  let lat = depAirport.lat;
  let lon = depAirport.lon;
  let heading = rwyHdgRad;
  let pitch = 0;
  let roll = 0;
  let vx = 0;
  let vy = 0;
  let vz = 0;
  let gearDown = true;
  let gearPosition = 1;
  let flapsDetent = 1;
  let flapsActual = 0.25;
  let throttle = 0;
  let parkingBrake = false;
  let batteryOn = true;
  let avionicsOn = true;
  let eng1Running = true;
  let eng2Running = true;
  let eng1N1 = 22;
  let eng2N1 = 22;
  let eng1Egt = 410;
  let eng2Egt = 410;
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
    eng1Running = false;
    eng2Running = false;
    eng1N1 = 0;
    eng2N1 = 0;
    eng1Egt = 26;
    eng2Egt = 26;
    landingLights = false;
    strobeLights = false;
    taxiLights = false;
  } else if (phase === FlightPhaseStart.APPROACH) {
    // 4.5 NM final approach to arrival airport
    const arrOrigin = latLonToWorldXZ(arrAirport.lat, arrAirport.lon, depAirport.lat, depAirport.lon);
    const distM = 4.5 * 1852;
    const backX = -Math.sin(arrHdgRad) * distM;
    const backZ = Math.cos(arrHdgRad) * distM;
    x = arrOrigin.x + backX;
    z = arrOrigin.z + backZ;
    const arrElevM = (arrAirport.elevationFt - depAirport.elevationFt) * FT_TO_M;
    const altAglM = 1480 * FT_TO_M; // ~3 deg glideslope at 4.5 NM
    y = Math.max(0, arrElevM) + altAglM;
    const ll = worldXZToLatLon(x, z, depAirport.lat, depAirport.lon);
    lat = ll.lat;
    lon = ll.lon;
    heading = arrHdgRad;

    const { rho } = computeAirDensity(y);
    const iasTargetMs = (aircraft.vRefKts + 6) * KTS_TO_MS;
    const tasMs = iasTargetMs / Math.sqrt(rho / 1.225);
    const gsAngleRad = 3.0 * DEG2RAD;
    vx = Math.sin(heading) * tasMs * Math.cos(gsAngleRad);
    vz = -Math.cos(heading) * tasMs * Math.cos(gsAngleRad);
    vy = -tasMs * Math.sin(gsAngleRad);

    onGround = false;
    gearDown = true;
    gearPosition = 1;
    flapsDetent = 3;
    flapsActual = 0.75;
    // Compute exact equilibrium pitch for 3-deg glideslope
    const qDynInit = 0.5 * rho * tasMs * tasMs;
    const trimAoa = computeTrimAoaRad(aircraft, nominalMassKg, qDynInit, flapsActual, 0);
    pitch = trimAoa - gsAngleRad;

    throttle = 0.54;
    eng1N1 = 60;
    eng2N1 = 60;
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

    const { rho } = computeAirDensity(y);
    const iasMs = 265 * KTS_TO_MS;
    const tasMs = iasMs / Math.sqrt(rho / 1.225);
    vx = Math.sin(heading) * tasMs;
    vz = -Math.cos(heading) * tasMs;

    onGround = false;
    gearDown = false;
    gearPosition = 0;
    flapsDetent = 0;
    flapsActual = 0;

    const qDynInit = 0.5 * rho * tasMs * tasMs;
    pitch = computeTrimAoaRad(aircraft, nominalMassKg, qDynInit, 0, 0);

    throttle = 0.68;
    eng1N1 = 76;
    eng2N1 = 76;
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
  const { rho: initRho, speedOfSound: initSos } = computeAirDensity(y);
  const initTasMs = Math.hypot(vx, vy, vz);
  const initIasMs = initTasMs * Math.sqrt(initRho / 1.225);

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
    spoilersDetent: 0,
    spoilersArmed: false,
    parkingBrake,
    wheelBrake: 0,
    batteryOn,
    avionicsOn,
    eng1Running,
    eng2Running,
    eng1N1,
    eng2N1,
    eng1Egt,
    eng2Egt,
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
    fms: initialFms,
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

  // Smooth gear & flaps actuators
  const gearTarget = state.gearDown ? 1 : 0;
  state.gearPosition += (gearTarget - state.gearPosition) * Math.min(1, dt * 1.4);
  const flapsTarget = state.flapsDetent / 4;
  state.flapsActual += (flapsTarget - state.flapsActual) * Math.min(1, dt * 1.8);

  // Engine N1 & EGT spooling
  const targetN1_1 = state.eng1Running
    ? state.reverseThrust && state.onGround
      ? 68
      : 21 + state.throttle * 79
    : 0;
  const targetN1_2 = state.eng2Running
    ? state.reverseThrust && state.onGround
      ? 68
      : 21 + state.throttle * 79
    : 0;
  state.eng1N1 += (targetN1_1 - state.eng1N1) * Math.min(1, dt * 2.2);
  state.eng2N1 += (targetN1_2 - state.eng2N1) * Math.min(1, dt * 2.2);

  const targetEgt1 = state.eng1Running ? 380 + (state.eng1N1 / 100) * 490 : weather.temperatureC;
  const targetEgt2 = state.eng2Running ? 380 + (state.eng2N1 / 100) * 490 : weather.temperatureC;
  state.eng1Egt += (targetEgt1 - state.eng1Egt) * Math.min(1, dt * 1.5);
  state.eng2Egt += (targetEgt2 - state.eng2Egt) * Math.min(1, dt * 1.5);

  const avgN1 = (state.eng1N1 + state.eng2N1) * 0.5;
  state.fuelFlowKgH =
    state.eng1Running || state.eng2Running ? 450 + Math.pow(avgN1 / 100, 1.8) * 4600 : 0;
  state.fuelKg = Math.max(0, state.fuelKg - (state.fuelFlowKgH / 3600) * dt);
  if (state.fuelKg <= 0) {
    state.eng1Running = false;
    state.eng2Running = false;
  }

  // Atmosphere (ISA with weather temperature offset)
  const { rho, speedOfSound } = computeAirDensity(state.y, weather.temperatureC);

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
  const trimAoaRad = computeTrimAoaRad(aircraft, totalMassKg, qDyn, state.flapsActual, state.roll);
  const trimAoaDeg = trimAoaRad * RAD2DEG;

  // Navigation & ILS calculations (using live FMS arrival airport & route waypoints)
  const effectiveArrAirport = AIRPORT_MAP[state.fms.arrivalIcao] ?? arrAirport;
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

  // ILS Localizer & Glideslope relative to arrival runway
  const arrHdgRad = effectiveArrAirport.runwayHeadingDeg * DEG2RAD;
  const dxArr = state.x - arrOrigin.x;
  const dzArr = state.z - arrOrigin.z;
  const arrFwdX = Math.sin(arrHdgRad);
  const arrFwdZ = -Math.cos(arrHdgRad);
  const arrRightX = Math.cos(arrHdgRad);
  const arrRightZ = Math.sin(arrHdgRad);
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

  // Aerodynamic forces
  const wingArea = aircraft.wingAreaM2;

  const clMax =
    aircraft.clMaxClean + (aircraft.clMaxFlapsFull - aircraft.clMaxClean) * state.flapsActual;
  const critAoaRad = (15.5 + state.flapsActual * 2.5) * DEG2RAD;

  let cl = aircraft.cl0 + aircraft.clAlpha * aoaRad + state.flapsActual * 0.85;
  if (Math.abs(aoaRad) > critAoaRad) {
    const excess = Math.abs(aoaRad) - critAoaRad;
    const stallDrop = Math.min(0.65, excess * 2.4);
    cl = Math.sign(cl) * Math.max(0.25, clMax * (1 - stallDrop));
  } else {
    cl = THREE.MathUtils.clamp(cl, -1.1, clMax);
  }

  // Ground effect
  const groundY = getGroundHeightM(state.x, state.z);
  const aglM = Math.max(0, state.y - groundY);
  const groundEffect = aglM < aircraft.wingspanM ? 1 + 0.16 * (1 - aglM / aircraft.wingspanM) : 1;
  cl *= groundEffect;

  // Spoilers reduce lift & increase drag
  const spoilerEff = state.spoilersDetent * (state.onGround ? 1.0 : 0.75);
  cl *= 1 - spoilerEff * 0.32;

  const cd =
    aircraft.cd0 +
    aircraft.inducedDragFactor * cl * cl +
    state.flapsActual * 0.052 +
    state.gearPosition * 0.024 +
    spoilerEff * 0.095;

  const liftN = qDyn * wingArea * cl;
  const dragN = qDyn * wingArea * cd;

  // Thrust (with FLEX / Boeing Derate support during takeoff roll & initial climb)
  const eng1Factor = state.eng1Running ? Math.pow(state.eng1N1 / 100, 1.35) : 0;
  const eng2Factor = state.eng2Running ? Math.pow(state.eng2N1 / 100, 1.35) : 0;
  const altThrustFactor = Math.pow(rho / 1.225, 0.72);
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
  let thrustN = aircraft.maxThrustN * 0.5 * (eng1Factor + eng2Factor) * altThrustFactor * derateScale;
  if (state.reverseThrust && state.onGround && (state.eng1Running || state.eng2Running)) {
    thrustN = -aircraft.maxThrustN * 0.38;
  }

  state.liftKn = liftN / 1000;
  state.dragKn = dragN / 1000;
  state.thrustKn = thrustN / 1000;

  // Warnings
  state.stallWarning =
    !state.onGround &&
    (Math.abs(aoaRad) > critAoaRad * 0.92 ||
      state.iasKts < aircraft.vStallCleanKts * (1 - 0.18 * state.flapsActual));
  state.overspeedWarning = state.iasKts > aircraft.vMoKts || state.mach > 0.84;

  // Compute force vectors in World Space
  _forceWorld.set(0, -totalMassKg * GRAVITY, 0);
  _forceWorld.addScaledVector(_fwd, thrustN);

  if (tasMs > 0.5) {
    _dragDir.copy(_relAirWorld).normalize().negate();
    _forceWorld.addScaledVector(_dragDir, dragN);

    _liftDir.crossVectors(_right, _relAirWorld).normalize();
    if (_liftDir.lengthSq() < 0.01) _liftDir.copy(_up);
    _forceWorld.addScaledVector(_liftDir, liftN);

    const sideForceN = -qDyn * wingArea * 0.55 * sideslipRad;
    _forceWorld.addScaledVector(_right, sideForceN);
  }

  // Integrate velocity
  const accelX = _forceWorld.x / totalMassKg;
  const accelY = _forceWorld.y / totalMassKg;
  const accelZ = _forceWorld.z / totalMassKg;

  state.vx += accelX * dt;
  state.vy += accelY * dt;
  state.vz += accelZ * dt;

  // G-force load factor along aircraft Up
  const netLiftAcc = _forceWorld.dot(_up) / totalMassKg + GRAVITY * _up.y;
  state.gForce += (netLiftAcc / GRAVITY - state.gForce) * Math.min(1, dt * 8);

  // Integrate position
  state.x += state.vx * dt;
  state.y += state.vy * dt;
  state.z += state.vz * dt;

  // Ground contact & landing gear physics
  const newGroundY = getGroundHeightM(state.x, state.z);
  const gearClearanceM = 0.0;
  const wasOnGround = state.onGround;

  if (state.y <= newGroundY + gearClearanceM) {
    if (!wasOnGround && state.vy < -0.5) {
      state.lastTouchdownFpm = Math.round(state.vy * M_TO_FT * 60);
      if (state.spoilersArmed) {
        state.spoilersDetent = 1;
        state.spoilersArmed = false;
      }
    }
    state.y = newGroundY + gearClearanceM;
    if (state.vy < 0) state.vy = 0;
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

    if (groundSpd > 0.05) {
      const rollingMu = 0.014;
      const brakeMu = state.parkingBrake ? 0.45 : Math.max(state.wheelBrake * 0.38, autobrakeForce);
      const totalMu = rollingMu + brakeMu;
      const normalWeight = Math.max(0, totalMassKg * GRAVITY - liftN);
      const decel = (totalMu * normalWeight) / totalMassKg;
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
    if (state.pitch < 0) state.pitch *= Math.max(0, 1 - dt * 8);

    if (state.iasKts > aircraft.vRotateKts * 0.65) {
      // Allow smooth rotation upward & downward, with mild nose-down settling only at low rotation speed
      const noseHeavy = state.iasKts < aircraft.vRotateKts * 0.85 ? -0.08 * state.pitch : 0;
      state.pitch = THREE.MathUtils.clamp(
        state.pitch + (cmdPitchRate * 0.85 + noseHeavy) * dt,
        -0.04,
        0.28,
      );
    } else {
      state.pitch += (0 - state.pitch) * Math.min(1, dt * 4);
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
  } else {
    state.onGround = false;

    // Airborne rotational kinematics & aerodynamic stability
    // Longitudinal stability seeks 1G trimmed AoA (not AoA=0 dive!), plus Airbus FBW gentle path-hold when stick neutral
    const isManualNeutral =
      !state.apMaster &&
      Math.abs(state.elevatorInput) < 0.04 &&
      aircraft.cockpitType === 'airbus_sidestick';
    const aoaRestoringTarget = isManualNeutral ? aoaRad : trimAoaRad - state.pitchTrim * 0.25;
    const naturalPitchRestoring = state.apMaster
      ? 0
      : (aoaRestoringTarget - aoaRad) * 0.42;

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

  // Refresh live FMS fuel predictions, leg ETAs, and VREF once per second
  if (Math.floor(state.flightTimeSec) !== prevSecBucket) {
    recomputeFmsCalculations(state, aircraft, weather);
  }
}
