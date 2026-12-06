import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Compass,
  Fuel,
  Gauge,
  PlaneLanding,
  PlaneTakeoff,
  Plus,
  RefreshCw,
  Trash2,
  X,
} from 'lucide-react';
import {
  AIRPORT_MAP,
  AIRPORTS,
  ALL_KNOWN_WAYPOINTS,
  haversineDistanceNm,
  resolveAirportWithRunway,
  resolveNavWaypoint,
} from '../data/aviationData';
import { getTranslations } from '../i18n/translations';
import {
  commitPendingFmsEdits,
  computeApproachPerformance,
  computeEconSpeedTargets,
  computeTakeoffPerformance,
  erasePendingFmsEdits,
  executeDirectToWaypoint,
  recomputeFmsCalculations,
  stagePendingRoute,
} from '../sim/FmsSystem';
import {
  AircraftSpec,
  AppLanguage,
  FlightState,
  FmsPageId,
  FmsWaypoint,
  WeatherData,
} from '../types/aviation';

interface FmsMcduModalProps {
  stateRef: React.MutableRefObject<FlightState>;
  aircraft: AircraftSpec;
  weather: WeatherData;
  language?: AppLanguage;
  onUpdateState: (mutator: (s: FlightState) => void) => void;
  onClose: () => void;
}

type CrtColor = 'white' | 'green' | 'cyan' | 'amber' | 'magenta' | 'dim';

interface CrtToken {
  text: string;
  color: CrtColor;
  small?: boolean;
}

interface CrtRow {
  leftLabel?: CrtToken;
  rightLabel?: CrtToken;
  centerLabel?: CrtToken;
  leftMain?: CrtToken;
  rightMain?: CrtToken;
  centerMain?: CrtToken;
  onLeft?: () => void;
  onRight?: () => void;
}

type AssistantTab = 'route' | 'fuel' | 'perf';

const COLOR_CLASS: Record<CrtColor, string> = {
  white: 'text-slate-100',
  green: 'text-emerald-400',
  cyan: 'text-cyan-300',
  amber: 'text-amber-400',
  magenta: 'text-fuchsia-400',
  dim: 'text-slate-400',
};

function fmtFlOrAlt(altFt: number): string {
  if (altFt >= 10000) return `FL${String(Math.round(altFt / 100)).padStart(3, '0')}`;
  return String(Math.round(altFt));
}

function fmtTons(kg: number): string {
  return (kg / 1000).toFixed(1);
}

function fmtDuration(min: number): string {
  const m = Math.max(0, Math.round(min));
  const hh = String(Math.floor(m / 60)).padStart(2, '0');
  const mm = String(m % 60).padStart(2, '0');
  return `${hh}${mm}`;
}

export function FmsMcduModal({
  stateRef,
  aircraft,
  weather,
  language = 'vi',
  onUpdateState,
  onClose,
}: FmsMcduModalProps) {
  const t = getTranslations(language).fms;
  const isBoeing = aircraft.manufacturer === 'Boeing';

  const [activePage, setActivePage] = useState<FmsPageId>('F_PLN');
  const [assistantTab, setAssistantTab] = useState<AssistantTab>('route');
  const [scratchpad, setScratchpad] = useState<string>('');
  const [scratchpadMsg, setScratchpadMsg] = useState<string | null>(null);
  const [scrollOffset, setScrollOffset] = useState(0);
  const [perfSubPage, setPerfSubPage] = useState<'TO' | 'CLB' | 'CRZ' | 'APPR'>('TO');
  const [, setTick] = useState(0);

  // Synced Visual Form Drafts
  const initFms = stateRef.current.fms;
  const [draftDep, setDraftDep] = useState(initFms.pendingDepartureIcao ?? initFms.departureIcao);
  const [draftArr, setDraftArr] = useState(initFms.pendingArrivalIcao ?? initFms.arrivalIcao);
  const [draftFl, setDraftFl] = useState(
    Math.round((initFms.pendingCruiseAltFt ?? initFms.cruiseAltFt) / 100),
  );
  const [newFixInput, setNewFixInput] = useState('');
  const [insertMode, setInsertMode] = useState<'end' | 'afterActive'>('end');
  const [editingCstrIdx, setEditingCstrIdx] = useState<number | null>(null);
  const [cstrInput, setCstrInput] = useState('');

  // Refresh live telemetry & calculations at ~6Hz
  useEffect(() => {
    const id = window.setInterval(() => {
      setTick((v) => (v + 1) % 100000);
    }, 160);
    return () => window.clearInterval(id);
  }, []);

  const s = stateRef.current;
  const fms = s.fms;
  const displayWaypoints = fms.pendingWaypoints ?? fms.waypoints;
  const displayDepIcao = fms.pendingDepartureIcao ?? fms.departureIcao;
  const displayArrIcao = fms.pendingArrivalIcao ?? fms.arrivalIcao;
  const displayCruiseFt = fms.pendingCruiseAltFt ?? fms.cruiseAltFt;
  const depAp = resolveAirportWithRunway(
    AIRPORT_MAP[displayDepIcao] ?? AIRPORTS[0],
    fms.departureRunway,
  );
  const arrAp = resolveAirportWithRunway(
    AIRPORT_MAP[displayArrIcao] ?? AIRPORTS[1],
    fms.arrivalRunway,
  );
  const altnAp = AIRPORT_MAP[fms.alternateIcao] ?? arrAp;

  const updateAndRecompute = useCallback(
    (mutator: (st: FlightState) => void) => {
      onUpdateState((st) => {
        mutator(st);
        recomputeFmsCalculations(st, aircraft, weather);
      });
      setTick((v) => (v + 1) % 100000);
    },
    [aircraft, weather, onUpdateState],
  );

  const showCduMessage = useCallback((msg: string) => {
    setScratchpadMsg(msg);
  }, []);

  const switchPage = useCallback(
    (page: FmsPageId) => {
      setActivePage(page);
      setScrollOffset(0);
      setScratchpadMsg(null);
      if (page === 'INIT_A' || page === 'F_PLN' || page === 'DIR_TO' || page === 'RAD_NAV') {
        setAssistantTab('route');
      } else if (page === 'INIT_B' || page === 'FUEL_PRED' || page === 'PROG') {
        setAssistantTab('fuel');
      } else if (page === 'PERF_TO' || page === 'PERF_CLB' || page === 'PERF_CRZ' || page === 'PERF_APPR') {
        setAssistantTab('perf');
        if (page === 'PERF_TO') setPerfSubPage('TO');
        if (page === 'PERF_CLB') setPerfSubPage('CLB');
        if (page === 'PERF_CRZ') setPerfSubPage('CRZ');
        if (page === 'PERF_APPR') setPerfSubPage('APPR');
      }
    },
    [],
  );

  const consumeScratchpad = useCallback((): string => {
    const val = scratchpad.trim().toUpperCase();
    setScratchpad('');
    setScratchpadMsg(null);
    return val;
  }, [scratchpad]);

  const handleExecCommit = useCallback(() => {
    if (!fms.execPending) return;
    updateAndRecompute((st) => {
      commitPendingFmsEdits(st, aircraft, weather);
    });
    setDraftDep(stateRef.current.fms.departureIcao);
    setDraftArr(stateRef.current.fms.arrivalIcao);
    setDraftFl(Math.round(stateRef.current.fms.cruiseAltFt / 100));
    showCduMessage(isBoeing ? 'ROUTE EXECUTED' : 'F-PLN INSERTED');
  }, [fms.execPending, updateAndRecompute, aircraft, weather, stateRef, showCduMessage, isBoeing]);

  const handleErasePending = useCallback(() => {
    if (!fms.execPending) return;
    updateAndRecompute((st) => {
      erasePendingFmsEdits(st);
    });
    setDraftDep(stateRef.current.fms.departureIcao);
    setDraftArr(stateRef.current.fms.arrivalIcao);
    setDraftFl(Math.round(stateRef.current.fms.cruiseAltFt / 100));
    showCduMessage('TMPY ERASED');
  }, [fms.execPending, updateAndRecompute, stateRef, showCduMessage]);

  const handleClearKey = useCallback(() => {
    if (scratchpadMsg) {
      setScratchpadMsg(null);
      return;
    }
    if (scratchpad.length > 0) {
      setScratchpad((prev) => prev.slice(0, -1));
    } else {
      setScratchpad('CLR');
    }
  }, [scratchpad, scratchpadMsg]);

  // Physical keyboard support for MCDU scratchpad
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'SELECT' || target.tagName === 'TEXTAREA')) {
        return;
      }
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
        return;
      }
      if (e.key === 'Backspace') {
        e.preventDefault();
        handleClearKey();
        return;
      }
      if (e.key === 'Enter' && fms.execPending) {
        e.preventDefault();
        handleExecCommit();
        return;
      }
      if (/^[a-zA-Z0-9./-]$/.test(e.key)) {
        e.preventDefault();
        setScratchpadMsg(null);
        setScratchpad((prev) => (prev === 'CLR' ? e.key.toUpperCase() : (prev + e.key.toUpperCase()).slice(0, 20)));
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [fms.execPending, handleClearKey, handleExecCommit, onClose]);

  const pressChar = (ch: string) => {
    setScratchpadMsg(null);
    setScratchpad((prev) => {
      if (prev === 'CLR') return ch;
      if (prev.length >= 20) return prev;
      return prev + ch;
    });
  };

  // Parse SPD/ALT constraint string like "250/10000", "280/FL240", "/8000", "250/"
  const applyConstraintString = (wp: FmsWaypoint, raw: string): boolean => {
    const clean = raw.trim().toUpperCase();
    if (!clean) return false;
    const parts = clean.split('/');
    if (parts.length === 1) {
      const val = Number(clean.replace('FL', ''));
      if (Number.isNaN(val)) return false;
      if (clean.startsWith('FL')) wp.altFt = Math.max(500, Math.min(41000, Math.round(val * 100)));
      else if (val <= 360 && val >= 130) wp.speedKts = Math.round(val);
      else wp.altFt = Math.max(0, Math.min(41000, Math.round(val)));
      return true;
    }
    const [spdStr, altStr] = parts;
    if (spdStr) {
      const spd = Number(spdStr);
      if (Number.isNaN(spd) || spd < 120 || spd > 360) return false;
      wp.speedKts = Math.round(spd);
    }
    if (altStr) {
      const isFl = altStr.startsWith('FL');
      const altNum = Number(altStr.replace('FL', ''));
      if (Number.isNaN(altNum)) return false;
      wp.altFt = Math.max(0, Math.min(41000, Math.round(isFl || altNum <= 450 ? altNum * 100 : altNum)));
    }
    return true;
  };

  // Insert waypoint into pending or active route
  const insertWaypointAt = (rawIdent: string, insertIndex: number) => {
    const list = (fms.pendingWaypoints ?? fms.waypoints).map((w) => ({ ...w }));
    const refWp = list[Math.max(0, Math.min(list.length - 1, insertIndex - 1))] ?? depAp;
    const resolved = resolveNavWaypoint(
      rawIdent,
      refWp.lat,
      refWp.lon,
      Math.min(displayCruiseFt, Math.max(4000, refWp.altFt)),
    );
    if (!resolved) {
      showCduMessage('NOT IN DATA BASE');
      return;
    }
    const clampedIdx = Math.max(1, Math.min(list.length - 1, insertIndex));
    list.splice(clampedIdx, 0, {
      ...resolved,
      speedKts: resolved.altFt < 10000 ? 240 : 280,
    });
    updateAndRecompute((st) => {
      stagePendingRoute(st, displayDepIcao, displayArrIcao, displayCruiseFt, list);
    });
  };

  const deleteWaypointAt = (idx: number) => {
    const list = (fms.pendingWaypoints ?? fms.waypoints).map((w) => ({ ...w }));
    if (idx <= 0 || idx >= list.length - 1) {
      showCduMessage('NOT ALLOWED');
      return;
    }
    list.splice(idx, 1);
    updateAndRecompute((st) => {
      stagePendingRoute(st, displayDepIcao, displayArrIcao, displayCruiseFt, list);
    });
  };

  // Helper values for CRT rendering
  const zfwKg = aircraft.emptyMassKg + fms.payloadKg;
  const gwKg = zfwKg + s.fuelKg;
  const { climbIasKts, cruiseMach } = computeEconSpeedTargets(aircraft, fms.costIndex, displayCruiseFt);
  const reserveContingencyKg = Math.round((fms.tripFuelKg * fms.reservePct) / 100);
  const totalRemNm = useMemo(() => {
    let sum = 0;
    for (let i = Math.max(0, s.activeWaypointIndex); i < displayWaypoints.length; i++) {
      if (i === s.activeWaypointIndex) {
        sum += haversineDistanceNm(s.lat, s.lon, displayWaypoints[i].lat, displayWaypoints[i].lon);
      } else {
        sum += displayWaypoints[i].distanceFromPrevNm ?? 0;
      }
    }
    return sum;
  }, [displayWaypoints, s.activeWaypointIndex, s.lat, s.lon]);

  // Build 6 CRT rows (1L–6L / 1R–6R) + title for the active MCDU/CDU page
  const { pageTitle, pageNumText, crtRows } = useMemo((): {
    pageTitle: string;
    pageNumText: string;
    crtRows: CrtRow[];
  } => {
    const pendingTag = fms.execPending ? (isBoeing ? 'MOD ' : 'TMPY ') : '';

    if (activePage === 'MENU') {
      return {
        pageTitle: isBoeing ? 'FMC MENU' : 'MCDU MENU',
        pageNumText: '1/1',
        crtRows: [
          {
            leftMain: { text: '<FMGC (ACTIVE)', color: 'green' },
            rightMain: { text: 'INIT A>', color: 'cyan' },
            onLeft: () => switchPage('F_PLN'),
            onRight: () => switchPage('INIT_A'),
          },
          {
            leftMain: { text: '<FUEL PRED', color: 'cyan' },
            rightMain: { text: 'PERF TO>', color: 'cyan' },
            onLeft: () => switchPage('FUEL_PRED'),
            onRight: () => switchPage('PERF_TO'),
          },
          {
            leftMain: { text: '<PERF APPR', color: 'cyan' },
            rightMain: { text: 'RAD NAV>', color: 'cyan' },
            onLeft: () => switchPage('PERF_APPR'),
            onRight: () => switchPage('RAD_NAV'),
          },
          {
            leftMain: { text: '<DIR TO', color: 'cyan' },
            rightMain: { text: 'PROG>', color: 'cyan' },
            onLeft: () => switchPage('DIR_TO'),
            onRight: () => switchPage('PROG'),
          },
          {
            leftLabel: { text: 'AIRCRAFT', color: 'dim', small: true },
            leftMain: { text: `${aircraft.id} ${aircraft.enginesLabel.slice(0, 12)}`, color: 'white' },
          },
          {
            leftLabel: { text: 'NAV DATA', color: 'dim', small: true },
            leftMain: { text: 'AIRAC 2612 ACTIVE', color: 'green' },
          },
        ],
      };
    }

    if (activePage === 'INIT_A') {
      return {
        pageTitle: `${pendingTag}${isBoeing ? 'RTE / INIT REF' : 'INIT A'}`,
        pageNumText: '1/2',
        crtRows: [
          {
            leftLabel: { text: 'CO RTE', color: 'dim', small: true },
            rightLabel: { text: 'FROM/TO', color: 'dim', small: true },
            leftMain: { text: `${displayDepIcao}${displayArrIcao}01`, color: 'cyan' },
            rightMain: {
              text: `${displayDepIcao}/${displayArrIcao}`,
              color: fms.execPending ? 'amber' : 'cyan',
            },
            onRight: () => {
              const raw = consumeScratchpad();
              const m = /^([A-Z]{4})\/([A-Z]{4})$/.exec(raw);
              if (!m) {
                showCduMessage('FORMAT: ICAO/ICAO');
                return;
              }
              if (!AIRPORT_MAP[m[1]] || !AIRPORT_MAP[m[2]]) {
                showCduMessage('AIRPORT NOT FOUND');
                return;
              }
              setDraftDep(m[1]);
              setDraftArr(m[2]);
              updateAndRecompute((st) => {
                stagePendingRoute(st, m[1], m[2], displayCruiseFt);
              });
            },
          },
          {
            leftLabel: { text: 'ALTN', color: 'dim', small: true },
            rightLabel: { text: 'FLT NBR', color: 'dim', small: true },
            leftMain: { text: fms.alternateIcao, color: 'cyan' },
            rightMain: { text: fms.flightNumber, color: 'cyan' },
            onLeft: () => {
              const raw = consumeScratchpad();
              if (!AIRPORT_MAP[raw]) {
                showCduMessage('ENTER 4-LTR ICAO');
                return;
              }
              updateAndRecompute((st) => {
                st.fms.alternateIcao = raw;
              });
            },
            onRight: () => {
              const raw = consumeScratchpad();
              if (!raw) return;
              updateAndRecompute((st) => {
                st.fms.flightNumber = raw.slice(0, 8);
              });
            },
          },
          {
            leftLabel: { text: 'COST INDEX', color: 'dim', small: true },
            rightLabel: { text: 'TROPO', color: 'dim', small: true },
            leftMain: { text: String(fms.costIndex), color: 'cyan' },
            rightMain: { text: '36090', color: 'cyan' },
            onLeft: () => {
              const raw = consumeScratchpad();
              const ci = Number(raw);
              if (Number.isNaN(ci) || ci < 0 || ci > 99) {
                showCduMessage('RANGE 0..99');
                return;
              }
              updateAndRecompute((st) => {
                st.fms.costIndex = Math.round(ci);
              });
            },
          },
          {
            leftLabel: { text: 'CRZ FL/TEMP', color: 'dim', small: true },
            rightLabel: { text: 'TRANS ALT', color: 'dim', small: true },
            leftMain: {
              text: `${fmtFlOrAlt(displayCruiseFt)} / ${Math.round(weather.temperatureC - (displayCruiseFt / 1000) * 1.98)}°`,
              color: fms.execPending ? 'amber' : 'cyan',
            },
            rightMain: { text: String(fms.transitionAltFt), color: 'cyan' },
            onLeft: () => {
              const raw = consumeScratchpad().replace('FL', '');
              const val = Number(raw);
              if (Number.isNaN(val) || val < 10 || val > 410) {
                showCduMessage('ENTER FL 010..410');
                return;
              }
              const altFt = Math.round(val * 100);
              setDraftFl(Math.round(val));
              updateAndRecompute((st) => {
                stagePendingRoute(st, displayDepIcao, displayArrIcao, altFt);
              });
            },
          },
          {
            leftMain: { text: '<F-PLN LEGS', color: 'white' },
            rightMain: { text: 'FUEL / WT >', color: 'white' },
            onLeft: () => switchPage('F_PLN'),
            onRight: () => switchPage('INIT_B'),
          },
          {
            leftMain: fms.execPending ? { text: '*ERASE', color: 'amber' } : { text: '<PERF TO', color: 'cyan' },
            rightMain: fms.execPending
              ? { text: isBoeing ? 'EXEC>' : 'INSERT*>', color: 'amber' }
              : { text: 'WIND>', color: 'cyan' },
            onLeft: () => (fms.execPending ? handleErasePending() : switchPage('PERF_TO')),
            onRight: () => (fms.execPending ? handleExecCommit() : switchPage('PERF_APPR')),
          },
        ],
      };
    }

    if (activePage === 'INIT_B') {
      return {
        pageTitle: isBoeing ? 'PERF INIT' : 'INIT B (FUEL PRED)',
        pageNumText: '2/2',
        crtRows: [
          {
            leftLabel: { text: 'TAXI FUEL', color: 'dim', small: true },
            rightLabel: { text: 'ZFW / ZFWCG', color: 'dim', small: true },
            leftMain: { text: fmtTons(fms.taxiFuelKg), color: 'cyan' },
            rightMain: { text: `${fmtTons(zfwKg)} / ${fms.zfwCgPct.toFixed(1)}`, color: 'cyan' },
            onLeft: () => {
              const raw = consumeScratchpad();
              const tVal = Number(raw);
              if (Number.isNaN(tVal) || tVal < 0 || tVal > 2) {
                showCduMessage('TONS 0.0..2.0');
                return;
              }
              updateAndRecompute((st) => {
                st.fms.taxiFuelKg = Math.round(tVal * 1000);
              });
            },
            onRight: () => {
              const raw = consumeScratchpad();
              const parts = raw.split('/');
              const nextZfwT = parts[0] ? Number(parts[0]) : Number(fmtTons(zfwKg));
              const nextCg = parts[1] ? Number(parts[1]) : fms.zfwCgPct;
              if (Number.isNaN(nextZfwT) || Number.isNaN(nextCg) || nextCg < 16 || nextCg > 36) {
                showCduMessage('FMT: 54.0/26.2');
                return;
              }
              const payload = Math.max(
                0,
                Math.min(
                  aircraft.maxTakeoffMassKg - aircraft.emptyMassKg - 2000,
                  Math.round(nextZfwT * 1000 - aircraft.emptyMassKg),
                ),
              );
              updateAndRecompute((st) => {
                st.fms.payloadKg = payload;
                st.fms.zfwCgPct = Number(nextCg.toFixed(1));
              });
            },
          },
          {
            leftLabel: { text: 'TRIP / TIME', color: 'dim', small: true },
            rightLabel: { text: 'BLOCK FUEL', color: 'dim', small: true },
            leftMain: {
              text: `${fmtTons(fms.tripFuelKg)} / ${fmtDuration((totalRemNm / 435) * 60)}`,
              color: 'green',
            },
            rightMain: { text: `${fmtTons(s.fuelKg)} T`, color: s.onGround ? 'cyan' : 'green' },
            onRight: () => {
              if (!s.onGround) {
                showCduMessage('REFUEL ON GND ONLY');
                return;
              }
              const raw = consumeScratchpad();
              const tVal = Number(raw);
              if (Number.isNaN(tVal) || tVal < 1.2 || tVal * 1000 > aircraft.maxFuelKg) {
                showCduMessage(`MAX ${(aircraft.maxFuelKg / 1000).toFixed(1)} T`);
                return;
              }
              updateAndRecompute((st) => {
                st.fuelKg = Math.round(tVal * 1000);
                st.fms.blockFuelKg = st.fuelKg;
              });
            },
          },
          {
            leftLabel: { text: 'RTE RSV / %', color: 'dim', small: true },
            rightLabel: { text: 'TOW / LW', color: 'dim', small: true },
            leftMain: { text: `${fmtTons(reserveContingencyKg)} / ${fms.reservePct.toFixed(1)}%`, color: 'cyan' },
            rightMain: {
              text: `${fmtTons(gwKg)} / ${fmtTons(Math.max(zfwKg, gwKg - fms.tripFuelKg))}`,
              color: gwKg > aircraft.maxTakeoffMassKg ? 'amber' : 'green',
            },
            onLeft: () => {
              const raw = consumeScratchpad();
              const pct = Number(raw);
              if (Number.isNaN(pct) || pct < 0 || pct > 20) {
                showCduMessage('RSV % 0..20');
                return;
              }
              updateAndRecompute((st) => {
                st.fms.reservePct = Number(pct.toFixed(1));
              });
            },
          },
          {
            leftLabel: { text: 'ALTN / TIME', color: 'dim', small: true },
            rightLabel: { text: 'EXTRA / TIME', color: 'dim', small: true },
            leftMain: { text: `${fmtTons(fms.altnFuelKg)} / 0028`, color: 'green' },
            rightMain: {
              text: `${fmtTons(fms.extraFuelKg)} / ${fmtDuration(fms.enduranceMin)}`,
              color: fms.extraFuelKg < 0 ? 'amber' : 'green',
            },
          },
          {
            leftLabel: { text: 'FINAL / TIME', color: 'dim', small: true },
            rightLabel: { text: 'MIN DEST FOB', color: 'dim', small: true },
            leftMain: { text: `${fmtTons(fms.finalReserveKg)} / 0030`, color: 'cyan' },
            rightMain: { text: fmtTons(fms.altnFuelKg + fms.finalReserveKg), color: 'green' },
          },
          {
            leftMain: { text: '<INIT A', color: 'white' },
            rightMain: { text: 'TAKEOFF PERF>', color: 'cyan' },
            onLeft: () => switchPage('INIT_A'),
            onRight: () => switchPage('PERF_TO'),
          },
        ],
      };
    }

    if (activePage === 'FUEL_PRED' || activePage === 'PROG') {
      const crzDistNm = Math.round(totalRemNm);
      return {
        pageTitle: activePage === 'PROG' ? 'PROGRESS' : 'FUEL PREDICTION',
        pageNumText: '1/1',
        crtRows: [
          {
            leftLabel: { text: 'AT', color: 'dim', small: true },
            rightLabel: { text: 'EFOB / UTC', color: 'dim', small: true },
            leftMain: { text: displayArrIcao, color: 'white' },
            rightMain: {
              text: `${fmtTons(fms.estimatedLandingFuelKg)} / +${fmtDuration((crzDistNm / 430) * 60)}`,
              color: fms.extraFuelKg < 0 ? 'amber' : 'green',
            },
          },
          {
            leftLabel: { text: 'ALTN', color: 'dim', small: true },
            rightLabel: { text: 'DIST TO DEST', color: 'dim', small: true },
            leftMain: { text: `${fms.alternateIcao} (${fmtTons(fms.altnFuelKg)})`, color: 'cyan' },
            rightMain: { text: `${crzDistNm} NM`, color: 'green' },
          },
          {
            leftLabel: { text: 'GW / ZFW', color: 'dim', small: true },
            rightLabel: { text: 'CRZ / OPT FL', color: 'dim', small: true },
            leftMain: { text: `${fmtTons(gwKg)} / ${fmtTons(zfwKg)}`, color: 'green' },
            rightMain: { text: `${fmtFlOrAlt(displayCruiseFt)} / FL360`, color: 'cyan' },
          },
          {
            leftLabel: { text: 'RTE RSV/%', color: 'dim', small: true },
            rightLabel: { text: 'FOB', color: 'dim', small: true },
            leftMain: { text: `${fmtTons(reserveContingencyKg)} / ${fms.reservePct}%`, color: 'cyan' },
            rightMain: { text: `${fmtTons(s.fuelKg)} T`, color: 'green' },
          },
          {
            leftLabel: { text: 'FINAL / TIME', color: 'dim', small: true },
            rightLabel: { text: 'EXTRA / ENDUR', color: 'dim', small: true },
            leftMain: { text: `${fmtTons(fms.finalReserveKg)} / 0030`, color: 'cyan' },
            rightMain: {
              text: `${fmtTons(fms.extraFuelKg)} / ${fmtDuration(fms.enduranceMin)}`,
              color: fms.extraFuelKg < 0 ? 'amber' : 'green',
            },
          },
          {
            leftMain: { text: '<F-PLN', color: 'white' },
            rightMain: { text: 'PERF APPR>', color: 'cyan' },
            onLeft: () => switchPage('F_PLN'),
            onRight: () => switchPage('PERF_APPR'),
          },
        ],
      };
    }

    if (activePage === 'PERF_TO' || activePage === 'PERF_CLB' || activePage === 'PERF_CRZ') {
      const flapOptions = isBoeing ? ['1', '5', '15'] : ['1', '2', '3'];
      const flapDisp = isBoeing
        ? ({ 1: '1', 2: '5', 3: '15' }[fms.takeoffFlapsDetent] ?? '1')
        : String(fms.takeoffFlapsDetent);
      const trimDisplay =
        fms.takeoffTrimDeg >= 0
          ? `UP${(fms.takeoffTrimDeg * 20).toFixed(1)}`
          : `DN${Math.abs(fms.takeoffTrimDeg * 20).toFixed(1)}`;
      return {
        pageTitle: isBoeing ? 'TAKEOFF REF / N1' : 'PERF TAKE OFF',
        pageNumText: '1/2',
        crtRows: [
          {
            leftLabel: { text: 'V1', color: 'dim', small: true },
            rightLabel: { text: 'RWY / COND', color: 'dim', small: true },
            leftMain: {
              text: `${fms.v1Kts}${fms.vSpeedsConfirmed ? '' : '*'}`,
              color: fms.vSpeedsConfirmed ? 'green' : 'amber',
            },
            rightMain: { text: `${depAp.runwayName} ${fms.runwayCondition}`, color: 'cyan' },
            onLeft: () => {
              const raw = consumeScratchpad();
              if (!raw) {
                const perf = computeTakeoffPerformance(fms, aircraft, depAp, weather);
                updateAndRecompute((st) => {
                  st.fms.v1Kts = perf.v1Kts;
                  st.fms.vSpeedsConfirmed = true;
                });
                return;
              }
              const v = Number(raw);
              if (Number.isNaN(v) || v < 95 || v > 190) {
                showCduMessage('INVALID V1');
                return;
              }
              updateAndRecompute((st) => {
                st.fms.v1Kts = Math.round(v);
                st.fms.vSpeedsConfirmed = true;
              });
            },
            onRight: () => {
              const raw = consumeScratchpad();
              if (raw) {
                const matchRwy = depAp.runways.find((r) => r.id === raw);
                if (matchRwy) {
                  updateAndRecompute((st) => {
                    st.fms.departureRunway = matchRwy.id;
                    st.fms.vSpeedsConfirmed = false;
                  });
                  return;
                }
              }
              updateAndRecompute((st) => {
                st.fms.runwayCondition = st.fms.runwayCondition === 'DRY' ? 'WET' : 'DRY';
              });
            },
          },
          {
            leftLabel: { text: 'VR', color: 'dim', small: true },
            rightLabel: { text: 'TOGW / RWY LEN', color: 'dim', small: true },
            leftMain: {
              text: `${fms.vrKts}${fms.vSpeedsConfirmed ? '' : '*'}`,
              color: fms.vSpeedsConfirmed ? 'green' : 'amber',
            },
            rightMain: { text: `${fmtTons(gwKg)}T / ${fms.takeoffDistM}M`, color: 'green' },
            onLeft: () => {
              const raw = consumeScratchpad();
              if (!raw) {
                const perf = computeTakeoffPerformance(fms, aircraft, depAp, weather);
                updateAndRecompute((st) => {
                  st.fms.vrKts = perf.vrKts;
                  st.fms.vSpeedsConfirmed = true;
                });
                return;
              }
              const v = Number(raw);
              if (Number.isNaN(v) || v < 100 || v > 195) {
                showCduMessage('INVALID VR');
                return;
              }
              updateAndRecompute((st) => {
                st.fms.vrKts = Math.round(v);
                st.fms.vSpeedsConfirmed = true;
              });
            },
          },
          {
            leftLabel: { text: 'V2', color: 'dim', small: true },
            rightLabel: { text: 'FLAPS / THS', color: 'dim', small: true },
            leftMain: {
              text: `${fms.v2Kts}${fms.vSpeedsConfirmed ? '' : '*'}`,
              color: fms.vSpeedsConfirmed ? 'green' : 'amber',
            },
            rightMain: { text: `${flapDisp}/${trimDisplay}`, color: 'cyan' },
            onLeft: () => {
              const raw = consumeScratchpad();
              if (!raw) {
                const perf = computeTakeoffPerformance(fms, aircraft, depAp, weather);
                updateAndRecompute((st) => {
                  st.fms.v2Kts = perf.v2Kts;
                  st.fms.vSpeedsConfirmed = true;
                });
                return;
              }
              const v = Number(raw);
              if (Number.isNaN(v) || v < 110 || v > 205) {
                showCduMessage('INVALID V2');
                return;
              }
              updateAndRecompute((st) => {
                st.fms.v2Kts = Math.round(v);
                st.fms.vSpeedsConfirmed = true;
              });
            },
            onRight: () => {
              const raw = consumeScratchpad();
              if (!raw) {
                const next = (fms.takeoffFlapsDetent % 3) + 1;
                updateAndRecompute((st) => {
                  st.fms.takeoffFlapsDetent = next;
                  if (st.onGround) st.flapsDetent = next;
                });
                return;
              }
              const parts = raw.split('/');
              const flpIdx = flapOptions.indexOf(parts[0]);
              const nextDetent = flpIdx >= 0 ? flpIdx + 1 : Number(parts[0]);
              if (Number.isNaN(nextDetent) || nextDetent < 1 || nextDetent > 3) {
                showCduMessage('FLAPS 1/2/3');
                return;
              }
              updateAndRecompute((st) => {
                st.fms.takeoffFlapsDetent = nextDetent;
                if (st.onGround) st.flapsDetent = nextDetent;
              });
            },
          },
          {
            leftLabel: { text: 'TRANS ALT', color: 'dim', small: true },
            rightLabel: { text: isBoeing ? 'N1 DERATE' : 'FLEX TO TEMP', color: 'dim', small: true },
            leftMain: { text: String(fms.transitionAltFt), color: 'cyan' },
            rightMain: {
              text: isBoeing
                ? fms.boeingDerate
                : fms.flexTempC !== null
                  ? `${fms.flexTempC}°C`
                  : 'TOGA',
              color: 'cyan',
            },
            onRight: () => {
              const raw = consumeScratchpad();
              if (isBoeing) {
                const order: Array<'TO' | 'TO-1' | 'TO-2'> = ['TO', 'TO-1', 'TO-2'];
                const next = order[(order.indexOf(fms.boeingDerate) + 1) % order.length];
                updateAndRecompute((st) => {
                  st.fms.boeingDerate = next;
                });
                return;
              }
              if (!raw) {
                updateAndRecompute((st) => {
                  st.fms.flexTempC = st.fms.flexTempC === null ? 48 : null;
                });
                return;
              }
              const temp = Number(raw);
              if (Number.isNaN(temp) || temp < 15 || temp > 70) {
                showCduMessage('FLEX 15..70C');
                return;
              }
              updateAndRecompute((st) => {
                st.fms.flexTempC = Math.round(temp);
              });
            },
          },
          {
            leftLabel: { text: 'THR RED/ACC', color: 'dim', small: true },
            rightLabel: { text: 'ECON CLB/CRZ', color: 'dim', small: true },
            leftMain: { text: `${fms.thrRedAltFt}/${fms.accelAltFt}`, color: 'cyan' },
            rightMain: { text: `${climbIasKts}KT/M${cruiseMach.toFixed(2)}`, color: 'green' },
          },
          {
            leftMain: { text: '<CONFIRM V-SPD', color: fms.vSpeedsConfirmed ? 'green' : 'amber' },
            rightMain: { text: 'PERF APPR>', color: 'cyan' },
            onLeft: () => {
              const perf = computeTakeoffPerformance(fms, aircraft, depAp, weather);
              updateAndRecompute((st) => {
                st.fms.v1Kts = perf.v1Kts;
                st.fms.vrKts = perf.vrKts;
                st.fms.v2Kts = perf.v2Kts;
                st.fms.takeoffTrimDeg = perf.takeoffTrimDeg;
                st.fms.takeoffDistM = perf.takeoffDistM;
                st.fms.vSpeedsConfirmed = true;
                if (st.onGround) {
                  st.pitchTrim = perf.takeoffTrimDeg;
                  st.flapsDetent = st.fms.takeoffFlapsDetent;
                }
              });
              showCduMessage('V-SPEEDS SYNCED');
            },
            onRight: () => switchPage('PERF_APPR'),
          },
        ],
      };
    }

    if (activePage === 'PERF_APPR') {
      const appFlapLabel = isBoeing
        ? fms.landingFlapsDetent >= 4
          ? 'FLAPS 40'
          : 'FLAPS 30'
        : fms.landingFlapsDetent >= 4
          ? 'CONF FULL'
          : 'CONF 3';
      return {
        pageTitle: isBoeing ? 'APPROACH REF' : 'PERF APPR',
        pageNumText: '2/2',
        crtRows: [
          {
            leftLabel: { text: 'QNH', color: 'dim', small: true },
            rightLabel: { text: 'VAPP / VREF', color: 'dim', small: true },
            leftMain: { text: String(Math.round(fms.landingQnhHpa)), color: 'cyan' },
            rightMain: { text: `${fms.vAppKts} / ${fms.vRefKts}`, color: 'green' },
            onLeft: () => {
              const raw = consumeScratchpad();
              const q = raw ? Number(raw) : Math.round(weather.pressureHpa);
              if (Number.isNaN(q) || q < 940 || q > 1060) {
                showCduMessage('QNH 940..1060');
                return;
              }
              updateAndRecompute((st) => {
                st.fms.landingQnhHpa = Math.round(q);
              });
            },
          },
          {
            leftLabel: { text: 'TEMP', color: 'dim', small: true },
            rightLabel: { text: 'LDG DIST REQ', color: 'dim', small: true },
            leftMain: { text: `${Math.round(fms.landingTempC)}°C`, color: 'cyan' },
            rightMain: { text: `${fms.landingDistM} M`, color: 'green' },
          },
          {
            leftLabel: { text: 'MAG WIND', color: 'dim', small: true },
            rightLabel: { text: 'LDG CONF', color: 'dim', small: true },
            leftMain: {
              text: `${String(Math.round(fms.landingWindDirDeg) % 360).padStart(3, '0')}°/${Math.round(fms.landingWindKts)}KT`,
              color: 'cyan',
            },
            rightMain: { text: appFlapLabel, color: 'cyan' },
            onRight: () =>
              updateAndRecompute((st) => {
                st.fms.landingFlapsDetent = st.fms.landingFlapsDetent >= 4 ? 3 : 4;
              }),
          },
          {
            leftLabel: { text: 'ILS RWY', color: 'dim', small: true },
            rightLabel: { text: fms.minimumsType, color: 'dim', small: true },
            leftMain: { text: `${arrAp.runwayName} (${fms.ilsFreq})`, color: 'green' },
            rightMain: { text: `${fms.minimumsFt} FT`, color: 'cyan' },
            onLeft: () => {
              const raw = consumeScratchpad();
              const rwys = arrAp.runways;
              if (rwys.length === 0) return;
              const match = raw ? rwys.find((r) => r.id === raw) : undefined;
              const curIdx = rwys.findIndex((r) => r.id === arrAp.runwayName);
              const nextRwy = match ?? rwys[(curIdx + 1) % rwys.length];
              updateAndRecompute((st) => {
                st.fms.arrivalRunway = nextRwy.id;
                st.fms.ilsFreq = nextRwy.ilsFreq;
                st.fms.ilsCourseDeg = nextRwy.headingDeg;
              });
            },
            onRight: () => {
              const raw = consumeScratchpad();
              if (!raw) {
                updateAndRecompute((st) => {
                  st.fms.minimumsType = st.fms.minimumsType === 'RADIO' ? 'BARO' : 'RADIO';
                });
                return;
              }
              const m = Number(raw);
              if (Number.isNaN(m) || m < 50 || m > 5000) {
                showCduMessage('MINS 50..5000');
                return;
              }
              updateAndRecompute((st) => {
                st.fms.minimumsFt = Math.round(m);
              });
            },
          },
          {
            leftLabel: { text: 'AUTOBRAKE', color: 'dim', small: true },
            rightLabel: { text: 'RWY LENGTH', color: 'dim', small: true },
            leftMain: { text: s.autobrakeMode, color: 'cyan' },
            rightMain: { text: `${arrAp.runwayLengthM} M`, color: 'white' },
            onLeft: () => {
              const order: Array<FlightState['autobrakeMode']> = ['OFF', 'LOW', 'MED', 'MAX'];
              const next = order[(order.indexOf(s.autobrakeMode) + 1) % order.length];
              updateAndRecompute((st) => {
                st.autobrakeMode = next;
              });
            },
          },
          {
            leftMain: { text: '<PERF TO', color: 'white' },
            rightMain: {
              text: fms.approachPhaseActive ? 'APPR ACTIVE*' : 'ACTIVATE APPR*',
              color: fms.approachPhaseActive ? 'green' : 'amber',
            },
            onLeft: () => switchPage('PERF_TO'),
            onRight: () => {
              updateAndRecompute((st) => {
                st.fms.approachPhaseActive = true;
                st.targetSpeedKts = st.fms.vAppKts;
              });
              showCduMessage('APPR PHASE ACTIVE');
            },
          },
        ],
      };
    }

    if (activePage === 'RAD_NAV') {
      return {
        pageTitle: isBoeing ? 'NAV RADIO' : 'RAD NAV',
        pageNumText: '1/1',
        crtRows: [
          {
            leftLabel: { text: 'VOR1 / FREQ', color: 'dim', small: true },
            rightLabel: { text: 'CRS', color: 'dim', small: true },
            leftMain: { text: `${depAp.icao} / 116.70`, color: 'cyan' },
            rightMain: { text: String(Math.round(depAp.runwayHeadingDeg)).padStart(3, '0'), color: 'cyan' },
          },
          {
            leftLabel: { text: 'ILS / FREQ', color: 'dim', small: true },
            rightLabel: { text: 'ILS CRS', color: 'dim', small: true },
            leftMain: { text: `${arrAp.runwayName} / ${fms.ilsFreq}`, color: 'magenta' },
            rightMain: { text: String(Math.round(fms.ilsCourseDeg)).padStart(3, '0'), color: 'cyan' },
            onLeft: () => {
              const raw = consumeScratchpad();
              if (!/^\d{3}\.\d{1,2}$/.test(raw)) {
                showCduMessage('FMT: 110.30');
                return;
              }
              updateAndRecompute((st) => {
                st.fms.ilsFreq = raw;
              });
            },
          },
          {
            leftLabel: { text: 'DEST ELEV', color: 'dim', small: true },
            rightLabel: { text: 'QNH', color: 'dim', small: true },
            leftMain: { text: `${arrAp.elevationFt} FT`, color: 'green' },
            rightMain: { text: `${Math.round(fms.landingQnhHpa)} HPA`, color: 'cyan' },
          },
          {},
          {},
          {
            leftMain: { text: '<F-PLN', color: 'white' },
            rightMain: { text: 'PERF APPR>', color: 'cyan' },
            onLeft: () => switchPage('F_PLN'),
            onRight: () => switchPage('PERF_APPR'),
          },
        ],
      };
    }

    if (activePage === 'DIR_TO') {
      const visible = displayWaypoints.slice(scrollOffset, scrollOffset + 4);
      const rows: CrtRow[] = [
        {
          leftLabel: { text: 'DIR TO FIX', color: 'dim', small: true },
          rightLabel: { text: 'ACTIVE WPT', color: 'dim', small: true },
          leftMain: { text: '[     ]', color: 'amber' },
          rightMain: {
            text: displayWaypoints[s.activeWaypointIndex]?.ident ?? '---',
            color: 'magenta',
          },
          onLeft: () => {
            const raw = consumeScratchpad();
            if (!raw) return;
            const idx = displayWaypoints.findIndex((w) => w.ident === raw);
            if (idx >= 0) {
              updateAndRecompute((st) => {
                if (st.fms.execPending) commitPendingFmsEdits(st, aircraft, weather);
                executeDirectToWaypoint(st, idx);
              });
              switchPage('F_PLN');
            } else {
              showCduMessage('WPT NOT IN F-PLN');
            }
          },
        },
      ];
      for (let i = 0; i < 4; i++) {
        const wp = visible[i];
        const actualIdx = scrollOffset + i;
        if (wp) {
          rows.push({
            leftMain: {
              text: `*${wp.ident}`,
              color: actualIdx === s.activeWaypointIndex ? 'magenta' : 'cyan',
            },
            rightMain: {
              text: `${wp.speedKts ?? '---'}/${fmtFlOrAlt(wp.altFt)}`,
              color: 'green',
            },
            onLeft: () => {
              updateAndRecompute((st) => {
                if (st.fms.execPending) commitPendingFmsEdits(st, aircraft, weather);
                executeDirectToWaypoint(st, actualIdx);
              });
              switchPage('F_PLN');
            },
          });
        } else {
          rows.push({});
        }
      }
      rows.push({
        leftMain: { text: '<F-PLN RETURN', color: 'white' },
        onLeft: () => switchPage('F_PLN'),
      });
      return {
        pageTitle: isBoeing ? 'DIR INTC' : 'DIR TO',
        pageNumText: `${Math.floor(scrollOffset / 4) + 1}/${Math.max(1, Math.ceil(displayWaypoints.length / 4))}`,
        crtRows: rows,
      };
    }

    // Default: F_PLN / LEGS page (shows 5 visible legs + bottom summary/exec row)
    const maxStart = Math.max(0, displayWaypoints.length - 5);
    const startIdx = Math.min(scrollOffset, maxStart);
    const legRows: CrtRow[] = [];
    for (let i = 0; i < 5; i++) {
      const wpIdx = startIdx + i;
      const wp = displayWaypoints[wpIdx];
      if (!wp) {
        legRows.push({});
        continue;
      }
      const isActive = wpIdx === s.activeWaypointIndex && !fms.execPending;
      const isPassed = wpIdx < s.activeWaypointIndex;
      const color: CrtColor = fms.execPending
        ? 'amber'
        : isActive
          ? 'white'
          : isPassed
            ? 'dim'
            : 'green';
      const legHeader =
        wpIdx === 0
          ? 'ORIGIN'
          : `${String(Math.round(wp.bearingDeg ?? 0)).padStart(3, '0')}°  ${Math.round(wp.distanceFromPrevNm ?? 0)} NM`;
      legRows.push({
        leftLabel: { text: legHeader, color: 'dim', small: true },
        rightLabel: {
          text: `EFOB ${fmtTons(wp.efobKg ?? s.fuelKg)}`,
          color: 'dim',
          small: true,
        },
        leftMain: {
          text: `${isActive ? '>' : ' '}${wp.ident}`,
          color: isActive ? 'magenta' : color,
        },
        rightMain: {
          text: `${wp.speedKts ? String(wp.speedKts) : '---'}/${fmtFlOrAlt(wp.altFt)}`,
          color,
        },
        onLeft: () => {
          const raw = consumeScratchpad();
          if (!raw) {
            updateAndRecompute((st) => {
              if (st.fms.execPending) commitPendingFmsEdits(st, aircraft, weather);
              executeDirectToWaypoint(st, wpIdx);
            });
            return;
          }
          if (raw === 'CLR') {
            deleteWaypointAt(wpIdx);
            return;
          }
          insertWaypointAt(raw, wpIdx + 1);
        },
        onRight: () => {
          const raw = consumeScratchpad();
          if (!raw) return;
          const list = displayWaypoints.map((w) => ({ ...w }));
          if (!applyConstraintString(list[wpIdx], raw)) {
            showCduMessage('FMT: 250/10000');
            return;
          }
          updateAndRecompute((st) => {
            stagePendingRoute(st, displayDepIcao, displayArrIcao, displayCruiseFt, list);
          });
        },
      });
    }
    legRows.push({
      leftLabel: { text: `DEST ${displayArrIcao}`, color: 'dim', small: true },
      rightLabel: { text: 'DIST / EFOB', color: 'dim', small: true },
      leftMain: fms.execPending ? { text: '*ERASE', color: 'amber' } : { text: '<DIR TO', color: 'cyan' },
      rightMain: fms.execPending
        ? { text: isBoeing ? 'EXEC*' : 'INSERT*', color: 'amber' }
        : {
            text: `${Math.round(totalRemNm)}NM/${fmtTons(fms.estimatedLandingFuelKg)}T`,
            color: fms.extraFuelKg < 0 ? 'amber' : 'green',
          },
      onLeft: () => (fms.execPending ? handleErasePending() : switchPage('DIR_TO')),
      onRight: () => (fms.execPending ? handleExecCommit() : switchPage('FUEL_PRED')),
    });

    return {
      pageTitle: `${pendingTag}${isBoeing ? 'ACT RTE LEGS' : 'F-PLN'}`,
      pageNumText: `${Math.floor(startIdx / 5) + 1}/${Math.max(1, Math.ceil(displayWaypoints.length / 5))}`,
      crtRows: legRows,
    };
  }, [
    activePage,
    aircraft,
    altnAp,
    arrAp,
    climbIasKts,
    consumeScratchpad,
    cruiseMach,
    depAp,
    displayArrIcao,
    displayCruiseFt,
    displayDepIcao,
    displayWaypoints,
    fms,
    gwKg,
    handleErasePending,
    handleExecCommit,
    isBoeing,
    reserveContingencyKg,
    s.activeWaypointIndex,
    s.autobrakeMode,
    s.fuelKg,
    s.onGround,
    scrollOffset,
    showCduMessage,
    switchPage,
    totalRemNm,
    updateAndRecompute,
    weather,
    zfwKg,
  ]);

  // Compute Fuel & Weight Metrics for Visual Tab
  const zfwTons = zfwKg / 1000;
  const gwTons = gwKg / 1000;
  const mtowTons = aircraft.maxTakeoffMassKg / 1000;
  const isOverweight = gwKg > aircraft.maxTakeoffMassKg;
  const isLowFuel = fms.extraFuelKg < 0;
  const tripMinutes = Math.round((totalRemNm / Math.max(240, 430)) * 60);

  // Takeoff & Approach metrics for Visual Tab
  const flapChoices = isBoeing
    ? [
        { detent: 1, label: 'FLAPS 1' },
        { detent: 2, label: 'FLAPS 5' },
        { detent: 3, label: 'FLAPS 15' },
      ]
    : [
        { detent: 1, label: 'CONF 1+F' },
        { detent: 2, label: 'CONF 2' },
        { detent: 3, label: 'CONF 3' },
      ];

  const handleStageVisualRoute = () => {
    const fl = Math.max(20, Math.min(410, draftFl));
    updateAndRecompute((st) => {
      stagePendingRoute(st, draftDep, draftArr, fl * 100);
    });
  };

  const handleAddVisualWaypoint = () => {
    const clean = newFixInput.trim().toUpperCase();
    if (!clean) return;
    const targetIdx =
      insertMode === 'afterActive'
        ? Math.min(displayWaypoints.length - 1, s.activeWaypointIndex + 1)
        : Math.max(1, displayWaypoints.length - 1);
    insertWaypointAt(clean, targetIdx);
    setNewFixInput('');
  };

  const scratchpadDisplay = scratchpadMsg
    ? scratchpadMsg
    : scratchpad.length > 0
      ? scratchpad
      : '---';

  const chassisBg = isBoeing ? 'bg-[#2c2a29] border-[#4a4542]' : 'bg-[#283342] border-[#435266]';
  const keyBg = isBoeing
    ? 'bg-[#1a1918] hover:bg-[#2a2725] border-[#3d3936] text-slate-100'
    : 'bg-[#171d26] hover:bg-[#232c3a] border-[#364354] text-slate-100';

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-2 sm:p-4">
      <div className="w-full max-w-6xl rounded-xl border border-slate-700 bg-[#0b101b] shadow-2xl flex flex-col max-h-[92vh] overflow-hidden">
        {/* Top Modal Bar */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 px-4 py-3">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <Compass className={`h-4 w-4 shrink-0 ${isBoeing ? 'text-emerald-400' : 'text-cyan-400'}`} />
              <h2 className="font-display text-sm sm:text-base font-bold text-white truncate">
                {aircraft.id === 'B787'
                  ? 'BOEING 787-9 DREAMLINER FMC · CDU'
                  : isBoeing
                    ? t.subtitleBoeing
                    : t.subtitleAirbus}
              </h2>
            </div>
            <p className="text-xs text-slate-400 font-mono-tabular truncate">
              {fms.flightNumber} · {aircraft.id} · {displayDepIcao} → {displayArrIcao} (ALTN {fms.alternateIcao}) · CI {fms.costIndex}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {fms.execPending && (
              <div className="flex items-center gap-1.5">
                <button
                  onClick={handleErasePending}
                  className="rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs font-mono-tabular font-semibold text-slate-300 hover:text-white cursor-pointer whitespace-nowrap"
                >
                  {t.erasePending}
                </button>
                <button
                  onClick={handleExecCommit}
                  className="rounded-lg bg-amber-400 px-3 py-1.5 text-xs font-mono-tabular font-bold text-slate-950 hover:bg-amber-300 cursor-pointer whitespace-nowrap"
                >
                  {isBoeing ? t.execCommitBoeing : t.execCommitAirbus}
                </button>
              </div>
            )}
            <button
              onClick={onClose}
              aria-label={t.closeAria}
              className="flex h-9 w-9 items-center justify-center rounded-lg bg-slate-900 text-slate-300 hover:bg-slate-800 hover:text-white cursor-pointer"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>

        {/* Main 2-Column Interactive Workstation */}
        <div className="custom-scroll overflow-y-auto p-3 sm:p-4 grid grid-cols-1 lg:grid-cols-12 gap-4 flex-1 min-h-0">
          {/* LEFT: Authentic Aircraft MCDU / FMC CDU Hardware Unit */}
          <div className="lg:col-span-5 flex flex-col">
            <div className={`rounded-xl border-2 p-3 shadow-inner flex flex-col gap-3 ${chassisBg}`}>
              {/* Top Unit Identification & Annunciators */}
              <div className="flex items-center justify-between text-[10px] font-mono-tabular tracking-wider px-1">
                <span className="text-slate-300 font-bold">
                  {isBoeing ? 'SMITHS FMC CDU-737' : 'THALES FMGC MCDU'}
                </span>
                <div className="flex items-center gap-3">
                  <span className={isLowFuel || scratchpadMsg ? 'text-amber-400 font-bold' : 'text-slate-500'}>
                    MSG
                  </span>
                  <span className={fms.execPending ? 'text-emerald-400 font-bold' : 'text-slate-500'}>
                    {isBoeing ? 'EXEC' : 'FMGC'}
                  </span>
                </div>
              </div>

              {/* CRT Screen + 6L/6R Line Select Keys */}
              <div className="flex items-stretch gap-1.5">
                {/* Left LSK 1L-6L */}
                <div className="flex flex-col justify-between py-6 gap-2">
                  {[0, 1, 2, 3, 4, 5].map((i) => (
                    <button
                      key={`L${i}`}
                      onClick={() => crtRows[i]?.onLeft?.()}
                      title={`LSK ${i + 1}L`}
                      className={`h-7 w-7 rounded border flex items-center justify-center text-[10px] font-mono-tabular cursor-pointer transition-colors ${
                        crtRows[i]?.onLeft
                          ? `${keyBg} hover:border-cyan-400`
                          : 'bg-[#12161d] border-slate-700/60 text-slate-600'
                      }`}
                    >
                      —
                    </button>
                  ))}
                </div>

                {/* CRT Matrix (14 lines x 24 cols feel) */}
                <div className="flex-1 rounded-lg border-2 border-black bg-[#040907] p-2.5 font-mono-tabular select-none min-h-[285px] flex flex-col justify-between">
                  {/* CRT Title Line */}
                  <div className="flex items-baseline justify-between border-b border-slate-800/80 pb-1">
                    <span
                      className={`text-xs font-bold tracking-wide ${
                        fms.execPending ? 'text-amber-400' : 'text-slate-100'
                      }`}
                    >
                      {pageTitle}
                    </span>
                    <span className="text-[11px] text-slate-400">{pageNumText}</span>
                  </div>

                  {/* 6 LSK Rows */}
                  <div className="flex-1 flex flex-col justify-between py-1.5 gap-1">
                    {crtRows.slice(0, 6).map((row, idx) => (
                      <div key={idx} className="leading-tight">
                        <div className="flex items-center justify-between text-[9px] min-h-[11px]">
                          <span className={row.leftLabel ? COLOR_CLASS[row.leftLabel.color] : 'text-transparent'}>
                            {row.leftLabel?.text ?? '.'}
                          </span>
                          <span className={row.rightLabel ? COLOR_CLASS[row.rightLabel.color] : 'text-transparent'}>
                            {row.rightLabel?.text ?? '.'}
                          </span>
                        </div>
                        <div className="flex items-center justify-between text-[12px] font-bold min-h-[16px]">
                          <button
                            type="button"
                            onClick={() => row.onLeft?.()}
                            className={`text-left truncate ${
                              row.leftMain ? COLOR_CLASS[row.leftMain.color] : 'text-transparent'
                            } ${row.onLeft ? 'hover:underline cursor-pointer' : 'cursor-default'}`}
                          >
                            {row.leftMain?.text ?? '.'}
                          </button>
                          <button
                            type="button"
                            onClick={() => row.onRight?.()}
                            className={`text-right truncate ${
                              row.rightMain ? COLOR_CLASS[row.rightMain.color] : 'text-transparent'
                            } ${row.onRight ? 'hover:underline cursor-pointer' : 'cursor-default'}`}
                          >
                            {row.rightMain?.text ?? '.'}
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>

                  {/* Scratchpad Line */}
                  <div className="border-t border-slate-800/80 pt-1 flex items-center justify-between text-xs">
                    <span
                      className={`font-bold tracking-wider truncate ${
                        scratchpadMsg
                          ? 'text-amber-400'
                          : scratchpad
                            ? 'text-slate-100'
                            : 'text-slate-600'
                      }`}
                    >
                      {scratchpadDisplay}
                    </span>
                    {scratchpad && (
                      <button
                        type="button"
                        onClick={() => setScratchpad('')}
                        className="text-[10px] text-slate-400 hover:text-white cursor-pointer"
                      >
                        {t.clearScratchpad}
                      </button>
                    )}
                  </div>
                </div>

                {/* Right LSK 1R-6R */}
                <div className="flex flex-col justify-between py-6 gap-2">
                  {[0, 1, 2, 3, 4, 5].map((i) => (
                    <button
                      key={`R${i}`}
                      onClick={() => crtRows[i]?.onRight?.()}
                      title={`LSK ${i + 1}R`}
                      className={`h-7 w-7 rounded border flex items-center justify-center text-[10px] font-mono-tabular cursor-pointer transition-colors ${
                        crtRows[i]?.onRight
                          ? `${keyBg} hover:border-cyan-400`
                          : 'bg-[#12161d] border-slate-700/60 text-slate-600'
                      }`}
                    >
                      —
                    </button>
                  ))}
                </div>
              </div>

              {/* Function Keys Row (Aircraft Specific) */}
              <div className="grid grid-cols-6 gap-1">
                {(isBoeing
                  ? ([
                      ['INIT REF', 'INIT_A'],
                      ['RTE', 'INIT_A'],
                      ['LEGS', 'F_PLN'],
                      ['N1 LIM', 'PERF_TO'],
                      ['PROG', 'PROG'],
                      ['MENU', 'MENU'],
                      ['PERF IN', 'INIT_B'],
                      ['CLB', 'PERF_CLB'],
                      ['CRZ', 'PERF_CRZ'],
                      ['APPR', 'PERF_APPR'],
                      ['NAV RAD', 'RAD_NAV'],
                      ['DIR INTC', 'DIR_TO'],
                    ] as const)
                  : ([
                      ['DIR', 'DIR_TO'],
                      ['PROG', 'PROG'],
                      ['PERF', 'PERF_TO'],
                      ['INIT', 'INIT_A'],
                      ['FUEL', 'INIT_B'],
                      ['MENU', 'MENU'],
                      ['F-PLN', 'F_PLN'],
                      ['RAD NAV', 'RAD_NAV'],
                      ['FUEL PRD', 'FUEL_PRED'],
                      ['APPR', 'PERF_APPR'],
                      ['INIT B', 'INIT_B'],
                      ['PERF TO', 'PERF_TO'],
                    ] as const)
                ).map(([label, target], idx) => (
                  <button
                    key={`${label}-${idx}`}
                    onClick={() => switchPage(target)}
                    className={`rounded border py-1.5 text-[10px] font-mono-tabular font-bold cursor-pointer ${
                      activePage === target
                        ? isBoeing
                          ? 'bg-emerald-500 text-slate-950 border-emerald-300'
                          : 'bg-cyan-400 text-slate-950 border-cyan-200'
                        : keyBg
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>

              {/* Navigation Arrows + EXEC (Boeing) + Alpha/Num Keypad */}
              <div className="grid grid-cols-12 gap-1.5 items-start">
                {/* Left Column: Numpad + Scroll Arrows + EXEC */}
                <div className="col-span-5 space-y-1">
                  <div className="grid grid-cols-2 gap-1">
                    <button
                      onClick={() => setScrollOffset((o) => Math.max(0, o - 4))}
                      className={`rounded border py-1 text-[10px] font-mono-tabular font-bold cursor-pointer ${keyBg}`}
                    >
                      PREV PG
                    </button>
                    <button
                      onClick={() =>
                        setScrollOffset((o) =>
                          o + 4 < displayWaypoints.length ? o + 4 : 0,
                        )
                      }
                      className={`rounded border py-1 text-[10px] font-mono-tabular font-bold cursor-pointer ${keyBg}`}
                    >
                      NEXT PG
                    </button>
                  </div>

                  {isBoeing && (
                    <button
                      onClick={handleExecCommit}
                      disabled={!fms.execPending}
                      className={`w-full rounded border py-1.5 text-[11px] font-mono-tabular font-bold tracking-wider transition-colors ${
                        fms.execPending
                          ? 'bg-emerald-400 text-slate-950 border-emerald-200 cursor-pointer'
                          : 'bg-[#171615] text-slate-600 border-slate-800 cursor-default'
                      }`}
                    >
                      ● EXEC
                    </button>
                  )}

                  <div className="grid grid-cols-3 gap-1">
                    {['1', '2', '3', '4', '5', '6', '7', '8', '9', '.', '0', '/'].map((k) => (
                      <button
                        key={k}
                        onClick={() => pressChar(k)}
                        className={`rounded border py-1.5 text-xs font-mono-tabular font-bold cursor-pointer ${keyBg}`}
                      >
                        {k}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Right Column: Alpha Keypad + CLR */}
                <div className="col-span-7 grid grid-cols-5 gap-1">
                  {[
                    'A', 'B', 'C', 'D', 'E',
                    'F', 'G', 'H', 'I', 'J',
                    'K', 'L', 'M', 'N', 'O',
                    'P', 'Q', 'R', 'S', 'T',
                    'U', 'V', 'W', 'X', 'Y',
                    'Z', '-', 'SP', 'OVFY', 'CLR',
                  ].map((k) => (
                    <button
                      key={k}
                      onClick={() => {
                        if (k === 'CLR') handleClearKey();
                        else if (k === 'SP') pressChar(' ');
                        else if (k === 'OVFY') pressChar('*');
                        else pressChar(k);
                      }}
                      className={`rounded border py-1.5 text-[11px] font-mono-tabular font-bold cursor-pointer ${
                        k === 'CLR'
                          ? 'bg-amber-500/20 border-amber-500/50 text-amber-300 hover:bg-amber-500/30'
                          : keyBg
                      }`}
                    >
                      {k}
                    </button>
                  ))}
                </div>
              </div>

              <p className="text-[11px] text-slate-400 text-center px-1">{t.scratchpadHint}</p>
            </div>
          </div>

          {/* RIGHT: Synchronized Flight Plan, Fuel & Performance Assistant */}
          <div className="lg:col-span-7 flex flex-col gap-3 min-w-0">
            {/* Segmented Tab Strip */}
            <div className="flex flex-wrap items-center gap-1.5 border-b border-slate-800 pb-2.5">
              {(
                [
                  ['route', t.tabs.route, Compass],
                  ['fuel', t.tabs.fuel, Fuel],
                  ['perf', t.tabs.perf, PlaneTakeoff],
                ] as const
              ).map(([tabId, label, Icon]) => (
                <button
                  key={tabId}
                  onClick={() => {
                    setAssistantTab(tabId);
                    if (tabId === 'route' && activePage !== 'F_PLN' && activePage !== 'INIT_A') {
                      setActivePage('F_PLN');
                    } else if (tabId === 'fuel' && activePage !== 'INIT_B' && activePage !== 'FUEL_PRED') {
                      setActivePage('INIT_B');
                    } else if (tabId === 'perf' && activePage !== 'PERF_TO' && activePage !== 'PERF_APPR') {
                      setActivePage(perfSubPage === 'APPR' ? 'PERF_APPR' : 'PERF_TO');
                    }
                  }}
                  className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-xs font-semibold cursor-pointer whitespace-nowrap ${
                    assistantTab === tabId
                      ? 'bg-sky-500 text-slate-950'
                      : 'bg-slate-900 text-slate-300 hover:bg-slate-800 hover:text-white border border-slate-800'
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" />
                  <span>{label}</span>
                </button>
              ))}
            </div>

            {/* TAB 1: FLIGHT PLAN */}
            {assistantTab === 'route' && (
              <div className="space-y-4">
                {/* Route Header Config */}
                <div className="rounded-lg border border-slate-800 bg-slate-900/60 p-3.5 space-y-3">
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                    <div>
                      <label className="block text-[11px] text-slate-400 mb-1">
                        {t.route.flightNum}
                      </label>
                      <input
                        type="text"
                        value={fms.flightNumber}
                        maxLength={8}
                        onChange={(e) =>
                          updateAndRecompute((st) => {
                            st.fms.flightNumber = e.target.value.toUpperCase();
                          })
                        }
                        className="w-full rounded border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs font-mono-tabular text-white focus:border-sky-500 focus:outline-none"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] text-slate-400 mb-1">{t.route.dep}</label>
                      <select
                        value={draftDep}
                        onChange={(e) => setDraftDep(e.target.value)}
                        className="w-full rounded border border-slate-700 bg-slate-950 px-2 py-1.5 text-xs font-mono-tabular text-white focus:border-sky-500 focus:outline-none"
                      >
                        {AIRPORTS.map((ap) => (
                          <option key={ap.icao} value={ap.icao}>
                            {ap.icao} · {ap.city}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block text-[11px] text-slate-400 mb-1">{t.route.arr}</label>
                      <select
                        value={draftArr}
                        onChange={(e) => setDraftArr(e.target.value)}
                        className="w-full rounded border border-slate-700 bg-slate-950 px-2 py-1.5 text-xs font-mono-tabular text-white focus:border-sky-500 focus:outline-none"
                      >
                        {AIRPORTS.map((ap) => (
                          <option key={ap.icao} value={ap.icao}>
                            {ap.icao} · {ap.city}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block text-[11px] text-slate-400 mb-1">{t.route.altn}</label>
                      <select
                        value={fms.alternateIcao}
                        onChange={(e) =>
                          updateAndRecompute((st) => {
                            st.fms.alternateIcao = e.target.value;
                          })
                        }
                        className="w-full rounded border border-slate-700 bg-slate-950 px-2 py-1.5 text-xs font-mono-tabular text-white focus:border-sky-500 focus:outline-none"
                      >
                        {AIRPORTS.map((ap) => (
                          <option key={ap.icao} value={ap.icao}>
                            {ap.icao} · {ap.city}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block text-[11px] text-slate-400 mb-1">
                        {t.route.cruiseFl}
                      </label>
                      <input
                        type="number"
                        min={20}
                        max={410}
                        step={10}
                        value={draftFl}
                        onChange={(e) => setDraftFl(Number(e.target.value))}
                        className="w-full rounded border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs font-mono-tabular text-white focus:border-sky-500 focus:outline-none"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] text-slate-400 mb-1">
                        {t.route.costIndex} (0–99)
                      </label>
                      <input
                        type="number"
                        min={0}
                        max={99}
                        value={fms.costIndex}
                        onChange={(e) =>
                          updateAndRecompute((st) => {
                            st.fms.costIndex = Math.max(0, Math.min(99, Number(e.target.value) || 0));
                          })
                        }
                        className="w-full rounded border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs font-mono-tabular text-white focus:border-sky-500 focus:outline-none"
                      />
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-slate-800">
                    <div className="text-[11px] font-mono-tabular text-slate-400">
                      ECON CLB {climbIasKts} KT · CRZ M{cruiseMach.toFixed(2)} · DIST {Math.round(totalRemNm)} NM
                    </div>
                    <button
                      onClick={handleStageVisualRoute}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-slate-800 border border-slate-700 px-3 py-1.5 text-xs font-semibold text-sky-300 hover:bg-slate-700 cursor-pointer whitespace-nowrap"
                    >
                      <RefreshCw className="h-3.5 w-3.5" />
                      <span>{t.route.applyRouteBtn}</span>
                    </button>
                  </div>
                </div>

                {/* Insert Waypoint Bar */}
                <div className="rounded-lg border border-slate-800 bg-slate-900/60 p-3.5 space-y-2">
                  <div className="flex flex-wrap gap-2">
                    <input
                      type="text"
                      list="known-fixes-list"
                      value={newFixInput}
                      onChange={(e) => setNewFixInput(e.target.value.toUpperCase())}
                      placeholder={t.route.addPlaceholder}
                      className="flex-1 min-w-[180px] rounded border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs font-mono-tabular text-white placeholder:text-slate-500 focus:border-sky-500 focus:outline-none"
                    />
                    <datalist id="known-fixes-list">
                      {ALL_KNOWN_WAYPOINTS.map((w) => (
                        <option key={w.ident} value={w.ident} />
                      ))}
                    </datalist>
                    <select
                      value={insertMode}
                      onChange={(e) => setInsertMode(e.target.value as 'end' | 'afterActive')}
                      className="rounded border border-slate-700 bg-slate-950 px-2 py-1.5 text-xs text-slate-200 focus:border-sky-500 focus:outline-none"
                    >
                      <option value="end">{t.route.addPosEnd}</option>
                      <option value="afterActive">{t.route.addPosBefore}</option>
                    </select>
                    <button
                      onClick={handleAddVisualWaypoint}
                      className="inline-flex items-center gap-1 rounded-lg bg-sky-500 px-3 py-1.5 text-xs font-semibold text-slate-950 hover:bg-sky-400 cursor-pointer whitespace-nowrap"
                    >
                      <Plus className="h-3.5 w-3.5" />
                      <span>{t.route.addBtn}</span>
                    </button>
                  </div>
                  <p className="text-[11px] text-slate-400">{t.route.pbdHint}</p>
                </div>

                {/* Flight Plan Legs Table */}
                <div className="rounded-lg border border-slate-800 bg-slate-900/60 overflow-hidden">
                  <div className="flex items-center justify-between px-3.5 py-2 border-b border-slate-800 text-xs font-semibold text-slate-200">
                    <span>
                      {t.route.legHeader} ({displayWaypoints.length})
                    </span>
                    <span className="font-mono-tabular text-[11px] text-slate-400">
                      {altnAp.icao} ALTN · {fmtTons(fms.altnFuelKg)} T
                    </span>
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs font-mono-tabular">
                      <thead className="border-b border-slate-800 text-[10px] text-slate-400">
                        <tr>
                          <th className="px-3 py-2">{t.route.ident}</th>
                          <th className="px-2 py-2">{t.route.brgDist}</th>
                          <th className="px-2 py-2">{t.route.spdAlt}</th>
                          <th className="px-2 py-2">{t.route.efob}</th>
                          <th className="px-3 py-2 text-right">{t.route.actions}</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-800/70">
                        {displayWaypoints.map((wp, idx) => {
                          const isActive = idx === s.activeWaypointIndex;
                          const isEndpoint = idx === 0 || idx === displayWaypoints.length - 1;
                          return (
                            <tr
                              key={`${wp.ident}-${idx}`}
                              className={isActive ? 'bg-fuchsia-500/10' : 'hover:bg-slate-800/40'}
                            >
                              <td className="px-3 py-2 font-bold">
                                <span className={isActive ? 'text-fuchsia-300' : 'text-white'}>
                                  {isActive ? '▶ ' : ''}
                                  {wp.ident}
                                </span>
                                <span className="ml-1.5 text-[10px] font-normal text-slate-500">
                                  {wp.type}
                                </span>
                              </td>
                              <td className="px-2 py-2 text-slate-300">
                                {idx === 0
                                  ? 'DEP'
                                  : `${String(Math.round(wp.bearingDeg ?? 0)).padStart(3, '0')}° · ${Math.round(wp.distanceFromPrevNm ?? 0)} NM`}
                              </td>
                              <td className="px-2 py-2">
                                {editingCstrIdx === idx ? (
                                  <div className="flex items-center gap-1">
                                    <input
                                      type="text"
                                      value={cstrInput}
                                      onChange={(e) => setCstrInput(e.target.value.toUpperCase())}
                                      placeholder="250/10000"
                                      className="w-24 rounded border border-sky-500 bg-slate-950 px-1.5 py-0.5 text-[11px] text-white focus:outline-none"
                                    />
                                    <button
                                      onClick={() => {
                                        const list = displayWaypoints.map((w) => ({ ...w }));
                                        if (applyConstraintString(list[idx], cstrInput)) {
                                          updateAndRecompute((st) => {
                                            stagePendingRoute(
                                              st,
                                              displayDepIcao,
                                              displayArrIcao,
                                              displayCruiseFt,
                                              list,
                                            );
                                          });
                                        }
                                        setEditingCstrIdx(null);
                                      }}
                                      className="rounded bg-sky-500 px-1.5 py-0.5 text-[10px] font-bold text-slate-950 cursor-pointer"
                                    >
                                      OK
                                    </button>
                                  </div>
                                ) : (
                                  <button
                                    onClick={() => {
                                      setEditingCstrIdx(idx);
                                      setCstrInput(`${wp.speedKts ?? 250}/${wp.altFt}`);
                                    }}
                                    className="text-cyan-300 hover:underline cursor-pointer"
                                  >
                                    {wp.speedKts ? `${wp.speedKts}/` : '---/'}
                                    {fmtFlOrAlt(wp.altFt)}
                                  </button>
                                )}
                              </td>
                              <td className="px-2 py-2 text-emerald-400">
                                {fmtTons(wp.efobKg ?? s.fuelKg)} T
                              </td>
                              <td className="px-3 py-2 text-right">
                                <div className="inline-flex items-center gap-1">
                                  <button
                                    onClick={() =>
                                      updateAndRecompute((st) => {
                                        if (st.fms.execPending) {
                                          commitPendingFmsEdits(st, aircraft, weather);
                                        }
                                        executeDirectToWaypoint(st, idx);
                                      })
                                    }
                                    className="rounded border border-slate-700 bg-slate-800 px-2 py-0.5 text-[10px] text-fuchsia-300 hover:border-fuchsia-400 cursor-pointer"
                                  >
                                    {t.route.dirTo}
                                  </button>
                                  {!isEndpoint && (
                                    <button
                                      onClick={() => deleteWaypointAt(idx)}
                                      title={t.route.del}
                                      className="rounded border border-slate-800 p-1 text-slate-400 hover:text-rose-400 cursor-pointer"
                                    >
                                      <Trash2 className="h-3 w-3" />
                                    </button>
                                  )}
                                </div>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </div>
              </div>
            )}

            {/* TAB 2: FUEL & WEIGHT */}
            {assistantTab === 'fuel' && (
              <div className="space-y-4">
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {/* Left Card: Payload & Refuel */}
                  <div className="rounded-lg border border-slate-800 bg-slate-900/60 p-3.5 space-y-3">
                    <h3 className="text-xs font-bold text-white uppercase tracking-wider">
                      {t.fuel.payloadTitle}
                    </h3>

                    <div>
                      <div className="flex justify-between text-xs mb-1">
                        <span className="text-slate-400">{t.fuel.payloadKg}</span>
                        <span className="font-mono-tabular text-sky-400 font-semibold">
                          {(fms.payloadKg / 1000).toFixed(1)} t ({fms.payloadKg.toLocaleString()} kg)
                        </span>
                      </div>
                      <input
                        type="range"
                        min={0}
                        max={aircraft.id === 'B787' ? 58000 : aircraft.id === 'A321' ? 25000 : 20000}
                        step={200}
                        value={fms.payloadKg}
                        onChange={(e) =>
                          updateAndRecompute((st) => {
                            st.fms.payloadKg = Number(e.target.value);
                          })
                        }
                        className="w-full accent-sky-500 cursor-pointer"
                      />
                    </div>

                    <div>
                      <div className="flex justify-between text-xs mb-1">
                        <span className="text-slate-400">{t.fuel.zfwCg}</span>
                        <span className="font-mono-tabular text-slate-200 font-semibold">
                          {fms.zfwCgPct.toFixed(1)}% MAC
                        </span>
                      </div>
                      <input
                        type="range"
                        min={18}
                        max={34}
                        step={0.2}
                        value={fms.zfwCgPct}
                        onChange={(e) =>
                          updateAndRecompute((st) => {
                            st.fms.zfwCgPct = Number(e.target.value);
                          })
                        }
                        className="w-full accent-sky-500 cursor-pointer"
                      />
                    </div>

                    <div>
                      <div className="flex justify-between text-xs mb-1">
                        <span className="text-slate-400">{t.fuel.blockFuel}</span>
                        <span className="font-mono-tabular text-emerald-400 font-semibold">
                          {(s.fuelKg / 1000).toFixed(2)} t ({Math.round(s.fuelKg).toLocaleString()} kg)
                        </span>
                      </div>
                      <input
                        type="range"
                        min={1500}
                        max={aircraft.maxFuelKg}
                        step={250}
                        disabled={!s.onGround}
                        value={Math.round(s.fuelKg)}
                        onChange={(e) =>
                          updateAndRecompute((st) => {
                            st.fuelKg = Number(e.target.value);
                            st.fms.blockFuelKg = st.fuelKg;
                          })
                        }
                        className="w-full accent-emerald-500 cursor-pointer disabled:opacity-50"
                      />
                      {!s.onGround ? (
                        <p className="text-[11px] text-amber-400 mt-1">{t.fuel.airborneLockNote}</p>
                      ) : (
                        <div className="flex flex-wrap items-center gap-1.5 mt-1.5">
                          <span className="text-[10px] text-slate-400">{t.fuel.refuelPreset}:</span>
                          {[0.3, 0.5, 0.75, 1.0].map((frac) => (
                            <button
                              key={frac}
                              onClick={() =>
                                updateAndRecompute((st) => {
                                  st.fuelKg = Math.round(aircraft.maxFuelKg * frac);
                                  st.fms.blockFuelKg = st.fuelKg;
                                })
                              }
                              className="rounded border border-slate-700 bg-slate-950 px-2 py-0.5 text-[10px] font-mono-tabular text-slate-300 hover:border-emerald-400 hover:text-emerald-300 cursor-pointer"
                            >
                              {Math.round(frac * 100)}%
                            </button>
                          ))}
                        </div>
                      )}
                    </div>

                    <div className="grid grid-cols-2 gap-2.5 pt-1">
                      <div>
                        <label className="block text-[11px] text-slate-400 mb-1">
                          {t.fuel.reservePct}
                        </label>
                        <input
                          type="number"
                          min={0}
                          max={20}
                          step={1}
                          value={fms.reservePct}
                          onChange={(e) =>
                            updateAndRecompute((st) => {
                              st.fms.reservePct = Math.max(0, Math.min(20, Number(e.target.value) || 0));
                            })
                          }
                          className="w-full rounded border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs font-mono-tabular text-white focus:border-sky-500 focus:outline-none"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] text-slate-400 mb-1">
                          {t.fuel.taxiFuel} (kg)
                        </label>
                        <input
                          type="number"
                          min={0}
                          max={1500}
                          step={50}
                          value={fms.taxiFuelKg}
                          onChange={(e) =>
                            updateAndRecompute((st) => {
                              st.fms.taxiFuelKg = Math.max(0, Math.min(1500, Number(e.target.value) || 0));
                            })
                          }
                          className="w-full rounded border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs font-mono-tabular text-white focus:border-sky-500 focus:outline-none"
                        />
                      </div>
                    </div>
                  </div>

                  {/* Right Card: Operational Fuel Ledger */}
                  <div className="rounded-lg border border-slate-800 bg-slate-900/60 p-3.5 space-y-2.5">
                    <div className="flex items-center justify-between border-b border-slate-800 pb-2">
                      <h3 className="text-xs font-bold text-white uppercase tracking-wider">
                        {t.fuel.ledgerTitle}
                      </h3>
                      <span
                        className={`inline-flex items-center gap-1 text-[11px] font-mono-tabular font-bold ${
                          isOverweight
                            ? 'text-rose-400'
                            : isLowFuel
                              ? 'text-amber-400'
                              : 'text-emerald-400'
                        }`}
                      >
                        {isOverweight || isLowFuel ? (
                          <AlertTriangle className="h-3.5 w-3.5" />
                        ) : (
                          <CheckCircle2 className="h-3.5 w-3.5" />
                        )}
                        <span>
                          {isOverweight
                            ? t.fuel.statusOverweight
                            : isLowFuel
                              ? t.fuel.statusLow
                              : t.fuel.statusNominal}
                        </span>
                      </span>
                    </div>

                    <div className="divide-y divide-slate-800/80 text-xs font-mono-tabular">
                      <div className="flex justify-between py-1.5">
                        <span className="text-slate-400">{t.fuel.zfw}</span>
                        <span className="text-slate-100">{zfwTons.toFixed(1)} t</span>
                      </div>
                      <div className="flex justify-between py-1.5">
                        <span className="text-slate-400">{t.fuel.gw}</span>
                        <span className={isOverweight ? 'text-rose-400 font-bold' : 'text-white font-bold'}>
                          {gwTons.toFixed(1)} t / {mtowTons.toFixed(1)} t
                        </span>
                      </div>
                      <div className="flex justify-between py-1.5">
                        <span className="text-slate-400">{t.fuel.tripFuel}</span>
                        <span className="text-sky-300">
                          {fmtTons(fms.tripFuelKg)} t · {tripMinutes} min
                        </span>
                      </div>
                      <div className="flex justify-between py-1.5">
                        <span className="text-slate-400">{t.fuel.contingency} ({fms.reservePct}%)</span>
                        <span className="text-slate-200">{fmtTons(reserveContingencyKg)} t</span>
                      </div>
                      <div className="flex justify-between py-1.5">
                        <span className="text-slate-400">{t.fuel.altnFuel} ({fms.alternateIcao})</span>
                        <span className="text-slate-200">{fmtTons(fms.altnFuelKg)} t</span>
                      </div>
                      <div className="flex justify-between py-1.5">
                        <span className="text-slate-400">{t.fuel.finalRsv}</span>
                        <span className="text-slate-200">{fmtTons(fms.finalReserveKg)} t (30m)</span>
                      </div>
                      <div className="flex justify-between py-1.5">
                        <span className="text-slate-400">{t.fuel.efobDest}</span>
                        <span className="text-emerald-400 font-bold">
                          {fmtTons(fms.estimatedLandingFuelKg)} t
                        </span>
                      </div>
                      <div className="flex justify-between py-1.5">
                        <span className="text-slate-400">{t.fuel.extraFuel}</span>
                        <span className={isLowFuel ? 'text-amber-400 font-bold' : 'text-emerald-400 font-bold'}>
                          {fms.extraFuelKg >= 0 ? '+' : ''}
                          {fmtTons(fms.extraFuelKg)} t
                        </span>
                      </div>
                      <div className="flex justify-between py-1.5">
                        <span className="text-slate-400">{t.fuel.endurance}</span>
                        <span className="text-cyan-300 font-semibold">
                          {Math.floor(fms.enduranceMin / 60)}h {String(fms.enduranceMin % 60).padStart(2, '0')}m
                        </span>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            )}

            {/* TAB 3: TAKEOFF & LANDING PERFORMANCE */}
            {assistantTab === 'perf' && (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {/* TAKEOFF CARD */}
                <div className="rounded-lg border border-slate-800 bg-slate-900/60 p-3.5 space-y-3">
                  <div className="flex items-center justify-between border-b border-slate-800 pb-2">
                    <div className="flex items-center gap-1.5 text-xs font-bold text-white uppercase tracking-wider">
                      <PlaneTakeoff className="h-3.5 w-3.5 text-sky-400" />
                      <span>{t.perf.toTitle}</span>
                    </div>
                    <span
                      className={`text-[10px] font-mono-tabular font-bold ${
                        fms.vSpeedsConfirmed ? 'text-emerald-400' : 'text-amber-400'
                      }`}
                    >
                      {fms.vSpeedsConfirmed ? t.perf.syncedStatus : t.perf.pendingSyncStatus}
                    </span>
                  </div>

                  {/* Takeoff Runway Selector */}
                  <div>
                    <label className="block text-[11px] text-slate-400 mb-1">
                      {t.route.depRunway} ({depAp.icao})
                    </label>
                    <select
                      value={depAp.runwayName}
                      onChange={(e) =>
                        updateAndRecompute((st) => {
                          st.fms.departureRunway = e.target.value;
                          st.fms.vSpeedsConfirmed = false;
                        })
                      }
                      className="w-full rounded border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs font-mono-tabular font-semibold text-sky-300 focus:border-sky-500 focus:outline-none cursor-pointer"
                    >
                      {depAp.runways.map((r) => (
                        <option key={r.id} value={r.id}>
                          RWY {r.id} · {String(Math.round(r.headingDeg)).padStart(3, '0')}° · {r.lengthM}m
                        </option>
                      ))}
                    </select>
                  </div>

                  {/* Flaps & Runway Condition */}
                  <div className="grid grid-cols-2 gap-2.5">
                    <div>
                      <label className="block text-[11px] text-slate-400 mb-1">
                        {t.perf.flapsConfig}
                      </label>
                      <div className="grid grid-cols-3 gap-1">
                        {flapChoices.map((fc) => (
                          <button
                            key={fc.detent}
                            onClick={() =>
                              updateAndRecompute((st) => {
                                st.fms.takeoffFlapsDetent = fc.detent;
                                st.fms.vSpeedsConfirmed = false;
                              })
                            }
                            className={`rounded border py-1 text-[10px] font-mono-tabular font-bold cursor-pointer ${
                              fms.takeoffFlapsDetent === fc.detent
                                ? 'bg-sky-500 text-slate-950 border-sky-400'
                                : 'bg-slate-950 text-slate-300 border-slate-800'
                            }`}
                          >
                            {fc.label}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div>
                      <label className="block text-[11px] text-slate-400 mb-1">
                        {t.perf.runwayCond}
                      </label>
                      <div className="grid grid-cols-2 gap-1">
                        {(['DRY', 'WET'] as const).map((cond) => (
                          <button
                            key={cond}
                            onClick={() =>
                              updateAndRecompute((st) => {
                                st.fms.runwayCondition = cond;
                                st.fms.vSpeedsConfirmed = false;
                              })
                            }
                            className={`rounded border py-1 text-[10px] font-mono-tabular font-bold cursor-pointer ${
                              fms.runwayCondition === cond
                                ? 'bg-sky-500 text-slate-950 border-sky-400'
                                : 'bg-slate-950 text-slate-300 border-slate-800'
                            }`}
                          >
                            {cond === 'DRY' ? t.perf.dry : t.perf.wet}
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>

                  {/* Airbus FLEX vs Boeing N1 Derate */}
                  {isBoeing ? (
                    <div>
                      <label className="block text-[11px] text-slate-400 mb-1">
                        {t.perf.derateLabel}
                      </label>
                      <div className="grid grid-cols-3 gap-1.5">
                        {(['TO', 'TO-1', 'TO-2'] as const).map((mode) => (
                          <button
                            key={mode}
                            onClick={() =>
                              updateAndRecompute((st) => {
                                st.fms.boeingDerate = mode;
                              })
                            }
                            className={`rounded border py-1.5 text-xs font-mono-tabular font-bold cursor-pointer ${
                              fms.boeingDerate === mode
                                ? 'bg-emerald-500 text-slate-950 border-emerald-400'
                                : 'bg-slate-950 text-slate-300 border-slate-800'
                            }`}
                          >
                            {mode === 'TO' ? '26K TO' : mode === 'TO-1' ? '24K TO-1' : '22K TO-2'}
                          </button>
                        ))}
                      </div>
                    </div>
                  ) : (
                    <div>
                      <div className="flex justify-between text-xs mb-1">
                        <span className="text-slate-400">{t.perf.flexTemp}</span>
                        <button
                          onClick={() =>
                            updateAndRecompute((st) => {
                              st.fms.flexTempC = st.fms.flexTempC === null ? 48 : null;
                            })
                          }
                          className="font-mono-tabular text-cyan-300 font-semibold hover:underline cursor-pointer"
                        >
                          {fms.flexTempC !== null ? `FLX ${fms.flexTempC}°C (Click for TOGA)` : 'MAX TOGA'}
                        </button>
                      </div>
                      <input
                        type="range"
                        min={20}
                        max={68}
                        step={1}
                        value={fms.flexTempC ?? 48}
                        onChange={(e) =>
                          updateAndRecompute((st) => {
                            st.fms.flexTempC = Number(e.target.value);
                          })
                        }
                        className="w-full accent-cyan-400 cursor-pointer"
                      />
                    </div>
                  )}

                  {/* THR RED / ACCEL */}
                  <div className="grid grid-cols-2 gap-2.5 text-xs">
                    <div>
                      <label className="block text-[11px] text-slate-400 mb-1">THR RED (FT)</label>
                      <input
                        type="number"
                        step={100}
                        min={800}
                        max={5000}
                        value={fms.thrRedAltFt}
                        onChange={(e) =>
                          updateAndRecompute((st) => {
                            st.fms.thrRedAltFt = Number(e.target.value) || 1500;
                          })
                        }
                        className="w-full rounded border border-slate-700 bg-slate-950 px-2.5 py-1 font-mono-tabular text-white focus:border-sky-500 focus:outline-none"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] text-slate-400 mb-1">ACCEL (FT)</label>
                      <input
                        type="number"
                        step={100}
                        min={1000}
                        max={6000}
                        value={fms.accelAltFt}
                        onChange={(e) =>
                          updateAndRecompute((st) => {
                            st.fms.accelAltFt = Number(e.target.value) || 3000;
                          })
                        }
                        className="w-full rounded border border-slate-700 bg-slate-950 px-2.5 py-1 font-mono-tabular text-white focus:border-sky-500 focus:outline-none"
                      />
                    </div>
                  </div>

                  {/* Computed V1 / VR / V2 & Distances */}
                  <div className="grid grid-cols-3 gap-2 rounded border border-slate-800 bg-slate-950 p-2.5 text-center font-mono-tabular">
                    <div>
                      <div className="text-[10px] text-slate-400">V1</div>
                      <div className="text-base font-bold text-cyan-300">{fms.v1Kts}</div>
                    </div>
                    <div>
                      <div className="text-[10px] text-slate-400">VR</div>
                      <div className="text-base font-bold text-white">{fms.vrKts}</div>
                    </div>
                    <div>
                      <div className="text-[10px] text-slate-400">V2</div>
                      <div className="text-base font-bold text-fuchsia-400">{fms.v2Kts}</div>
                    </div>
                  </div>

                  <div className="space-y-1 text-xs font-mono-tabular border-t border-slate-800 pt-2">
                    <div className="flex justify-between">
                      <span className="text-slate-400">{t.perf.trimLabel}</span>
                      <span className="text-slate-200">
                        UP {(fms.takeoffTrimDeg * 20).toFixed(1)}°
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-slate-400">{t.perf.toDistLabel}</span>
                      <span
                        className={
                          fms.takeoffDistM > depAp.runwayLengthM
                            ? 'text-rose-400 font-bold'
                            : 'text-emerald-400 font-bold'
                        }
                      >
                        {fms.takeoffDistM} m / {depAp.runwayLengthM} m ({depAp.runwayName})
                      </span>
                    </div>
                  </div>

                  <button
                    onClick={() => {
                      const perf = computeTakeoffPerformance(fms, aircraft, depAp, weather);
                      updateAndRecompute((st) => {
                        st.fms.v1Kts = perf.v1Kts;
                        st.fms.vrKts = perf.vrKts;
                        st.fms.v2Kts = perf.v2Kts;
                        st.fms.takeoffTrimDeg = perf.takeoffTrimDeg;
                        st.fms.takeoffDistM = perf.takeoffDistM;
                        st.fms.vSpeedsConfirmed = true;
                        if (st.onGround) {
                          st.pitchTrim = perf.takeoffTrimDeg;
                          st.flapsDetent = st.fms.takeoffFlapsDetent;
                        }
                      });
                    }}
                    className="w-full inline-flex items-center justify-center gap-1.5 rounded-lg bg-sky-500 px-3 py-2 text-xs font-semibold text-slate-950 hover:bg-sky-400 cursor-pointer"
                  >
                    <Gauge className="h-3.5 w-3.5" />
                    <span>{t.perf.calcSyncBtn}</span>
                  </button>
                </div>

                {/* APPROACH & LANDING CARD */}
                <div className="rounded-lg border border-slate-800 bg-slate-900/60 p-3.5 space-y-3">
                  <div className="flex items-center justify-between border-b border-slate-800 pb-2">
                    <div className="flex items-center gap-1.5 text-xs font-bold text-white uppercase tracking-wider">
                      <PlaneLanding className="h-3.5 w-3.5 text-emerald-400" />
                      <span>{t.perf.appTitle}</span>
                    </div>
                    <button
                      onClick={() =>
                        updateAndRecompute((st) => {
                          st.fms.landingQnhHpa = Math.round(weather.pressureHpa);
                          st.fms.landingTempC = Math.round(weather.temperatureC);
                          st.fms.landingWindDirDeg = Math.round(weather.windDirectionDeg);
                          st.fms.landingWindKts = Math.round(weather.windSpeedKts);
                        })
                      }
                      className="text-[10px] font-mono-tabular text-sky-400 hover:underline cursor-pointer"
                    >
                      {t.perf.syncWeatherBtn}
                    </button>
                  </div>

                  {/* Destination Weather */}
                  <div className="grid grid-cols-3 gap-2 text-xs">
                    <div>
                      <label className="block text-[10px] text-slate-400 mb-1">QNH (hPa)</label>
                      <input
                        type="number"
                        min={940}
                        max={1060}
                        value={Math.round(fms.landingQnhHpa)}
                        onChange={(e) =>
                          updateAndRecompute((st) => {
                            st.fms.landingQnhHpa = Number(e.target.value) || 1013;
                          })
                        }
                        className="w-full rounded border border-slate-700 bg-slate-950 px-2 py-1 font-mono-tabular text-white focus:border-sky-500 focus:outline-none"
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] text-slate-400 mb-1">WIND DIR</label>
                      <input
                        type="number"
                        min={0}
                        max={360}
                        value={Math.round(fms.landingWindDirDeg)}
                        onChange={(e) =>
                          updateAndRecompute((st) => {
                            st.fms.landingWindDirDeg = Number(e.target.value) || 0;
                          })
                        }
                        className="w-full rounded border border-slate-700 bg-slate-950 px-2 py-1 font-mono-tabular text-white focus:border-sky-500 focus:outline-none"
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] text-slate-400 mb-1">WIND KTS</label>
                      <input
                        type="number"
                        min={0}
                        max={60}
                        value={Math.round(fms.landingWindKts)}
                        onChange={(e) =>
                          updateAndRecompute((st) => {
                            st.fms.landingWindKts = Number(e.target.value) || 0;
                          })
                        }
                        className="w-full rounded border border-slate-700 bg-slate-950 px-2 py-1 font-mono-tabular text-white focus:border-sky-500 focus:outline-none"
                      />
                    </div>
                  </div>

                  {/* Landing Flaps & Minimums */}
                  <div className="grid grid-cols-2 gap-2.5">
                    <div>
                      <label className="block text-[11px] text-slate-400 mb-1">
                        {t.perf.ldgFlaps}
                      </label>
                      <div className="grid grid-cols-2 gap-1">
                        {[
                          { detent: 3, label: isBoeing ? 'FLAPS 30' : 'CONF 3' },
                          { detent: 4, label: isBoeing ? 'FLAPS 40' : 'FULL' },
                        ].map((opt) => (
                          <button
                            key={opt.detent}
                            onClick={() =>
                              updateAndRecompute((st) => {
                                st.fms.landingFlapsDetent = opt.detent;
                              })
                            }
                            className={`rounded border py-1 text-[10px] font-mono-tabular font-bold cursor-pointer ${
                              fms.landingFlapsDetent === opt.detent
                                ? 'bg-emerald-500 text-slate-950 border-emerald-400'
                                : 'bg-slate-950 text-slate-300 border-slate-800'
                            }`}
                          >
                            {opt.label}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div>
                      <label className="block text-[11px] text-slate-400 mb-1">
                        {t.perf.minimums}
                      </label>
                      <div className="flex gap-1">
                        <button
                          onClick={() =>
                            updateAndRecompute((st) => {
                              st.fms.minimumsType =
                                st.fms.minimumsType === 'RADIO' ? 'BARO' : 'RADIO';
                            })
                          }
                          className="rounded border border-slate-700 bg-slate-950 px-1.5 py-1 text-[10px] font-mono-tabular text-cyan-300 cursor-pointer"
                        >
                          {fms.minimumsType}
                        </button>
                        <input
                          type="number"
                          min={50}
                          max={4000}
                          step={50}
                          value={fms.minimumsFt}
                          onChange={(e) =>
                            updateAndRecompute((st) => {
                              st.fms.minimumsFt = Number(e.target.value) || 200;
                            })
                          }
                          className="w-full rounded border border-slate-700 bg-slate-950 px-2 py-1 text-xs font-mono-tabular text-white focus:border-sky-500 focus:outline-none"
                        />
                      </div>
                    </div>
                  </div>

                  {/* Autobrake */}
                  <div>
                    <label className="block text-[11px] text-slate-400 mb-1">
                      {t.perf.autobrake}
                    </label>
                    <div className="grid grid-cols-4 gap-1">
                      {(['OFF', 'LOW', 'MED', 'MAX'] as const).map((ab) => (
                        <button
                          key={ab}
                          onClick={() =>
                            updateAndRecompute((st) => {
                              st.autobrakeMode = ab;
                            })
                          }
                          className={`rounded border py-1 text-[10px] font-mono-tabular font-bold cursor-pointer ${
                            s.autobrakeMode === ab
                              ? 'bg-sky-500 text-slate-950 border-sky-400'
                              : 'bg-slate-950 text-slate-300 border-slate-800'
                          }`}
                        >
                          {ab}
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Computed VREF / VAPP */}
                  <div className="grid grid-cols-2 gap-2 rounded border border-slate-800 bg-slate-950 p-2.5 text-center font-mono-tabular">
                    <div>
                      <div className="text-[10px] text-slate-400">VREF</div>
                      <div className="text-base font-bold text-emerald-400">{fms.vRefKts} KT</div>
                    </div>
                    <div>
                      <div className="text-[10px] text-slate-400">VAPP (TGT)</div>
                      <div className="text-base font-bold text-fuchsia-400">{fms.vAppKts} KT</div>
                    </div>
                  </div>

                  <div className="space-y-1.5 text-xs font-mono-tabular border-t border-slate-800 pt-2">
                    <div>
                      <label className="block text-[11px] font-sans text-slate-400 mb-1">
                        {t.route.arrRunway} ({arrAp.icao})
                      </label>
                      <select
                        value={arrAp.runwayName}
                        onChange={(e) => {
                          const chosen = arrAp.runways.find((r) => r.id === e.target.value);
                          if (!chosen) return;
                          updateAndRecompute((st) => {
                            st.fms.arrivalRunway = chosen.id;
                            st.fms.ilsFreq = chosen.ilsFreq;
                            st.fms.ilsCourseDeg = chosen.headingDeg;
                          });
                        }}
                        className="w-full rounded border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs font-mono-tabular font-semibold text-emerald-300 focus:border-emerald-500 focus:outline-none cursor-pointer"
                      >
                        {arrAp.runways.map((r) => (
                          <option key={r.id} value={r.id}>
                            RWY {r.id} · {String(Math.round(r.headingDeg)).padStart(3, '0')}° · {r.lengthM}m · ILS {r.ilsFreq}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-slate-400">ILS {arrAp.icao} RWY {arrAp.runwayName}</span>
                      <span className="text-fuchsia-300">{fms.ilsFreq} · {String(Math.round(fms.ilsCourseDeg)).padStart(3, '0')}°</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-slate-400">{t.perf.ldgDistLabel}</span>
                      <span
                        className={
                          fms.landingDistM > arrAp.runwayLengthM
                            ? 'text-rose-400 font-bold'
                            : 'text-emerald-400 font-bold'
                        }
                      >
                        {fms.landingDistM} m / {arrAp.runwayLengthM} m
                      </span>
                    </div>
                  </div>

                  <button
                    onClick={() => {
                      const appPerf = computeApproachPerformance(
                        fms,
                        aircraft,
                        arrAp,
                        s.fuelKg,
                        s.onGround,
                      );
                      updateAndRecompute((st) => {
                        st.fms.vRefKts = appPerf.vRefKts;
                        st.fms.vAppKts = appPerf.vAppKts;
                        st.fms.landingDistM = appPerf.landingDistM;
                        st.fms.approachPhaseActive = true;
                        st.targetSpeedKts = appPerf.vAppKts;
                      });
                    }}
                    className={`w-full inline-flex items-center justify-center gap-1.5 rounded-lg px-3 py-2 text-xs font-semibold cursor-pointer ${
                      fms.approachPhaseActive
                        ? 'bg-emerald-500/20 border border-emerald-500/50 text-emerald-300'
                        : 'bg-emerald-500 text-slate-950 hover:bg-emerald-400'
                    }`}
                  >
                    <ArrowRight className="h-3.5 w-3.5" />
                    <span>
                      {fms.approachPhaseActive ? t.perf.apprActiveStatus : t.perf.activateApprBtn}
                    </span>
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
