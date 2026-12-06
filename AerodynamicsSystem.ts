import { AircraftId, AircraftSpec } from '../types/aviation';

export const GRAVITY_SEA_LEVEL = 9.80665; // m/s^2
export const EARTH_RADIUS_M = 6_371_000; // m
export const SEA_LEVEL_RHO = 1.225; // kg/m^3
export const SEA_LEVEL_PRESSURE_PA = 101_325; // Pa
export const AIR_GAS_CONSTANT = 287.05; // J/(kg*K)
export const GAMMA_AIR = 1.4;
export const TROPOPAUSE_ALT_M = 11_000; // m
export const DEG_TO_RAD = Math.PI / 180;
const M_TO_FT = 3.28084;
const MS_TO_KTS = 1.943844;

export interface AtmosphereSample {
  rho: number; // Air density (kg/m^3)
  pressurePa: number; // Ambient static pressure (Pa)
  temperatureK: number; // Ambient temperature (K)
  speedOfSound: number; // Local speed of sound (m/s)
  gravityMs2: number; // Altitude-adjusted gravitational acceleration (m/s^2)
  densityRatio: number; // sigma = rho / rho_0
}

export interface AircraftBalanceProfile {
  macLengthM: number; // Mean Aerodynamic Chord (m)
  refCgPctMac: number; // Nominal reference CG (% MAC)
  acPctMac: number; // Wing Aerodynamic Center (% MAC)
  neutralPointPctMac: number; // Whole-aircraft Neutral Point (% MAC)
  wingTankCgPctMac: number; // Inner/outer swept wing fuel tank arm (% MAC)
  centerTankCgPctMac: number; // Center belly fuel tank arm (% MAC)
  wheelbaseM: number; // Nose-to-main landing gear longitudinal span (m)
  cgToMainGearFraction: number; // Nominal CG-to-main fraction of wheelbase at refCg
  wingFlexGain: number; // Aeroelastic wing bending stiffness coefficient (rad per 1G lift)
  cm0: number; // Zero-lift pitching moment
  cmAlpha: number; // Longitudinal pitch stiffness derivative (per rad)
  cmDe: number; // Elevator pitching moment effectiveness
  cmTrim: number; // Horizontal stabilizer trim authority
  cmFlaps: number; // Flap pitch-down moment derivative
}

export interface CenterOfGravityState {
  totalMassKg: number;
  cgPctMac: number; // 16..36% MAC
  cgOffsetZM: number; // +aft / -fwd longitudinal offset from reference datum (m)
  staticMarginPct: number; // NP - CG (% MAC, >0 = statically stable)
  cpPctMac: number; // Aerodynamic Center of Pressure (% MAC, shifts aft at high Mach)
  pitchingMomentCm: number; // Dimensionless net pitching moment coefficient Cm
  idealStabTrimDeg: number; // Recommended THS trim setting (deg, + = nose up)
  trimDragCoeff: number; // Induced trim drag from balancing CG offset
  noseGearLoadPct: number; // Static nose gear weight share (%)
}

export interface AerodynamicInput {
  tasMs: number;
  altM: number;
  aglM: number;
  aoaRad: number;
  sideslipRad: number;
  rollRad: number;
  gForce: number;
  totalMassKg: number;
  payloadKg: number;
  fuelKg: number;
  zfwCgPct: number;
  elevatorInput: number; // -1..1
  pitchTrim: number; // deg (-4..13.5) or normalized trim
  flapsActual: number; // 0..1
  gearPosition: number; // 0..1
  spoilersDetent: number; // 0..1
  onGround: boolean;
  eng1Running: boolean;
  eng2Running: boolean;
  eng1N1: number; // 0..100
  eng2N1: number; // 0..100
  reverseThrust: boolean;
  derateScale: number; // 0.8..1.0
  seaLevelTempC: number;
  seaLevelQnhHpa: number;
}

export interface AerodynamicForces {
  qDynPa: number; // Dynamic pressure 0.5 * rho * V^2 (Pa)
  mach: number;
  iasMs: number;
  cl: number; // Lift coefficient
  cd: number; // Drag coefficient
  liftN: number; // Lift force (N)
  dragN: number; // Drag force (N)
  parasiticDragN: number;
  inducedDragN: number;
  waveDragN: number;
  trimDragN: number;
  weightN: number; // Gravity force m * g(h) (N)
  thrustN: number; // Net engine thrust (N)
  maxAvailableThrustN: number; // Max rated thrust at current altitude & Mach (N)
  thrustLapsePct: number; // Available thrust % relative to sea-level static
  sideForceN: number; // Lateral aerodynamic force (N)
  liftToDrag: number; // L/D aerodynamic efficiency
  excessThrustN: number; // T - D (N)
  specificExcessPowerFpm: number; // Ps = (T - D) * V / W converted to ft/min
  maxClimbRateFpm: number; // Theoretical max climb rate at current alt & speed
  vStallCurrentKts: number; // Current weight & G-load stall IAS (kts)
  wingFlexRatio: number; // Normalized aeroelastic bending angle (rad)
  trimAoaRad: number; // 1G equilibrium AoA (rad)
  critAoaRad: number; // Critical stall AoA (rad)
  cg: CenterOfGravityState;
  stallWarning: boolean;
  overspeedWarning: boolean;
}

export type DevicePerformanceTier = 'software_fallback' | 'mobile_balanced' | 'desktop_high';

export interface SimulationPerformanceProfile {
  tier: DevicePerformanceTier;
  isMobileOrCompact: boolean;
  fixedStepSec: number;
  maxSubStepsPerFrame: number;
  maxPixelRatio: number;
  shadowMapSize: number;
  avionicsIntervalSec: number;
  hudSyncIntervalSec: number;
}

const BALANCE_PROFILE_CACHE: Partial<Record<AircraftId, AircraftBalanceProfile>> = {};

/**
 * Derives aerodynamic center, Mean Aerodynamic Chord (MAC), neutral point, fuel arms,
 * and structural wing stiffness for any aircraft in the fleet.
 */
export function getAircraftBalanceProfile(aircraft: AircraftSpec): AircraftBalanceProfile {
  const cached = BALANCE_PROFILE_CACHE[aircraft.id];
  if (cached) return cached;

  const isB787 = aircraft.id === AircraftId.B787;
  const isA321 = aircraft.id === AircraftId.A321;
  const isB737 = aircraft.id === AircraftId.B737;

  const profile: AircraftBalanceProfile = {
    macLengthM: isB787 ? 6.95 : isA321 ? 4.35 : isB737 ? 3.96 : 4.19,
    refCgPctMac: isB787 ? 26.5 : 25.5,
    acPctMac: 25.0,
    neutralPointPctMac: isB787 ? 40.5 : isA321 ? 37.5 : 38.5,
    wingTankCgPctMac: isB787 ? 29.8 : 28.4, // Swept wing tanks sit slightly aft of AC
    centerTankCgPctMac: isB787 ? 23.2 : 24.0,
    wheelbaseM: aircraft.lengthM * (isB787 ? 0.42 : 0.39),
    cgToMainGearFraction: isB787 ? 0.145 : 0.135,
    wingFlexGain: isB787 ? 0.052 : 0.018, // Composite 787 wings flex ~2.8x more than aluminum
    cm0: isB787 ? -0.024 : -0.02,
    cmAlpha: -0.68,
    cmDe: -1.05 * aircraft.pitchAuthority,
    cmTrim: 0.045,
    cmFlaps: -0.14,
  };

  BALANCE_PROFILE_CACHE[aircraft.id] = profile;
  return profile;
}

export function createAtmosphereSample(): AtmosphereSample {
  return {
    rho: SEA_LEVEL_RHO,
    pressurePa: SEA_LEVEL_PRESSURE_PA,
    temperatureK: 288.15,
    speedOfSound: 340.29,
    gravityMs2: GRAVITY_SEA_LEVEL,
    densityRatio: 1,
  };
}

export function createCenterOfGravityState(): CenterOfGravityState {
  return {
    totalMassKg: 65000,
    cgPctMac: 25.5,
    cgOffsetZM: 0,
    staticMarginPct: 13.0,
    cpPctMac: 25.0,
    pitchingMomentCm: 0,
    idealStabTrimDeg: 0,
    trimDragCoeff: 0,
    noseGearLoadPct: 13.5,
  };
}

export function createAerodynamicForces(): AerodynamicForces {
  return {
    qDynPa: 0,
    mach: 0,
    iasMs: 0,
    cl: 0,
    cd: 0,
    liftN: 0,
    dragN: 0,
    parasiticDragN: 0,
    inducedDragN: 0,
    waveDragN: 0,
    trimDragN: 0,
    weightN: 0,
    thrustN: 0,
    maxAvailableThrustN: 0,
    thrustLapsePct: 100,
    sideForceN: 0,
    liftToDrag: 0,
    excessThrustN: 0,
    specificExcessPowerFpm: 0,
    maxClimbRateFpm: 0,
    vStallCurrentKts: 130,
    wingFlexRatio: 0,
    trimAoaRad: 0,
    critAoaRad: 15.5 * DEG_TO_RAD,
    cg: createCenterOfGravityState(),
    stallWarning: false,
    overspeedWarning: false,
  };
}

export function createAerodynamicInput(): AerodynamicInput {
  return {
    tasMs: 0,
    altM: 0,
    aglM: 0,
    aoaRad: 0,
    sideslipRad: 0,
    rollRad: 0,
    gForce: 1,
    totalMassKg: 65000,
    payloadKg: 14000,
    fuelKg: 10000,
    zfwCgPct: 25.5,
    elevatorInput: 0,
    pitchTrim: 0,
    flapsActual: 0,
    gearPosition: 1,
    spoilersDetent: 0,
    onGround: true,
    eng1Running: false,
    eng2Running: false,
    eng1N1: 0,
    eng2N1: 0,
    reverseThrust: false,
    derateScale: 1,
    seaLevelTempC: 15,
    seaLevelQnhHpa: 1013.25,
  };
}

/**
 * International Standard Atmosphere (ISA) model covering Troposphere (<= 11 km)
 * and Lower Stratosphere (> 11 km) with weather temperature & QNH pressure offsets.
 * Writes into a pre-allocated AtmosphereSample for zero GC pressure in 60Hz+ loops.
 */
export function sampleAtmosphereInto(
  altM: number,
  seaLevelTempC: number,
  seaLevelQnhHpa: number,
  out: AtmosphereSample,
): AtmosphereSample {
  const h = altM > 0 ? altM : 0;
  const seaTempK = 273.15 + seaLevelTempC;
  const basePressurePa = (seaLevelQnhHpa > 850 ? seaLevelQnhHpa : 1013.25) * 100;

  let tempK: number;
  let pressurePa: number;

  if (h <= TROPOPAUSE_ALT_M) {
    tempK = seaTempK - 0.0065 * h;
    if (tempK < 216.65) tempK = 216.65;
    const pressureRatio = Math.pow(Math.max(0.05, 1 - 2.25577e-5 * h), 5.25588);
    pressurePa = basePressurePa * pressureRatio;
  } else {
    const tropoTempK = Math.max(216.65, seaTempK - 0.0065 * TROPOPAUSE_ALT_M);
    const tropoPressurePa =
      basePressurePa * Math.pow(Math.max(0.05, 1 - 2.25577e-5 * TROPOPAUSE_ALT_M), 5.25588);
    tempK = tropoTempK;
    const expArg = (-GRAVITY_SEA_LEVEL * (h - TROPOPAUSE_ALT_M)) / (AIR_GAS_CONSTANT * tropoTempK);
    pressurePa = tropoPressurePa * Math.exp(expArg);
  }

  const rho = pressurePa / (AIR_GAS_CONSTANT * tempK);
  const speedOfSound = Math.sqrt(GAMMA_AIR * AIR_GAS_CONSTANT * tempK);
  const rRatio = EARTH_RADIUS_M / (EARTH_RADIUS_M + h);

  out.rho = rho;
  out.pressurePa = pressurePa;
  out.temperatureK = tempK;
  out.speedOfSound = speedOfSound;
  out.gravityMs2 = GRAVITY_SEA_LEVEL * rRatio * rRatio;
  out.densityRatio = rho / SEA_LEVEL_RHO;
  return out;
}

/**
 * Convenience allocation-safe helper for non-hot-loop callers (setup/initialization).
 */
export function computeAtmosphereISA(
  altM: number,
  seaLevelTempC = 15,
  seaLevelQnhHpa = 1013.25,
): AtmosphereSample {
  return sampleAtmosphereInto(altM, seaLevelTempC, seaLevelQnhHpa, createAtmosphereSample());
}

/**
 * Computes live Center of Gravity (% MAC), longitudinal offset (m), static margin,
 * center-of-pressure shift, pitching moment Cm, trim drag, and nosewheel weight share.
 */
export function computeCenterOfGravityInto(
  aircraft: AircraftSpec,
  input: AerodynamicInput,
  cl: number,
  mach: number,
  out: CenterOfGravityState,
): CenterOfGravityState {
  const prof = getAircraftBalanceProfile(aircraft);
  const zfwKg = Math.max(aircraft.emptyMassKg, aircraft.emptyMassKg + Math.max(0, input.payloadKg));
  const fuelKg = Math.max(0, input.fuelKg);
  const totalMassKg = zfwKg + fuelKg;

  // Fuel tank distribution: wing tanks fill up to ~62% of maxFuelKg, overflow into center tank
  const wingFuelCap = aircraft.maxFuelKg * 0.62;
  const wingFuelKg = Math.min(fuelKg, wingFuelCap);
  const centerFuelKg = Math.max(0, fuelKg - wingFuelCap);

  const zfwCg = Math.max(16, Math.min(35, input.zfwCgPct || prof.refCgPctMac));
  const cgPctMac =
    (zfwKg * zfwCg + wingFuelKg * prof.wingTankCgPctMac + centerFuelKg * prof.centerTankCgPctMac) /
    Math.max(1, totalMassKg);

  // Longitudinal CG offset in meters relative to reference datum (+aft, -fwd)
  const cgOffsetZM = ((cgPctMac - prof.refCgPctMac) / 100) * prof.macLengthM;
  const staticMarginPct = prof.neutralPointPctMac - cgPctMac;

  // Center of Pressure moves aft with transonic Mach tuck & slightly forward at higher CL
  const machTuckShift = mach > 0.72 ? (mach - 0.72) * 28 : 0;
  const cpPctMac = prof.acPctMac + machTuckShift - Math.min(3, Math.max(-2, (cl - 0.4) * 1.5));

  // Net pitching moment Cm (positive = nose up)
  const cgMomentArm = (cgPctMac - prof.acPctMac) * 0.01;
  const staticRestoringSlope = prof.cmAlpha * Math.max(0.35, staticMarginPct / 13.0);
  const pitchingMomentCm =
    prof.cm0 +
    staticRestoringSlope * input.aoaRad +
    cl * cgMomentArm -
    machTuckShift * 0.0022 +
    prof.cmFlaps * input.flapsActual +
    prof.cmDe * input.elevatorInput +
    prof.cmTrim * input.pitchTrim;

  // Equilibrium horizontal stabilizer trim setting (+deg = nose-up trim)
  const idealStabTrimDeg = Math.max(
    -3.5,
    Math.min(
      11.5,
      (prof.refCgPctMac - cgPctMac) * 0.48 +
        input.flapsActual * 1.6 +
        (mach > 0.74 ? (mach - 0.74) * 8.5 : 0),
    ),
  );

  // Trim drag penalty proportional to stabilizer balancing load^2
  const trimForceFraction = (cgPctMac - prof.acPctMac) * 0.01 * cl;
  const trimDragCoeff = 0.0008 + trimForceFraction * trimForceFraction * 0.65;

  // Static nose gear load fraction on ground (moves from ~8% aft CG to ~21% fwd CG)
  const noseGearLoadPct = Math.max(
    6.5,
    Math.min(
      24.0,
      prof.cgToMainGearFraction * 100 + (prof.refCgPctMac - cgPctMac) * 0.62,
    ),
  );

  out.totalMassKg = totalMassKg;
  out.cgPctMac = cgPctMac;
  out.cgOffsetZM = cgOffsetZM;
  out.staticMarginPct = staticMarginPct;
  out.cpPctMac = cpPctMac;
  out.pitchingMomentCm = pitchingMomentCm;
  out.idealStabTrimDeg = idealStabTrimDeg;
  out.trimDragCoeff = trimDragCoeff;
  out.noseGearLoadPct = noseGearLoadPct;
  return out;
}

export function computeTrimAoaRad(
  aircraft: AircraftSpec,
  massKg: number,
  qDynPa: number,
  flapsActual: number,
  rollRad = 0,
  gravityMs2 = GRAVITY_SEA_LEVEL,
): number {
  const cosRoll = Math.cos(rollRad);
  const bankLoadFactor = 1 / (cosRoll > 0.5 ? cosRoll : 0.5);
  const requiredLiftN = massKg * gravityMs2 * bankLoadFactor;
  const denom = Math.max(12000, qDynPa * aircraft.wingAreaM2);
  const clReq = requiredLiftN / denom;
  const aoaRad = (clReq - aircraft.cl0 - flapsActual * 0.85) / aircraft.clAlpha;
  return aoaRad < -0.06 ? -0.06 : aoaRad > 0.24 ? 0.24 : aoaRad;
}

/**
 * Core 4-force aerodynamics, Center of Gravity, and altitude/speed performance solver.
 * Computes Lift, Drag (parasitic/induced/wave/trim), Weight, Altitude-lapsed Thrust,
 * CG % MAC, static margin, stall envelope, specific excess power, and aeroelastic wing flex.
 * Zero heap allocations per call.
 */
export function computeAerodynamicForcesInto(
  aircraft: AircraftSpec,
  input: AerodynamicInput,
  atmo: AtmosphereSample,
  out: AerodynamicForces,
): AerodynamicForces {
  const tasMs = input.tasMs > 0 ? input.tasMs : 0;
  const qDynPa = 0.5 * atmo.rho * tasMs * tasMs;
  const mach = tasMs / atmo.speedOfSound;
  const iasMs = tasMs * Math.sqrt(atmo.densityRatio);
  const wingArea = aircraft.wingAreaM2;
  const prof = getAircraftBalanceProfile(aircraft);

  // 1. Gravity / Weight: W = m * g(h)
  const weightN = input.totalMassKg * atmo.gravityMs2;

  // 2. Lift: L = q * S * C_L (including flaps, stall drop-off, ground effect & spoilers)
  const clMax =
    aircraft.clMaxClean + (aircraft.clMaxFlapsFull - aircraft.clMaxClean) * input.flapsActual;
  const critAoaRad = (15.5 + input.flapsActual * 2.5) * DEG_TO_RAD;

  let cl = aircraft.cl0 + aircraft.clAlpha * input.aoaRad + input.flapsActual * 0.85;
  const absAoa = Math.abs(input.aoaRad);
  if (absAoa > critAoaRad) {
    const excess = absAoa - critAoaRad;
    const stallDrop = Math.min(0.65, excess * 2.4);
    const sign = cl >= 0 ? 1 : -1;
    cl = sign * Math.max(0.25, clMax * (1 - stallDrop));
  } else {
    cl = cl < -1.1 ? -1.1 : cl > clMax ? clMax : cl;
  }

  // Wingtip ground effect cushion within 1 wingspan AGL
  const groundEffect =
    input.aglM < aircraft.wingspanM ? 1 + 0.16 * (1 - input.aglM / aircraft.wingspanM) : 1;
  cl *= groundEffect;

  // Spoiler lift dump
  const spoilerEff = input.spoilersDetent * (input.onGround ? 1.0 : 0.75);
  cl *= 1 - spoilerEff * 0.32;

  // 3. Center of Gravity, Stability Moment & Trim Drag
  const cgState = computeCenterOfGravityInto(aircraft, input, cl, mach, out.cg);

  // 4. Drag Breakdown: D = q * S * (C_D0 + C_Di + C_Dconfig + C_Dwave + C_Dtrim)
  const parasiticCd =
    aircraft.cd0 +
    input.flapsActual * 0.052 +
    input.gearPosition * 0.024 +
    spoilerEff * 0.095;
  const inducedCd = aircraft.inducedDragFactor * cl * cl;
  const waveStartMach = Math.max(0.74, aircraft.cruiseMach - 0.03);
  const waveCd = mach > waveStartMach ? 0.22 * Math.pow(mach - waveStartMach, 2) : 0;
  const trimCd = cgState.trimDragCoeff;
  const cd = parasiticCd + inducedCd + waveCd + trimCd;

  const liftN = qDynPa * wingArea * cl;
  const parasiticDragN = qDynPa * wingArea * parasiticCd;
  const inducedDragN = qDynPa * wingArea * inducedCd;
  const waveDragN = qDynPa * wingArea * waveCd;
  const trimDragN = qDynPa * wingArea * trimCd;
  const dragN = parasiticDragN + inducedDragN + waveDragN + trimDragN;
  const sideForceN = -qDynPa * wingArea * 0.55 * input.sideslipRad;

  // 5. Thrust & Altitude/Mach Performance Lapse
  const eng1Factor = input.eng1Running ? Math.pow(input.eng1N1 / 100, 1.35) : 0;
  const eng2Factor = input.eng2Running ? Math.pow(input.eng2N1 / 100, 1.35) : 0;
  const altThrustFactor = Math.pow(atmo.densityRatio, 0.72);
  const seaTempK = 273.15 + input.seaLevelTempC;
  const tempThrustFactor = Math.max(0.85, Math.min(1.05, Math.sqrt(288.15 / Math.max(230, seaTempK))));
  const machClamped = mach < 0.9 ? mach : 0.9;
  const machRamFactor = 1 - 0.12 * machClamped + 0.08 * machClamped * machClamped;

  const maxAvailableThrustN =
    aircraft.maxThrustN * altThrustFactor * tempThrustFactor * machRamFactor * input.derateScale;
  const thrustLapsePct = (maxAvailableThrustN / Math.max(1, aircraft.maxThrustN)) * 100;

  let thrustN = maxAvailableThrustN * 0.5 * (eng1Factor + eng2Factor);
  if (input.reverseThrust && input.onGround && (input.eng1Running || input.eng2Running)) {
    thrustN = -aircraft.maxThrustN * 0.38;
  }

  // 6. Performance Envelope Metrics (Stall IAS for current Weight/G, Ps, Max Climb Rate, Wing Flex)
  const loadFactorAbs = Math.max(0.5, Math.min(2.5, Math.abs(input.gForce || 1)));
  const vStallCurrentMs = Math.sqrt(
    (2 * weightN * loadFactorAbs) / Math.max(0.5, SEA_LEVEL_RHO * wingArea * Math.max(0.8, clMax)),
  );
  const vStallCurrentKts = vStallCurrentMs * MS_TO_KTS;

  const excessThrustN = thrustN - dragN;
  const specificExcessPowerMs = weightN > 100 ? (excessThrustN * tasMs) / weightN : 0;
  const specificExcessPowerFpm = specificExcessPowerMs * M_TO_FT * 60;
  const maxClimbRateMs =
    weightN > 100 ? ((maxAvailableThrustN - dragN) * Math.max(tasMs, 65)) / weightN : 0;
  const maxClimbRateFpm = Math.max(-6000, Math.min(6500, maxClimbRateMs * M_TO_FT * 60));

  // Aeroelastic wing bending proportional to aerodynamic Lift relative to nominal MTOW/Nominal Mass
  const refWeightN = Math.max(1, aircraft.emptyMassKg * 1.38 * GRAVITY_SEA_LEVEL);
  const liftRatio = Math.max(-0.35, Math.min(2.4, liftN / refWeightN));
  const wingFlexRatio = input.onGround
    ? Math.max(-0.004, (liftRatio - 0.15) * prof.wingFlexGain * 0.35)
    : liftRatio * prof.wingFlexGain;

  const trimAoaRad = computeTrimAoaRad(
    aircraft,
    input.totalMassKg,
    qDynPa,
    input.flapsActual,
    input.rollRad,
    atmo.gravityMs2,
  );

  const iasKts = iasMs * MS_TO_KTS;
  const stallWarning = !input.onGround && (absAoa > critAoaRad * 0.92 || iasKts < vStallCurrentKts * 1.03);
  const overspeedWarning = iasKts > aircraft.vMoKts || mach > aircraft.cruiseMach + 0.06;

  out.qDynPa = qDynPa;
  out.mach = mach;
  out.iasMs = iasMs;
  out.cl = cl;
  out.cd = cd;
  out.liftN = liftN;
  out.dragN = dragN;
  out.parasiticDragN = parasiticDragN;
  out.inducedDragN = inducedDragN;
  out.waveDragN = waveDragN;
  out.trimDragN = trimDragN;
  out.weightN = weightN;
  out.thrustN = thrustN;
  out.maxAvailableThrustN = maxAvailableThrustN;
  out.thrustLapsePct = thrustLapsePct;
  out.sideForceN = sideForceN;
  out.liftToDrag = dragN > 100 ? liftN / dragN : 0;
  out.excessThrustN = excessThrustN;
  out.specificExcessPowerFpm = specificExcessPowerFpm;
  out.maxClimbRateFpm = maxClimbRateFpm;
  out.vStallCurrentKts = vStallCurrentKts;
  out.wingFlexRatio = wingFlexRatio;
  out.trimAoaRad = trimAoaRad;
  out.critAoaRad = critAoaRad;
  out.stallWarning = stallWarning;
  out.overspeedWarning = overspeedWarning;
  return out;
}

/**
 * Selects optimal fixed-step cadence, pixel ratio, and avionics refresh budget
 * for mobile devices vs desktop GPUs.
 */
export function detectSimulationPerformanceProfile(
  isSoftwareGl: boolean,
  graphicsQuality: 'high' | 'medium',
): SimulationPerformanceProfile {
  if (isSoftwareGl) {
    return {
      tier: 'software_fallback',
      isMobileOrCompact: true,
      fixedStepSec: 1 / 45,
      maxSubStepsPerFrame: 2,
      maxPixelRatio: 1,
      shadowMapSize: 512,
      avionicsIntervalSec: 0.08,
      hudSyncIntervalSec: 0.1,
    };
  }

  const hasTouch =
    typeof window !== 'undefined' &&
    ('ontouchstart' in window || navigator.maxTouchPoints > 0);
  const narrowViewport =
    typeof window !== 'undefined' && Math.min(window.innerWidth, window.innerHeight) < 820;
  const lowCores =
    typeof navigator !== 'undefined' &&
    typeof navigator.hardwareConcurrency === 'number' &&
    navigator.hardwareConcurrency <= 4;

  const useMobileProfile = graphicsQuality === 'medium' || hasTouch || narrowViewport || lowCores;

  if (useMobileProfile) {
    return {
      tier: 'mobile_balanced',
      isMobileOrCompact: true,
      fixedStepSec: 1 / 60,
      maxSubStepsPerFrame: 3,
      maxPixelRatio: 1.35,
      shadowMapSize: 1024,
      avionicsIntervalSec: 0.065,
      hudSyncIntervalSec: 0.09,
    };
  }

  return {
    tier: 'desktop_high',
    isMobileOrCompact: false,
    fixedStepSec: 1 / 60,
    maxSubStepsPerFrame: 4,
    maxPixelRatio: 1.5,
    shadowMapSize: 2048,
    avionicsIntervalSec: 0.04,
    hudSyncIntervalSec: 0.08,
  };
}

/**
 * Deterministic fixed-timestep accumulator ensuring identical lift/drag/gravity/thrust
 * numerical stability across 24fps mobile devices and 120Hz+ desktop monitors.
 */
export interface FixedPhysicsAccumulator {
  step: (frameDtRaw: number, onSubStep: (fixedDt: number) => void) => number;
  reset: () => void;
}

export function createFixedPhysicsAccumulator(
  fixedStepSec = 1 / 60,
  maxSubSteps = 4,
): FixedPhysicsAccumulator {
  let accumulator = 0;

  return {
    step(frameDtRaw: number, onSubStep: (fixedDt: number) => void): number {
      const clampedDt = frameDtRaw > 0.08 ? 0.08 : frameDtRaw < 0.0005 ? 0.0005 : frameDtRaw;
      accumulator += clampedDt;

      let steps = 0;
      while (accumulator >= fixedStepSec && steps < maxSubSteps) {
        onSubStep(fixedStepSec);
        accumulator -= fixedStepSec;
        steps++;
      }

      if (steps >= maxSubSteps && accumulator > fixedStepSec) {
        accumulator = fixedStepSec * 0.5;
      }

      if (steps === 0 && accumulator >= fixedStepSec * 0.45) {
        onSubStep(accumulator);
        accumulator = 0;
        steps = 1;
      }

      return steps;
    },
    reset() {
      accumulator = 0;
    },
  };
}
