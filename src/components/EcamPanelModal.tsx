import { useEffect, useRef, useState } from 'react';
import { Monitor, X } from 'lucide-react';
import {
  renderECAM,
  renderLowerECAM,
  resolveActiveEcamPage,
  triggerEcamButton,
} from '../sim/cockpit/AvionicsDisplayRenderer';
import {
  AircraftSpec,
  Airport,
  AppLanguage,
  FlightSchedule,
  FlightState,
  WeatherData,
} from '../types/aviation';

interface EcamPanelModalProps {
  stateRef: React.MutableRefObject<FlightState>;
  aircraft: AircraftSpec;
  depAirport: Airport;
  arrAirport: Airport;
  schedule: FlightSchedule;
  weather: WeatherData;
  language?: AppLanguage;
  onUpdateState: (mutator: (s: FlightState) => void) => void;
  onClose: () => void;
}

export function EcamPanelModal({
  stateRef,
  aircraft,
  depAirport,
  arrAirport,
  schedule,
  weather,
  language = 'vi',
  onUpdateState,
  onClose,
}: EcamPanelModalProps) {
  const upperRef = useRef<HTMLCanvasElement>(null);
  const lowerRef = useRef<HTMLCanvasElement>(null);
  const [, setTick] = useState(0);

  useEffect(() => {
    const id = window.setInterval(() => setTick((n) => (n + 1) % 10000), 120);
    return () => window.clearInterval(id);
  }, []);

  useEffect(() => {
    let raf = 0;
    const renderLoop = () => {
      const s = stateRef.current;
      if (upperRef.current) {
        const ctx = upperRef.current.getContext('2d');
        if (ctx) renderECAM(ctx, s, aircraft, schedule, depAirport, arrAirport, weather);
      }
      if (lowerRef.current) {
        const ctx = lowerRef.current.getContext('2d');
        if (ctx) renderLowerECAM(ctx, s, aircraft, weather);
      }
      raf = requestAnimationFrame(renderLoop);
    };
    raf = requestAnimationFrame(renderLoop);
    return () => cancelAnimationFrame(raf);
  }, [stateRef, aircraft, depAirport, arrAirport, schedule, weather]);

  const s = stateRef.current;
  const activePage = resolveActiveEcamPage(s);

  const pressBtn = (btn: Parameters<typeof triggerEcamButton>[1]) => {
    onUpdateState((st) => triggerEcamButton(st, btn));
    setTick((n) => (n + 1) % 10000);
  };

  const renderEcpSquareButton = (
    label: string,
    subLabel: string | null,
    onClick: () => void,
    options?: {
      lit?: boolean;
      hasBar?: boolean;
      barStyle?: 'single' | 'double';
      variant?: 'dark' | 'emer';
    },
  ) => {
    const lit = options?.lit ?? false;
    const hasBar = options?.hasBar ?? true;
    const barStyle = options?.barStyle ?? 'single';
    const isEmer = options?.variant === 'emer';

    if (isEmer) {
      return (
        <button
          onClick={onClick}
          className="relative flex h-12 sm:h-14 w-full flex-col items-center justify-center rounded-md border-2 border-slate-200/80 bg-slate-300/30 p-1 shadow-inner cursor-pointer hover:brightness-110 active:translate-y-px"
        >
          <div
            className={`flex h-full w-full flex-col items-center justify-center rounded border border-rose-200/80 font-mono-tabular text-[10px] sm:text-[11px] font-bold leading-tight text-white ${
              lit ? 'bg-rose-600 shadow-[0_0_12px_rgba(244,63,94,0.75)]' : 'bg-rose-400/85'
            }`}
          >
            <span>EMER</span>
            <span>CANC</span>
          </div>
        </button>
      );
    }

    return (
      <button
        onClick={onClick}
        className={`flex h-12 sm:h-14 w-full flex-col items-center justify-between rounded-md border px-1 py-1.5 shadow-md cursor-pointer transition-colors active:translate-y-px ${
          lit
            ? 'border-emerald-400/70 bg-[#141923]'
            : 'border-slate-900 bg-[#181e28] hover:bg-[#222a38]'
        }`}
      >
        {hasBar ? (
          barStyle === 'double' ? (
            <div className="w-7 sm:w-9 flex flex-col gap-0.5">
              <div
                className={`h-[3px] w-full rounded-sm ${
                  lit ? 'bg-emerald-400 shadow-[0_0_6px_#34d399]' : 'bg-slate-500/80'
                }`}
              />
              <div
                className={`h-[3px] w-full rounded-sm ${
                  lit ? 'bg-emerald-400 shadow-[0_0_6px_#34d399]' : 'bg-slate-500/80'
                }`}
              />
            </div>
          ) : (
            <div
              className={`h-1.5 w-7 sm:w-9 rounded-sm ${
                lit ? 'bg-emerald-400 shadow-[0_0_8px_#34d399]' : 'bg-slate-500/75'
              }`}
            />
          )
        ) : (
          <div className="h-1" />
        )}

        <div className="flex flex-col items-center leading-tight">
          <span className="font-mono-tabular text-[10px] sm:text-[11px] font-bold tracking-wide text-slate-100">
            {label}
          </span>
          {subLabel && (
            <span className="font-mono-tabular text-[9px] font-bold text-slate-200">
              {subLabel}
            </span>
          )}
        </div>
      </button>
    );
  };

  const renderKnob = (
    title: string,
    value: number,
    onChange: (nextVal: number) => void,
    onCycle: () => void,
  ) => {
    const angleDeg = -135 + value * 270;
    return (
      <div className="flex flex-col items-center gap-1">
        <span className="text-[9px] sm:text-[10px] font-bold tracking-wider text-white text-center">
          {title}
        </span>
        <div className="relative flex items-center justify-center">
          <button
            onClick={onCycle}
            title={`${title}: ${Math.round(value * 100)}%`}
            className="relative flex h-11 w-11 sm:h-12 sm:w-12 items-center justify-center rounded-full border-2 border-slate-200 bg-gradient-to-b from-slate-100 to-slate-300 shadow-lg cursor-pointer hover:brightness-105"
          >
            <div
              className="h-full w-full flex items-start justify-center pt-1.5"
              style={{ transform: `rotate(${angleDeg}deg)` }}
            >
              <div className="h-3.5 w-1 rounded-full bg-slate-800" />
            </div>
          </button>
        </div>
        <div className="flex items-center justify-between w-14 text-[9px] font-bold text-white/95">
          <span>OFF</span>
          <span>BRT</span>
        </div>
        <input
          type="range"
          min={0}
          max={1}
          step={0.05}
          value={value}
          onChange={(e) => onChange(Number(e.target.value))}
          aria-label={title}
          className="w-16 h-1.5 accent-slate-900 cursor-pointer"
        />
      </div>
    );
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/82 p-2.5 sm:p-4">
      <div className="w-full max-w-5xl rounded-xl border border-slate-700 bg-[#0b101b] shadow-2xl flex flex-col max-h-[94vh] overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-slate-800 px-4 py-2.5">
          <div className="flex items-center gap-2.5 min-w-0">
            <Monitor className="h-4 w-4 text-emerald-400 shrink-0" />
            <div className="min-w-0">
              <h2 className="font-display text-sm sm:text-base font-bold text-white truncate">
                ECAM · UPPER & LOWER SYSTEM DISPLAY ({aircraft.id})
              </h2>
              <p className="text-[11px] font-mono-tabular text-slate-400">
                {language === 'vi' ? 'Trang hiện tại:' : 'Active SD Page:'}{' '}
                <span className="text-emerald-400 font-semibold">{activePage}</span>
                {s.ecamPage === 'AUTO'
                  ? ` (${language === 'vi' ? 'Tự động theo pha bay' : 'Auto Phase'})`
                  : s.ecamAllCycling
                    ? ' (ALL CYCLE)'
                    : ' (MANUAL)'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              onClick={() => pressBtn('CRUISE')}
              className={`rounded-md px-2.5 py-1 text-[11px] font-mono-tabular font-semibold border cursor-pointer ${
                activePage === 'CRUISE'
                  ? 'bg-emerald-500/20 border-emerald-400 text-emerald-300'
                  : 'bg-slate-900 border-slate-700 text-slate-300 hover:text-white'
              }`}
            >
              CRUISE
            </button>
            <button
              onClick={() => {
                onUpdateState((st) => {
                  st.ecamAllCycling = false;
                  st.ecamPage = 'AUTO';
                });
                setTick((n) => (n + 1) % 10000);
              }}
              className={`rounded-md px-2.5 py-1 text-[11px] font-mono-tabular font-semibold border cursor-pointer ${
                s.ecamPage === 'AUTO' && !s.ecamAllCycling
                  ? 'bg-sky-500/20 border-sky-400 text-sky-300'
                  : 'bg-slate-900 border-slate-700 text-slate-300 hover:text-white'
              }`}
            >
              AUTO
            </button>
            <button
              onClick={onClose}
              aria-label="Close ECAM"
              className="flex h-9 w-9 items-center justify-center rounded-lg bg-slate-900 text-slate-300 hover:bg-slate-800 hover:text-white cursor-pointer"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Scrollable Body */}
        <div className="custom-scroll overflow-y-auto p-3 sm:p-4 space-y-4">
          {/* Upper ECAM (EWD) + Lower ECAM (SD) */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
            <div className="rounded-lg border border-slate-800 bg-black p-2">
              <div className="flex items-center justify-between text-[10px] font-mono-tabular text-slate-400 mb-1 px-1">
                <span>UPPER ECAM · ENGINE / WARNING DISPLAY</span>
                <span>{Math.round(s.ecamUpperBrightness * 100)}%</span>
              </div>
              <canvas ref={upperRef} width={512} height={512} className="w-full h-auto rounded" />
            </div>

            <div className="rounded-lg border border-slate-800 bg-black p-2">
              <div className="flex items-center justify-between text-[10px] font-mono-tabular text-slate-400 mb-1 px-1">
                <span>LOWER ECAM · SYSTEM DISPLAY ({activePage})</span>
                <span>{Math.round(s.ecamLowerBrightness * 100)}%</span>
              </div>
              <canvas ref={lowerRef} width={512} height={512} className="w-full h-auto rounded" />
            </div>
          </div>

          {/* Authentic Airbus ECAM Control Panel (ECP) matching reference photo */}
          <div className="mx-auto max-w-3xl rounded-xl border-2 border-slate-700 bg-gradient-to-b from-[#7ca3bc] to-[#638aa4] p-3 sm:p-4 shadow-2xl select-none">
            <div className="flex flex-col sm:flex-row items-stretch gap-3 sm:gap-4">
              {/* Left Brightness Knobs Column */}
              <div className="flex sm:flex-col items-center justify-around sm:justify-between border-b sm:border-b-0 sm:border-r-2 border-white/75 pb-3 sm:pb-0 sm:pr-4 shrink-0">
                <div className="text-center">
                  <div className="font-mono-tabular text-xs font-bold tracking-widest text-white">
                    ECAM
                  </div>
                </div>
                {renderKnob(
                  'UPPER DISPLAY',
                  s.ecamUpperBrightness,
                  (v) => {
                    onUpdateState((st) => (st.ecamUpperBrightness = v));
                    setTick((n) => (n + 1) % 10000);
                  },
                  () => pressBtn('UPPER_BRT'),
                )}
                {renderKnob(
                  'LOWER DISPLAY',
                  s.ecamLowerBrightness,
                  (v) => {
                    onUpdateState((st) => (st.ecamLowerBrightness = v));
                    setTick((n) => (n + 1) % 10000);
                  },
                  () => pressBtn('LOWER_BRT'),
                )}
              </div>

              {/* Right Pushbutton Matrix (Exact A320 ECP Grid) */}
              <div className="flex-1 sm:border-r-2 border-white/75 sm:pr-4 grid grid-cols-6 gap-2 items-center">
                {/* Top Row: T.O CONFIG (Col 2) & EMER CANC (Col 5) */}
                <div />
                <div>
                  {renderEcpSquareButton('T.O', 'CONFIG', () => pressBtn('TO_CONFIG'), {
                    lit: s.ecamToConfigTested,
                    hasBar: false,
                  })}
                </div>
                <div />
                <div />
                <div>
                  {renderEcpSquareButton('EMER', 'CANC', () => pressBtn('EMER_CANC'), {
                    lit: s.ecamEmerCancel,
                    hasBar: false,
                    variant: 'emer',
                  })}
                </div>
                <div />

                {/* Middle Row 1: ENG | BLEED | PRESS | ELEC | HYD | FUEL */}
                {(
                  [
                    ['ENG', 'ENG'],
                    ['BLEED', 'BLEED'],
                    ['PRESS', 'PRESS'],
                    ['ELEC', 'ELEC'],
                    ['HYD', 'HYD'],
                    ['FUEL', 'FUEL'],
                  ] as const
                ).map(([lbl, id]) => (
                  <div key={id}>
                    {renderEcpSquareButton(lbl, null, () => pressBtn(id), {
                      lit: s.ecamPage === id || activePage === id,
                    })}
                  </div>
                ))}

                {/* Middle Row 2: APU | COND | DOOR | WHEEL | F/CTL | ALL */}
                {(
                  [
                    ['APU', 'APU'],
                    ['COND', 'COND'],
                    ['DOOR', 'DOOR'],
                    ['WHEEL', 'WHEEL'],
                    ['F/CTL', 'F_CTL'],
                  ] as const
                ).map(([lbl, id]) => (
                  <div key={id}>
                    {renderEcpSquareButton(lbl, null, () => pressBtn(id), {
                      lit: s.ecamPage === id || activePage === id,
                    })}
                  </div>
                ))}
                <div>
                  {renderEcpSquareButton('ALL', null, () => pressBtn('ALL'), {
                    lit: s.ecamAllCycling,
                    hasBar: false,
                  })}
                </div>

                {/* Bottom Row: CLR | empty | STS | RCL | empty | CLR */}
                <div>
                  {renderEcpSquareButton('CLR', null, () => pressBtn('CLR'), {
                    lit: s.ecamClearedMsgs.length > 0,
                    barStyle: 'double',
                  })}
                </div>
                <div />
                <div>
                  {renderEcpSquareButton('STS', null, () => pressBtn('STS'), {
                    lit: activePage === 'STS',
                    barStyle: 'double',
                  })}
                </div>
                <div>
                  {renderEcpSquareButton('RCL', null, () => pressBtn('RCL'), {
                    lit: false,
                    hasBar: false,
                  })}
                </div>
                <div />
                <div>
                  {renderEcpSquareButton('CLR', null, () => pressBtn('CLR'), {
                    lit: s.ecamClearedMsgs.length > 0,
                    barStyle: 'double',
                  })}
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
