import { useEffect, useRef, useState } from 'react';
import { Compass, Minus, Navigation, Plus, X } from 'lucide-react';
import {
  AIRPORT_MAP,
  resolveAirportWithRunway,
} from '../data/aviationData';
import { getTranslations } from '../i18n/translations';
import { executeDirectToWaypoint } from '../sim/FmsSystem';
import {
  AircraftSpec,
  Airport,
  AppLanguage,
  FlightSchedule,
  FlightState,
  WeatherData,
} from '../types/aviation';
import { renderECAM, renderND, renderPFD } from '../sim/cockpit/AvionicsDisplayRenderer';

interface TechnicalCockpitModalProps {
  stateRef: React.MutableRefObject<FlightState>;
  aircraft: AircraftSpec;
  depAirport: Airport;
  arrAirport: Airport;
  schedule: FlightSchedule;
  weather: WeatherData;
  language?: AppLanguage;
  onUpdateState: (mutator: (s: FlightState) => void) => void;
  onOpenMcdu?: () => void;
  onClose: () => void;
}

export function TechnicalCockpitModal({
  stateRef,
  aircraft,
  depAirport,
  arrAirport,
  schedule,
  weather,
  language = 'vi',
  onUpdateState,
  onOpenMcdu,
  onClose,
}: TechnicalCockpitModalProps) {
  const t = getTranslations(language).techModal;
  const pfdCanvasRef = useRef<HTMLCanvasElement>(null);
  const ndCanvasRef = useRef<HTMLCanvasElement>(null);
  const ecamCanvasRef = useRef<HTMLCanvasElement>(null);
  const telemetryRef = useRef<HTMLDivElement>(null);
  const [, setUiTick] = useState(0);

  useEffect(() => {
    const id = window.setInterval(() => setUiTick((t) => (t + 1) % 10000), 100);
    return () => window.clearInterval(id);
  }, []);

  useEffect(() => {
    let raf = 0;
    const loop = () => {
      const s = stateRef.current;
      const liveDep = resolveAirportWithRunway(
        AIRPORT_MAP[s.fms.departureIcao] ?? depAirport,
        s.fms.departureRunway,
      );
      const liveArr = resolveAirportWithRunway(
        AIRPORT_MAP[s.fms.arrivalIcao] ?? arrAirport,
        s.fms.arrivalRunway,
      );
      if (pfdCanvasRef.current) {
        const ctx = pfdCanvasRef.current.getContext('2d');
        if (ctx) renderPFD(ctx, s, aircraft, weather, liveArr);
      }
      if (ndCanvasRef.current) {
        const ctx = ndCanvasRef.current.getContext('2d');
        if (ctx) renderND(ctx, s, schedule, liveDep, liveArr, weather);
      }
      if (ecamCanvasRef.current) {
        const ctx = ecamCanvasRef.current.getContext('2d');
        if (ctx) renderECAM(ctx, s, aircraft, schedule, liveDep, liveArr, weather);
      }
      if (telemetryRef.current) {
        const xtkSide = s.crossTrackNm >= 0 ? 'R' : 'L';
        telemetryRef.current.innerHTML = `
          <div><span class="text-slate-400">IAS / TAS / GS:</span> <span class="text-white">${Math.round(s.iasKts)} / ${Math.round(s.tasKts)} / ${Math.round(s.groundSpeedKts)} KT</span></div>
          <div><span class="text-slate-400">MACH / ALT:</span> <span class="text-white">M${s.mach.toFixed(2)} · ${Math.round(s.altitudeFt)} FT</span></div>
          <div><span class="text-slate-400">AOA / SLIP:</span> <span class="text-white">${s.aoaDeg.toFixed(1)}° / ${s.sideslipDeg.toFixed(1)}°</span></div>
          <div><span class="text-slate-400">G-LOAD / V<sub>S</sub>:</span> <span class="text-white">${s.gForce.toFixed(2)} G · ${Math.round(s.vStallCurrentKts)} KT</span></div>
          <div><span class="text-slate-400">L / D / T / W:</span> <span class="text-sky-400">${s.liftKn.toFixed(0)} / ${s.dragKn.toFixed(0)} / ${s.thrustKn.toFixed(0)} / ${s.weightKn.toFixed(0)} kN</span></div>
          <div><span class="text-slate-400">CG / TRIM / L:D:</span> <span class="text-emerald-400">${s.cgPctMac.toFixed(1)}% · ${s.stabTrimDeg.toFixed(1)}° · ${s.liftToDrag.toFixed(1)}</span></div>
          <div><span class="text-slate-400">P<sub>s</sub> / THR LAPSE:</span> <span class="text-amber-300">${Math.round(s.specificExcessPowerFpm)} FPM · ${Math.round(s.thrustLapsePct)}%</span></div>
          <div><span class="text-slate-400">XTK / GPS:</span> <span class="text-slate-200">${Math.abs(s.crossTrackNm).toFixed(2)} NM ${xtkSide} · ${s.lat.toFixed(2)}°, ${s.lon.toFixed(2)}°</span></div>
        `;
      }
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [stateRef, aircraft, depAirport, arrAirport, schedule, weather]);

  const s = stateRef.current;

  const updateAndRefresh = (mutator: (st: FlightState) => void) => {
    onUpdateState(mutator);
    setUiTick((t) => (t + 1) % 10000);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-3 sm:p-5">
      <div className="w-full max-w-6xl rounded-xl border border-slate-700 bg-[#0b101b] shadow-2xl flex flex-col max-h-[92vh] overflow-hidden">
        <div className="flex items-center justify-between border-b border-slate-800 px-5 py-3">
          <div>
            <h2 className="font-display text-base sm:text-lg font-bold text-white">
              {t.title} ({aircraft.name})
            </h2>
            <p className="text-xs text-slate-400 font-mono-tabular">
              {s.fms.flightNumber} · {s.fms.departureIcao} → {s.fms.arrivalIcao} · QNH {Math.round(weather.pressureHpa)} hPa
            </p>
          </div>
          <div className="flex items-center gap-2">
            {onOpenMcdu && (
              <button
                onClick={onOpenMcdu}
                className="inline-flex items-center gap-1.5 rounded-lg bg-amber-400 px-3 py-1.5 text-xs font-semibold text-slate-950 hover:bg-amber-300 cursor-pointer whitespace-nowrap"
              >
                <Compass className="h-3.5 w-3.5" />
                <span>{t.openMcduBtn}</span>
              </button>
            )}
            <button
              onClick={onClose}
              className="flex h-10 w-10 items-center justify-center rounded-lg bg-slate-900 text-slate-300 hover:bg-slate-800 hover:text-white cursor-pointer"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>

        <div className="custom-scroll overflow-y-auto p-4 sm:p-5 space-y-5">
          {/* 3 High-Res Avionics Displays */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className="rounded-lg border border-slate-800 bg-black p-2">
              <div className="text-[11px] font-mono-tabular text-slate-400 mb-1.5 px-1">
                PFD · PRIMARY FLIGHT DISPLAY
              </div>
              <canvas ref={pfdCanvasRef} width={512} height={512} className="w-full h-auto rounded" />
            </div>
            <div className="rounded-lg border border-slate-800 bg-black p-2">
              <div className="text-[11px] font-mono-tabular text-slate-400 mb-1.5 px-1">
                ND · NAVIGATION & WEATHER RADAR
              </div>
              <canvas ref={ndCanvasRef} width={512} height={512} className="w-full h-auto rounded" />
            </div>
            <div className="rounded-lg border border-slate-800 bg-black p-2">
              <div className="text-[11px] font-mono-tabular text-slate-400 mb-1.5 px-1">
                ECAM / EICAS · ENGINES & SYSTEMS
              </div>
              <canvas ref={ecamCanvasRef} width={512} height={512} className="w-full h-auto rounded" />
            </div>
          </div>

          {/* FCU / MCP Autopilot Programmer */}
          <div className="rounded-lg border border-slate-800 bg-slate-900/70 p-4 space-y-3.5">
            {/* Live FMA Banner */}
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 pb-3">
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="text-sm font-semibold text-white">
                  {t.apTitle}
                </h3>
                <div className="flex items-center gap-1.5 rounded bg-slate-950 border border-slate-800 px-2.5 py-1 text-[11px] font-mono-tabular">
                  <span className="text-emerald-400 font-bold">{s.fmaThrustMode}</span>
                  <span className="text-slate-600">|</span>
                  <span className="text-sky-400 font-bold">{s.fmaVertMode}</span>
                  <span className="text-slate-600">|</span>
                  <span className="text-fuchsia-400 font-bold">{s.fmaLatMode}</span>
                  {s.autolandPhase !== 'NONE' && (
                    <>
                      <span className="text-slate-600">|</span>
                      <span className="text-amber-300 font-bold">CAT III {s.autolandPhase}</span>
                    </>
                  )}
                </div>
              </div>

              {/* Autobrake Selector */}
              <div className="flex items-center gap-1 rounded bg-slate-950 border border-slate-800 p-1">
                <span className="text-[10px] font-mono-tabular text-slate-400 px-1.5">ABRK</span>
                {(['OFF', 'LOW', 'MED', 'MAX'] as const).map((mode) => (
                  <button
                    key={mode}
                    onClick={() => updateAndRefresh((st) => (st.autobrakeMode = mode))}
                    className={`px-2 py-1 rounded text-[11px] font-mono-tabular font-bold cursor-pointer ${
                      s.autobrakeMode === mode
                        ? 'bg-sky-500 text-slate-950'
                        : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    {mode}
                  </button>
                ))}
              </div>
            </div>

            {/* Engagement & Mode Buttons */}
            <div className="flex flex-wrap gap-2">
              <button
                onClick={() => updateAndRefresh((st) => (st.apMaster = !st.apMaster))}
                className={`px-3 py-1.5 rounded text-xs font-mono-tabular font-bold cursor-pointer ${
                  s.apMaster ? 'bg-emerald-500 text-slate-950' : 'bg-slate-800 text-slate-300'
                }`}
              >
                AP1
              </button>
              <button
                onClick={() => updateAndRefresh((st) => (st.apFlightDirector = !st.apFlightDirector))}
                className={`px-3 py-1.5 rounded text-xs font-mono-tabular font-bold cursor-pointer ${
                  s.apFlightDirector ? 'bg-emerald-500 text-slate-950' : 'bg-slate-800 text-slate-300'
                }`}
              >
                FD
              </button>
              <button
                onClick={() => updateAndRefresh((st) => (st.autoThrottle = !st.autoThrottle))}
                className={`px-3 py-1.5 rounded text-xs font-mono-tabular font-bold cursor-pointer ${
                  s.autoThrottle ? 'bg-emerald-500 text-slate-950' : 'bg-slate-800 text-slate-300'
                }`}
              >
                A/THR
              </button>
              <button
                onClick={() =>
                  updateAndRefresh((st) => {
                    st.apLnav = !st.apLnav;
                    if (st.apLnav) {
                      st.apHeadingHold = false;
                      st.apApproach = false;
                    }
                  })
                }
                className={`px-3 py-1.5 rounded text-xs font-mono-tabular font-bold cursor-pointer ${
                  s.apLnav ? 'bg-fuchsia-500 text-slate-950' : 'bg-slate-800 text-slate-300'
                }`}
              >
                LNAV
              </button>
              <button
                onClick={() =>
                  updateAndRefresh((st) => {
                    st.apVnav = !st.apVnav;
                    if (st.apVnav) {
                      st.apVsHold = false;
                      st.apFlc = false;
                    }
                  })
                }
                className={`px-3 py-1.5 rounded text-xs font-mono-tabular font-bold cursor-pointer ${
                  s.apVnav ? 'bg-fuchsia-500 text-slate-950' : 'bg-slate-800 text-slate-300'
                }`}
              >
                VNAV
              </button>
              <button
                onClick={() =>
                  updateAndRefresh((st) => {
                    st.apHeadingHold = !st.apHeadingHold;
                    if (st.apHeadingHold) {
                      st.apLnav = false;
                      st.apApproach = false;
                    }
                  })
                }
                className={`px-3 py-1.5 rounded text-xs font-mono-tabular font-bold cursor-pointer ${
                  s.apHeadingHold ? 'bg-sky-500 text-slate-950' : 'bg-slate-800 text-slate-300'
                }`}
              >
                HDG SEL
              </button>
              <button
                onClick={() =>
                  updateAndRefresh((st) => {
                    st.apFlc = !st.apFlc;
                    if (st.apFlc) {
                      st.apVsHold = false;
                      st.apVnav = false;
                      st.apAltHold = false;
                    }
                  })
                }
                className={`px-3 py-1.5 rounded text-xs font-mono-tabular font-bold cursor-pointer ${
                  s.apFlc ? 'bg-sky-500 text-slate-950' : 'bg-slate-800 text-slate-300'
                }`}
              >
                FLC / OP CLB
              </button>
              <button
                onClick={() =>
                  updateAndRefresh((st) => {
                    st.apAltHold = !st.apAltHold;
                    if (st.apAltHold) {
                      st.apVsHold = false;
                      st.apFlc = false;
                      st.apVnav = false;
                    }
                  })
                }
                className={`px-3 py-1.5 rounded text-xs font-mono-tabular font-bold cursor-pointer ${
                  s.apAltHold ? 'bg-sky-500 text-slate-950' : 'bg-slate-800 text-slate-300'
                }`}
              >
                ALT HOLD
              </button>
              <button
                onClick={() =>
                  updateAndRefresh((st) => {
                    st.apVsHold = !st.apVsHold;
                    if (st.apVsHold) {
                      st.apAltHold = false;
                      st.apFlc = false;
                      st.apVnav = false;
                    }
                  })
                }
                className={`px-3 py-1.5 rounded text-xs font-mono-tabular font-bold cursor-pointer ${
                  s.apVsHold ? 'bg-sky-500 text-slate-950' : 'bg-slate-800 text-slate-300'
                }`}
              >
                V/S HOLD
              </button>
              <button
                onClick={() =>
                  updateAndRefresh((st) => {
                    st.apApproach = !st.apApproach;
                    if (st.apApproach) {
                      st.apLnav = false;
                      st.apHeadingHold = false;
                      st.apVnav = false;
                      st.apAltHold = false;
                      st.apVsHold = false;
                      st.apFlc = false;
                      if (st.autobrakeMode === 'OFF') st.autobrakeMode = 'MED';
                    } else {
                      st.autolandPhase = 'NONE';
                    }
                  })
                }
                className={`px-3 py-1.5 rounded text-xs font-mono-tabular font-bold cursor-pointer ${
                  s.apApproach ? 'bg-amber-400 text-slate-950' : 'bg-slate-800 text-slate-300'
                }`}
              >
                ILS / AUTOLAND
              </button>
            </div>

            {/* Target Value Programmers */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              {/* Target SPD / MACH */}
              <div className="rounded bg-slate-950 border border-slate-800 p-2.5 flex items-center justify-between">
                <div>
                  <div className="flex items-center gap-1.5">
                    <span className="text-[10px] text-slate-400">
                      {s.apSpeedMode === 'MACH' ? 'MACH' : 'SPD (KTS)'}
                    </span>
                    <button
                      onClick={() =>
                        updateAndRefresh((st) => {
                          st.apSpeedMode = st.apSpeedMode === 'IAS' ? 'MACH' : 'IAS';
                        })
                      }
                      className="rounded bg-slate-800 px-1.5 py-0.5 text-[9px] font-mono-tabular text-sky-300 hover:bg-slate-700 cursor-pointer"
                    >
                      IAS/M
                    </button>
                  </div>
                  <div className="font-mono-tabular text-sm font-bold text-sky-400">
                    {s.apSpeedMode === 'MACH'
                      ? `M${s.targetMach.toFixed(2)}`
                      : Math.round(s.targetSpeedKts)}
                  </div>
                </div>
                <div className="flex gap-1">
                  <button
                    onClick={() =>
                      updateAndRefresh((st) => {
                        if (st.apSpeedMode === 'MACH') {
                          st.targetMach = Math.max(0.4, Number((st.targetMach - 0.01).toFixed(2)));
                        } else {
                          st.targetSpeedKts = Math.max(120, st.targetSpeedKts - 10);
                        }
                      })
                    }
                    className="h-8 w-8 flex items-center justify-center rounded bg-slate-800 text-white hover:bg-slate-700 cursor-pointer"
                  >
                    <Minus className="h-3.5 w-3.5" />
                  </button>
                  <button
                    onClick={() =>
                      updateAndRefresh((st) => {
                        if (st.apSpeedMode === 'MACH') {
                          st.targetMach = Math.min(0.84, Number((st.targetMach + 0.01).toFixed(2)));
                        } else {
                          st.targetSpeedKts = Math.min(340, st.targetSpeedKts + 10);
                        }
                      })
                    }
                    className="h-8 w-8 flex items-center justify-center rounded bg-slate-800 text-white hover:bg-slate-700 cursor-pointer"
                  >
                    <Plus className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>

              {/* Target HDG */}
              <div className="rounded bg-slate-950 border border-slate-800 p-2.5 flex items-center justify-between">
                <div>
                  <div className="flex items-center gap-1.5">
                    <span className="text-[10px] text-slate-400">HDG (DEG)</span>
                    <button
                      onClick={() =>
                        updateAndRefresh((st) => {
                          st.targetHeadingDeg = (Math.round((st.heading * 180) / Math.PI) + 360) % 360;
                        })
                      }
                      className="rounded bg-slate-800 px-1.5 py-0.5 text-[9px] font-mono-tabular text-sky-300 hover:bg-slate-700 cursor-pointer"
                    >
                      SYNC
                    </button>
                  </div>
                  <div className="font-mono-tabular text-sm font-bold text-sky-400">
                    {String(Math.round(s.targetHeadingDeg) % 360).padStart(3, '0')}°
                  </div>
                </div>
                <div className="flex gap-1">
                  <button
                    onClick={() =>
                      updateAndRefresh(
                        (st) => (st.targetHeadingDeg = (st.targetHeadingDeg + 350) % 360),
                      )
                    }
                    className="h-8 w-8 flex items-center justify-center rounded bg-slate-800 text-white hover:bg-slate-700 cursor-pointer"
                  >
                    <Minus className="h-3.5 w-3.5" />
                  </button>
                  <button
                    onClick={() =>
                      updateAndRefresh(
                        (st) => (st.targetHeadingDeg = (st.targetHeadingDeg + 10) % 360),
                      )
                    }
                    className="h-8 w-8 flex items-center justify-center rounded bg-slate-800 text-white hover:bg-slate-700 cursor-pointer"
                  >
                    <Plus className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>

              {/* Target ALT */}
              <div className="rounded bg-slate-950 border border-slate-800 p-2.5 flex items-center justify-between">
                <div>
                  <div className="flex items-center gap-1.5">
                    <span className="text-[10px] text-slate-400">ALT (FT)</span>
                    <button
                      onClick={() =>
                        updateAndRefresh((st) => {
                          st.targetAltitudeFt = Math.max(
                            500,
                            Math.round(st.altitudeFt / 100) * 100,
                          );
                        })
                      }
                      className="rounded bg-slate-800 px-1.5 py-0.5 text-[9px] font-mono-tabular text-sky-300 hover:bg-slate-700 cursor-pointer"
                    >
                      SYNC
                    </button>
                  </div>
                  <div className="font-mono-tabular text-sm font-bold text-sky-400">
                    {Math.round(s.targetAltitudeFt)}
                  </div>
                </div>
                <div className="flex gap-1">
                  <button
                    onClick={() =>
                      updateAndRefresh(
                        (st) => (st.targetAltitudeFt = Math.max(500, st.targetAltitudeFt - 1000)),
                      )
                    }
                    className="h-8 w-8 flex items-center justify-center rounded bg-slate-800 text-white hover:bg-slate-700 cursor-pointer"
                  >
                    <Minus className="h-3.5 w-3.5" />
                  </button>
                  <button
                    onClick={() =>
                      updateAndRefresh(
                        (st) => (st.targetAltitudeFt = Math.min(41000, st.targetAltitudeFt + 1000)),
                      )
                    }
                    className="h-8 w-8 flex items-center justify-center rounded bg-slate-800 text-white hover:bg-slate-700 cursor-pointer"
                  >
                    <Plus className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>

              {/* Target V/S */}
              <div className="rounded bg-slate-950 border border-slate-800 p-2.5 flex items-center justify-between">
                <div>
                  <div className="text-[10px] text-slate-400">V/S (FPM)</div>
                  <div className="font-mono-tabular text-sm font-bold text-sky-400">
                    {s.targetVsFpm >= 0 ? `+${s.targetVsFpm}` : s.targetVsFpm}
                  </div>
                </div>
                <div className="flex gap-1">
                  <button
                    onClick={() =>
                      updateAndRefresh(
                        (st) => (st.targetVsFpm = Math.max(-4000, st.targetVsFpm - 200)),
                      )
                    }
                    className="h-8 w-8 flex items-center justify-center rounded bg-slate-800 text-white hover:bg-slate-700 cursor-pointer"
                  >
                    <Minus className="h-3.5 w-3.5" />
                  </button>
                  <button
                    onClick={() =>
                      updateAndRefresh(
                        (st) => (st.targetVsFpm = Math.min(4000, st.targetVsFpm + 200)),
                      )
                    }
                    className="h-8 w-8 flex items-center justify-center rounded bg-slate-800 text-white hover:bg-slate-700 cursor-pointer"
                  >
                    <Plus className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            </div>

            {/* FMS Flight Plan / Direct-To Bar */}
            <div className="rounded bg-slate-950/90 border border-slate-800 p-2.5">
              <div className="flex items-center justify-between mb-2">
                <div className="flex items-center gap-1.5 text-[11px] font-mono-tabular text-slate-300">
                  <Navigation className="h-3.5 w-3.5 text-fuchsia-400" />
                  <span>{t.fmsTitle(s.fms.waypoints.length)}</span>
                </div>
                <span className="text-[11px] font-mono-tabular text-slate-400">
                  {t.fmsHint}
                </span>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {s.fms.waypoints.map((wp, idx) => {
                  const isActive = idx === s.activeWaypointIndex;
                  return (
                    <button
                      key={`${wp.ident}-${idx}`}
                      onClick={() =>
                        updateAndRefresh((st) => {
                          executeDirectToWaypoint(st, idx);
                        })
                      }
                      className={`rounded px-2.5 py-1 text-[11px] font-mono-tabular font-semibold border cursor-pointer ${
                        isActive
                          ? 'bg-fuchsia-500/20 border-fuchsia-400 text-fuchsia-200'
                          : 'bg-slate-900 border-slate-800 text-slate-300 hover:border-slate-600'
                      }`}
                    >
                      {wp.ident} · {wp.altFt >= 10000 ? `FL${Math.round(wp.altFt / 100)}` : `${wp.altFt}ft`}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Aerodynamics & Telemetry Live Grid */}
          <div
            ref={telemetryRef}
            className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2 rounded-lg border border-slate-800 bg-slate-950/70 p-3.5 text-xs font-mono-tabular"
          />
        </div>
      </div>
    </div>
  );
}
