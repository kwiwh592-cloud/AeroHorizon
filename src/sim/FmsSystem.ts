import {
  AIRPORT_MAP,
  AIRPORTS,
  buildCustomRouteWaypoints,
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
  FmsState,
  FmsWaypoint,
  WeatherData,
} from '../types/aviation';

export function pickAlternateAirport(depIcao: string, arrIcao: string): string {
  const arr = AIRPORT_MAP[arrIcao] ?? AIRPORTS[0];
  let best = AIRPORTS.find((a) => a.icao !== arr.icao && a.icao !== depIcao) ?? AIRPORTS[0];
  let bestDist = Infinity;
  for (const ap of AIRPORTS) {
    if (ap.icao === arr.icao) continue;
    const d = haversineDistanceNm(arr.lat, arr.lon, ap.lat, ap.lon);
    if (d < bestDist) {
      bestDist = d;
      best = ap;
    }
  }
  return best.icao;
}

export function computeEconSpeedTargets(
  aircraft: AircraftSpec,
  costIndex: number,
  cruiseAltFt: number,
): { climbIasKts: number; cruiseMach: number; cruiseTasKts: number } {
  const ciFactor = Math.max(0, Math.min(99, costIndex)) / 99;
  const climbBase = aircraft.id === 'B787' ? 285 : 272;
  const climbIasKts = Math.round(climbBase + ciFactor * 38); // ~272 to 323 kt
  const cruiseMach = Number(
    Math.min(0.86, Math.max(0.74, aircraft.cruiseMach - 0.02 + ciFactor * 0.04)).toFixed(2),
  );
  // Rough speed-of-sound drop with altitude (kt)
  const sosKts = Math.max(573, 661 - (cruiseAltFt / 36000) * 88);
  const cruiseTasKts = Math.round(cruiseMach * sosKts);
  return { climbIasKts, cruiseMach, cruiseTasKts };
}

export function computeTakeoffPerformance(
  fms: FmsState,
  aircraft: AircraftSpec,
  depAirport: Airport,
  weather: WeatherData,
): {
  v1Kts: number;
  vrKts: number;
  v2Kts: number;
  takeoffTrimDeg: number;
  takeoffDistM: number;
} {
  const towKg = Math.min(
    aircraft.maxTakeoffMassKg,
    aircraft.emptyMassKg + fms.payloadKg + fms.blockFuelKg,
  );
  const weightRatio = Math.max(0.58, Math.min(1.06, towKg / aircraft.maxTakeoffMassKg));
  const flapOffset = fms.takeoffFlapsDetent >= 3 ? -7 : fms.takeoffFlapsDetent === 2 ? -4 : 0;
  const vrKts = Math.round(aircraft.vRotateKts * Math.sqrt(weightRatio) + flapOffset);
  const wetPenalty = fms.runwayCondition === 'WET' ? 5 : 1;
  const v1Kts = Math.max(108, vrKts - (3 + wetPenalty));
  const v2Kts = vrKts + 9;

  // Pitch trim in normalized engine units (-0.25..+0.25) derived from ZFWCG % MAC
  // Standard neutral CG ~26%; forward CG (<26) needs more nose-up trim
  const takeoffTrimDeg = Number(((26.5 - fms.zfwCgPct) * 0.012 + 0.04).toFixed(3));

  // Estimate takeoff run distance (meters)
  const derateFactor =
    aircraft.manufacturer === 'Airbus'
      ? fms.flexTempC
        ? Math.max(0.84, 1 - Math.max(0, fms.flexTempC - weather.temperatureC) * 0.004)
        : 1.0
      : fms.boeingDerate === 'TO-2'
        ? 0.85
        : fms.boeingDerate === 'TO-1'
          ? 0.92
          : 1.0;
  const baseRunM =
    aircraft.id === 'B787'
      ? 2350
      : aircraft.id === 'A321'
        ? 1980
        : aircraft.id === 'B737'
          ? 1740
          : 1680;
  const altFactor = 1 + (depAirport.elevationFt / 1000) * 0.06;
  const flapGain = fms.takeoffFlapsDetent === 2 ? 0.94 : fms.takeoffFlapsDetent >= 3 ? 0.89 : 1.0;
  const wetDistFactor = fms.runwayCondition === 'WET' ? 1.14 : 1.0;
  const takeoffDistM = Math.round(
    (baseRunM * Math.pow(weightRatio, 1.35) * altFactor * flapGain * wetDistFactor) / derateFactor,
  );

  return { v1Kts, vrKts, v2Kts, takeoffTrimDeg, takeoffDistM };
}

export function computeApproachPerformance(
  fms: FmsState,
  aircraft: AircraftSpec,
  arrAirport: Airport,
  currentFuelKg: number,
  onGround: boolean,
): {
  vRefKts: number;
  vAppKts: number;
  landingDistM: number;
} {
  const estLandingFuel = onGround
    ? Math.max(1200, fms.blockFuelKg - fms.tripFuelKg)
    : currentFuelKg;
  const ldgMassKg = aircraft.emptyMassKg + fms.payloadKg + estLandingFuel;
  const refNominalMass = aircraft.maxTakeoffMassKg * 0.82;
  const massFactor = Math.sqrt(Math.max(0.55, ldgMassKg / refNominalMass));
  const flapPenalty = fms.landingFlapsDetent <= 3 ? 6 : 0;
  const vRefKts = Math.round(aircraft.vRefKts * massFactor + flapPenalty);

  const headwindKts =
    fms.landingWindKts *
    Math.cos(((fms.landingWindDirDeg - arrAirport.runwayHeadingDeg) * Math.PI) / 180);
  const windAdditive = Math.max(5, Math.min(15, Math.round(Math.max(0, headwindKts) / 3)));
  const vAppKts = vRefKts + windAdditive;

  const baseLdgM =
    aircraft.id === 'B787'
      ? 1620
      : aircraft.id === 'A321'
        ? 1520
        : aircraft.id === 'B737'
          ? 1420
          : 1360;
  const wetFactor = fms.runwayCondition === 'WET' ? 1.24 : 1.0;
  const flapDistFactor = fms.landingFlapsDetent <= 3 ? 1.1 : 1.0;
  const landingDistM = Math.round(baseLdgM * massFactor * wetFactor * flapDistFactor);

  return { vRefKts, vAppKts, landingDistM };
}

export function createInitialFmsState(
  aircraft: AircraftSpec,
  depAirport: Airport,
  arrAirport: Airport,
  schedule: FlightSchedule,
  phase: FlightPhaseStart,
  weather?: WeatherData,
): FmsState {
  const payloadKg = aircraft.id === 'B787' ? 32000 : aircraft.id === 'A321' ? 14800 : 11400;
  const alternateIcao = pickAlternateAirport(depAirport.icao, arrAirport.icao);
  const { climbIasKts } = computeEconSpeedTargets(aircraft, 35, schedule.cruiseAltFt);

  const waypoints: FmsWaypoint[] = schedule.waypoints.map((wp, idx) => ({
    ...wp,
    speedKts:
      idx === 0 || idx === schedule.waypoints.length - 1
        ? undefined
        : wp.altFt < 10000
          ? 240
          : climbIasKts,
  }));

  // Estimate reasonable initial block fuel for route + reserve + extra
  let routeNm = 0;
  for (let i = 1; i < waypoints.length; i++) {
    routeNm += haversineDistanceNm(
      waypoints[i - 1].lat,
      waypoints[i - 1].lon,
      waypoints[i].lat,
      waypoints[i].lon,
    );
  }
  const cruiseBurnKgH =
    aircraft.id === 'B787'
      ? 5400
      : aircraft.id === 'A321'
        ? 2850
        : aircraft.id === 'B737'
          ? 2450
          : 2350;
  const estTripKg = Math.round((Math.max(30, routeNm) / 455) * cruiseBurnKgH + (aircraft.id === 'B787' ? 750 : 350));
  const altnAp = AIRPORT_MAP[alternateIcao] ?? arrAirport;
  const altnDistNm = haversineDistanceNm(arrAirport.lat, arrAirport.lon, altnAp.lat, altnAp.lon);
  const altnFuelKg = Math.max(
    aircraft.id === 'B787' ? 2200 : 950,
    Math.round((altnDistNm / 380) * cruiseBurnKgH + 450),
  );
  const finalReserveKg = aircraft.id === 'B787' ? 2800 : aircraft.id === 'A321' ? 1450 : 1150;
  const taxiFuelKg = aircraft.id === 'B787' ? 420 : 220;
  const minRequired = estTripKg + Math.round(estTripKg * 0.05) + altnFuelKg + finalReserveKg + taxiFuelKg;
  const initialFuelKg = Math.min(
    aircraft.maxFuelKg,
    Math.max(
      phase === FlightPhaseStart.APPROACH ? (aircraft.id === 'B787' ? 11000 : 4200) : minRequired + (aircraft.id === 'B787' ? 2500 : 900),
      Math.round(aircraft.maxFuelKg * (aircraft.id === 'B787' ? 0.34 : 0.45)),
    ),
  );

  const fms: FmsState = {
    flightNumber: schedule.callsign,
    costIndex: 35,
    cruiseAltFt: schedule.cruiseAltFt,
    transitionAltFt: depAirport.country === 'Hoa Kỳ' ? 18000 : 10000,
    alternateIcao,
    payloadKg,
    zfwCgPct: 26.2,
    blockFuelKg: initialFuelKg,
    taxiFuelKg,
    reservePct: 5,
    finalReserveKg,
    altnFuelKg,
    tripFuelKg: estTripKg,
    estimatedLandingFuelKg: Math.max(0, initialFuelKg - estTripKg),
    extraFuelKg: 0,
    enduranceMin: 0,
    takeoffFlapsDetent: 1,
    flexTempC: aircraft.manufacturer === 'Airbus' ? 48 : null,
    boeingDerate: 'TO',
    v1Kts: aircraft.vRotateKts - 5,
    vrKts: aircraft.vRotateKts,
    v2Kts: aircraft.vRotateKts + 9,
    takeoffTrimDeg: 0.04,
    thrRedAltFt: 1500,
    accelAltFt: 3000,
    runwayCondition: weather && weather.precipitationMm > 0.3 ? 'WET' : 'DRY',
    vSpeedsConfirmed: phase !== FlightPhaseStart.COLD_DARK,
    takeoffDistM: 1850,
    landingFlapsDetent: 4,
    vRefKts: aircraft.vRefKts,
    vAppKts: aircraft.vRefKts + 5,
    minimumsFt: 200,
    minimumsType: 'RADIO',
    approachPhaseActive: phase === FlightPhaseStart.APPROACH,
    landingQnhHpa: weather?.pressureHpa ?? 1013,
    landingTempC: weather?.temperatureC ?? 25,
    landingWindDirDeg: weather?.windDirectionDeg ?? arrAirport.runwayHeadingDeg,
    landingWindKts: weather?.windSpeedKts ?? 8,
    landingDistM: 1420,
    departureIcao: depAirport.icao,
    arrivalIcao: arrAirport.icao,
    departureRunway: depAirport.runwayName,
    arrivalRunway: arrAirport.runwayName,
    waypoints,
    pendingWaypoints: null,
    pendingDepartureIcao: null,
    pendingArrivalIcao: null,
    pendingCruiseAltFt: null,
    execPending: false,
    ilsFreq: arrAirport.ilsFreq,
    ilsCourseDeg: arrAirport.runwayHeadingDeg,
    revision: 1,
  };

  const toPerf = computeTakeoffPerformance(
    fms,
    aircraft,
    depAirport,
    weather ?? {
      preset: 'CLEAR' as WeatherData['preset'],
      source: 'preset',
      stationLabel: depAirport.icao,
      temperatureC: 25,
      windSpeedKts: 8,
      windDirectionDeg: depAirport.runwayHeadingDeg,
      pressureHpa: 1013,
      cloudCoverPct: 20,
      precipitationMm: 0,
      visibilityKm: 10,
      turbulenceLevel: 0.1,
      timeOfDayHours: 12,
      weatherCode: 0,
      conditionText: 'Clear',
      metarRaw: '',
    },
  );
  fms.v1Kts = toPerf.v1Kts;
  fms.vrKts = toPerf.vrKts;
  fms.v2Kts = toPerf.v2Kts;
  fms.takeoffTrimDeg = toPerf.takeoffTrimDeg;
  fms.takeoffDistM = toPerf.takeoffDistM;

  const appPerf = computeApproachPerformance(
    fms,
    aircraft,
    arrAirport,
    initialFuelKg,
    phase === FlightPhaseStart.RUNWAY || phase === FlightPhaseStart.COLD_DARK,
  );
  fms.vRefKts = appPerf.vRefKts;
  fms.vAppKts = appPerf.vAppKts;
  fms.landingDistM = appPerf.landingDistM;

  return fms;
}

export function recomputeFmsCalculations(
  state: FlightState,
  aircraft: AircraftSpec,
  weather: WeatherData,
): void {
  const fms = state.fms;
  const dep = resolveAirportWithRunway(AIRPORT_MAP[fms.departureIcao] ?? AIRPORTS[0], fms.departureRunway);
  const arr = resolveAirportWithRunway(AIRPORT_MAP[fms.arrivalIcao] ?? AIRPORTS[1], fms.arrivalRunway);
  const altn = AIRPORT_MAP[fms.alternateIcao] ?? arr;

  const { cruiseTasKts } = computeEconSpeedTargets(aircraft, fms.costIndex, fms.cruiseAltFt);
  const expectedGsKts = Math.max(220, state.groundSpeedKts > 150 ? state.groundSpeedKts : cruiseTasKts);
  const baseCruiseBurnKgH =
    (aircraft.id === 'B787'
      ? 5400
      : aircraft.id === 'A321'
        ? 2850
        : aircraft.id === 'B737'
          ? 2450
          : 2350) *
    (0.92 + (fms.costIndex / 99) * 0.16);
  const effectiveBurnKgH =
    !state.onGround && state.fuelFlowKgH > 600
      ? state.fuelFlowKgH * 0.45 + baseCruiseBurnKgH * 0.55
      : baseCruiseBurnKgH;

  let totalRemNm = 0;
  let cumEtaMin = 0;
  const list = fms.waypoints;
  for (let i = 0; i < list.length; i++) {
    const wp = list[i];
    if (i === 0) {
      wp.distanceFromPrevNm = 0;
      wp.bearingDeg = dep.runwayHeadingDeg;
    } else {
      const prev = list[i - 1];
      wp.distanceFromPrevNm = haversineDistanceNm(prev.lat, prev.lon, wp.lat, wp.lon);
      wp.bearingDeg = initialBearingDeg(prev.lat, prev.lon, wp.lat, wp.lon);
    }

    if (i >= state.activeWaypointIndex) {
      const segNm =
        i === state.activeWaypointIndex
          ? haversineDistanceNm(state.lat, state.lon, wp.lat, wp.lon)
          : (wp.distanceFromPrevNm ?? 0);
      totalRemNm += segNm;
      cumEtaMin += (segNm / expectedGsKts) * 60;
      wp.etaMin = Math.round(cumEtaMin);
      const burnToHere = (cumEtaMin / 60) * effectiveBurnKgH;
      wp.efobKg = Math.max(0, Math.round(state.fuelKg - burnToHere));
    } else {
      wp.etaMin = 0;
      wp.efobKg = Math.round(state.fuelKg);
    }
  }

  const tripRemFuelKg = Math.round((totalRemNm / expectedGsKts) * effectiveBurnKgH + (state.onGround ? (aircraft.id === 'B787' ? 680 : 320) : 0));
  const altnDistNm = haversineDistanceNm(arr.lat, arr.lon, altn.lat, altn.lon);
  fms.altnFuelKg = Math.max(aircraft.id === 'B787' ? 2100 : 850, Math.round((altnDistNm / 380) * baseCruiseBurnKgH + 420));
  fms.tripFuelKg = tripRemFuelKg;
  const reserveContingencyKg = Math.round((tripRemFuelKg * fms.reservePct) / 100);
  fms.estimatedLandingFuelKg = Math.round(state.fuelKg - tripRemFuelKg - (state.onGround ? fms.taxiFuelKg : 0));
  fms.extraFuelKg = Math.round(
    fms.estimatedLandingFuelKg - reserveContingencyKg - fms.altnFuelKg - fms.finalReserveKg,
  );
  fms.enduranceMin =
    effectiveBurnKgH > 100 ? Math.round((state.fuelKg / effectiveBurnKgH) * 60) : 0;

  if (state.onGround) {
    fms.blockFuelKg = Math.round(state.fuelKg);
    const toPerf = computeTakeoffPerformance(fms, aircraft, dep, weather);
    fms.takeoffDistM = toPerf.takeoffDistM;
    if (!fms.vSpeedsConfirmed) {
      fms.v1Kts = toPerf.v1Kts;
      fms.vrKts = toPerf.vrKts;
      fms.v2Kts = toPerf.v2Kts;
      fms.takeoffTrimDeg = toPerf.takeoffTrimDeg;
    }
  }

  const appPerf = computeApproachPerformance(fms, aircraft, arr, state.fuelKg, state.onGround);
  fms.vRefKts = appPerf.vRefKts;
  fms.vAppKts = appPerf.vAppKts;
  fms.landingDistM = appPerf.landingDistM;
}

export function stagePendingRoute(
  state: FlightState,
  nextDepIcao: string,
  nextArrIcao: string,
  nextCruiseAltFt: number,
  waypointsOverride?: FmsWaypoint[],
): void {
  const fms = state.fms;
  const dep = AIRPORT_MAP[nextDepIcao] ?? AIRPORTS[0];
  const arr = AIRPORT_MAP[nextArrIcao] ?? AIRPORTS[1];
  const baseWpts: FmsWaypoint[] =
    waypointsOverride ??
    buildCustomRouteWaypoints(dep, arr, nextCruiseAltFt).map((w) => ({ ...w }));

  fms.pendingDepartureIcao = dep.icao;
  fms.pendingArrivalIcao = arr.icao;
  fms.pendingCruiseAltFt = nextCruiseAltFt;
  fms.pendingWaypoints = baseWpts;
  fms.execPending = true;
  fms.revision += 1;
}

export function commitPendingFmsEdits(
  state: FlightState,
  aircraft: AircraftSpec,
  weather: WeatherData,
): void {
  const fms = state.fms;
  if (fms.pendingDepartureIcao) {
    fms.departureIcao = fms.pendingDepartureIcao;
    const dep = AIRPORT_MAP[fms.departureIcao];
    if (dep && !dep.runways.some((r) => r.id === fms.departureRunway)) {
      fms.departureRunway = dep.runwayName;
    }
  }
  if (fms.pendingArrivalIcao) {
    fms.arrivalIcao = fms.pendingArrivalIcao;
    const arrBase = AIRPORT_MAP[fms.arrivalIcao];
    if (arrBase) {
      const arr = resolveAirportWithRunway(
        arrBase,
        arrBase.runways.some((r) => r.id === fms.arrivalRunway) ? fms.arrivalRunway : arrBase.runwayName,
      );
      fms.arrivalRunway = arr.runwayName;
      fms.ilsFreq = arr.ilsFreq;
      fms.ilsCourseDeg = arr.runwayHeadingDeg;
      fms.alternateIcao = pickAlternateAirport(fms.departureIcao, fms.arrivalIcao);
    }
  }
  if (fms.pendingCruiseAltFt !== null) {
    fms.cruiseAltFt = fms.pendingCruiseAltFt;
  }
  if (fms.pendingWaypoints) {
    fms.waypoints = fms.pendingWaypoints.map((w) => ({ ...w }));
    state.activeWaypointIndex = Math.min(
      Math.max(1, state.activeWaypointIndex),
      Math.max(0, fms.waypoints.length - 1),
    );
  }
  fms.pendingDepartureIcao = null;
  fms.pendingArrivalIcao = null;
  fms.pendingCruiseAltFt = null;
  fms.pendingWaypoints = null;
  fms.execPending = false;
  fms.revision += 1;
  recomputeFmsCalculations(state, aircraft, weather);
}

export function erasePendingFmsEdits(state: FlightState): void {
  const fms = state.fms;
  fms.pendingDepartureIcao = null;
  fms.pendingArrivalIcao = null;
  fms.pendingCruiseAltFt = null;
  fms.pendingWaypoints = null;
  fms.execPending = false;
  fms.revision += 1;
}

export function executeDirectToWaypoint(state: FlightState, waypointIdx: number): void {
  const wpts = state.fms.waypoints;
  if (waypointIdx < 0 || waypointIdx >= wpts.length) return;
  state.activeWaypointIndex = waypointIdx;
  state.apLnav = true;
  state.apHeadingHold = false;
  state.apApproach = false;
  state.fms.revision += 1;
}
