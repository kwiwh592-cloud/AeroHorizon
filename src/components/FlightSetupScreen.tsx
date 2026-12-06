import { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  CloudRain,
  Compass,
  Map as MapIcon,
  MapPin,
  Navigation,
  PlaneTakeoff,
  RefreshCw,
  Settings,
  Sun,
  Wind,
} from 'lucide-react';
import {
  AIRCRAFT_FLEET,
  AIRPORTS,
  AIRPORT_MAP,
  buildCustomRouteWaypoints,
  FLIGHT_SCHEDULES,
  haversineDistanceNm,
  resolveAirportWithRunway,
} from '../data/aviationData';
import {
  getLocalizedAircraftDesc,
  getLocalizedScheduleDesc,
  getTranslations,
} from '../i18n/translations';
import {
  buildCustomWeather,
  CustomWeatherParams,
  extractCustomParams,
  fetchLiveWeather,
  getPresetWeather,
} from '../services/weatherService';
import {
  AircraftId,
  AppLanguage,
  FlightPhaseStart,
  FlightSchedule,
  WeatherData,
  WeatherPreset,
} from '../types/aviation';
import { AircraftShowcaseCanvas } from './AircraftShowcaseCanvas';
import { AirportMapPickerModal } from './AirportMapPickerModal';
import { CustomWeatherControls } from './CustomWeatherPanel';

export interface FlightLaunchConfig {
  aircraftId: AircraftId;
  liveryIndex: number;
  departureIcao: string;
  arrivalIcao: string;
  departureRunway?: string;
  arrivalRunway?: string;
  schedule: FlightSchedule;
  phase: FlightPhaseStart;
  weather: WeatherData;
}

interface FlightSetupScreenProps {
  language: AppLanguage;
  onBack: () => void;
  onOpenSettings?: () => void;
  onLaunch: (config: FlightLaunchConfig) => void;
}

const WEATHER_PRESET_ORDER: WeatherPreset[] = [
  WeatherPreset.LIVE,
  WeatherPreset.CLEAR,
  WeatherPreset.SCATTERED,
  WeatherPreset.RAIN,
  WeatherPreset.STORM,
  WeatherPreset.FOG,
  WeatherPreset.SUNSET,
  WeatherPreset.NIGHT,
  WeatherPreset.CUSTOM,
];

const PHASE_ORDER: FlightPhaseStart[] = [
  FlightPhaseStart.RUNWAY,
  FlightPhaseStart.COLD_DARK,
  FlightPhaseStart.APPROACH,
  FlightPhaseStart.CRUISE,
];

export function FlightSetupScreen({
  language,
  onBack,
  onOpenSettings,
  onLaunch,
}: FlightSetupScreenProps) {
  const t = getTranslations(language).setup;
  const [aircraftId, setAircraftId] = useState<AircraftId>(AircraftId.A320);
  const [liveryIndex, setLiveryIndex] = useState(0);
  const [routeMode, setRouteMode] = useState<'schedule' | 'custom'>('schedule');
  const [selectedScheduleId, setSelectedScheduleId] = useState<string>(FLIGHT_SCHEDULES[0].id);
  const [depIcao, setDepIcao] = useState<string>('VVTS');
  const [arrIcao, setArrIcao] = useState<string>('VVDN');
  const [depRunway, setDepRunway] = useState<string>(
    FLIGHT_SCHEDULES[0].departureRunway ?? AIRPORT_MAP[FLIGHT_SCHEDULES[0].departureIcao]?.runwayName ?? '25L',
  );
  const [arrRunway, setArrRunway] = useState<string>(
    FLIGHT_SCHEDULES[0].arrivalRunway ?? AIRPORT_MAP[FLIGHT_SCHEDULES[0].arrivalIcao]?.runwayName ?? '29L',
  );
  const [cruiseAltFt, setCruiseAltFt] = useState<number>(32000);
  const [phase, setPhase] = useState<FlightPhaseStart>(FlightPhaseStart.RUNWAY);
  const [weatherPreset, setWeatherPreset] = useState<WeatherPreset>(WeatherPreset.LIVE);
  const [weatherData, setWeatherData] = useState<WeatherData>(() =>
    getPresetWeather(WeatherPreset.SCATTERED, AIRPORTS[0], language),
  );
  const [customWeatherParams, setCustomWeatherParams] = useState<CustomWeatherParams>(() =>
    extractCustomParams(getPresetWeather(WeatherPreset.CUSTOM, AIRPORTS[0], language)),
  );
  const [loadingWeather, setLoadingWeather] = useState(false);
  const [airportMapOpen, setAirportMapOpen] = useState<'dep' | 'arr' | null>(null);

  const aircraft = AIRCRAFT_FLEET[aircraftId];

  const activeSchedule = useMemo<FlightSchedule>(() => {
    if (routeMode === 'schedule') {
      const baseSched = FLIGHT_SCHEDULES.find((s) => s.id === selectedScheduleId) ?? FLIGHT_SCHEDULES[0];
      return {
        ...baseSched,
        departureRunway: depRunway,
        arrivalRunway: arrRunway,
      };
    }
    const dep = AIRPORT_MAP[depIcao] ?? AIRPORTS[0];
    const arr = AIRPORT_MAP[arrIcao] ?? AIRPORTS[1];
    return {
      id: `CUSTOM_${dep.icao}_${arr.icao}`,
      callsign: 'AERO01',
      airline: aircraft.liveries[liveryIndex % aircraft.liveries.length].name,
      departureIcao: dep.icao,
      arrivalIcao: arr.icao,
      departureRunway: depRunway,
      arrivalRunway: arrRunway,
      recommendedAircraft: aircraftId,
      cruiseAltFt,
      waypoints: buildCustomRouteWaypoints(dep, arr, cruiseAltFt),
      description: t.customDesc(dep.city, dep.icao, arr.city, arr.icao),
    };
  }, [routeMode, selectedScheduleId, depIcao, arrIcao, depRunway, arrRunway, cruiseAltFt, aircraft, liveryIndex, aircraftId, t]);

  const depBaseAirport = AIRPORT_MAP[activeSchedule.departureIcao] ?? AIRPORTS[0];
  const arrBaseAirport = AIRPORT_MAP[activeSchedule.arrivalIcao] ?? AIRPORTS[1];
  const depAirport = useMemo(
    () => resolveAirportWithRunway(depBaseAirport, depRunway),
    [depBaseAirport, depRunway],
  );
  const arrAirport = useMemo(
    () => resolveAirportWithRunway(arrBaseAirport, arrRunway),
    [arrBaseAirport, arrRunway],
  );

  const routeDistanceNm = useMemo(() => {
    if (depAirport.icao === arrAirport.icao) return 32;
    return haversineDistanceNm(depAirport.lat, depAirport.lon, arrAirport.lat, arrAirport.lon);
  }, [depAirport, arrAirport]);

  const estMinutes = Math.max(12, Math.round((routeDistanceNm / 430) * 60 + 14));

  // Fetch real-time weather when departure airport, preset, or language changes
  useEffect(() => {
    let cancelled = false;
    if (weatherPreset === WeatherPreset.LIVE) {
      setLoadingWeather(true);
      void fetchLiveWeather(depAirport, language).then((wx) => {
        if (!cancelled) {
          setWeatherData(wx);
          setLoadingWeather(false);
        }
      });
    } else if (weatherPreset === WeatherPreset.CUSTOM) {
      setWeatherData(buildCustomWeather(customWeatherParams, depAirport, language));
      setLoadingWeather(false);
    } else {
      setWeatherData(getPresetWeather(weatherPreset, depAirport, language));
      setLoadingWeather(false);
    }
    return () => {
      cancelled = true;
    };
  }, [depAirport, weatherPreset, language, customWeatherParams]);

  const handleSelectSchedule = (sched: FlightSchedule) => {
    setSelectedScheduleId(sched.id);
    setDepIcao(sched.departureIcao);
    setArrIcao(sched.arrivalIcao);
    setDepRunway(
      sched.departureRunway ?? AIRPORT_MAP[sched.departureIcao]?.runwayName ?? '25L',
    );
    setArrRunway(
      sched.arrivalRunway ?? AIRPORT_MAP[sched.arrivalIcao]?.runwayName ?? '29L',
    );
    setCruiseAltFt(sched.cruiseAltFt);
  };

  const handleRefreshLiveWeather = () => {
    setWeatherPreset(WeatherPreset.LIVE);
    setLoadingWeather(true);
    void fetchLiveWeather(depAirport, language).then((wx) => {
      setWeatherData(wx);
      setLoadingWeather(false);
    });
  };

  const numberLocale = language === 'en' ? 'en-US' : 'vi-VN';

  return (
    <div className="flex h-full w-full flex-col bg-[#080c16] text-slate-100 overflow-hidden">
      {/* Top Bar */}
      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800/80 bg-[#0b111e] px-4 sm:px-8 py-3 shrink-0">
        <div className="flex items-center gap-3 min-w-0">
          <button
            onClick={onBack}
            className="inline-flex items-center gap-2 rounded-lg border border-slate-700/80 bg-slate-900 px-3.5 py-2 text-xs font-semibold text-slate-200 hover:bg-slate-800 transition-colors cursor-pointer shrink-0"
          >
            <ArrowLeft className="h-4 w-4" />
            <span>{t.menuBtn}</span>
          </button>
          <h1 className="font-display text-lg sm:text-xl font-bold text-white truncate">
            {t.title}
          </h1>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {onOpenSettings && (
            <button
              onClick={onOpenSettings}
              title={t.settingsTitle}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700/80 bg-slate-900 px-3 py-2 text-xs font-semibold text-slate-200 hover:bg-slate-800 transition-colors cursor-pointer"
            >
              <Settings className="h-4 w-4 text-sky-400" />
              <span className="hidden sm:inline">{t.settingsBtn}</span>
            </button>
          )}
          <button
            onClick={() =>
              onLaunch({
                aircraftId,
                liveryIndex,
                departureIcao: depAirport.icao,
                arrivalIcao: arrAirport.icao,
                departureRunway: depAirport.runwayName,
                arrivalRunway: arrAirport.runwayName,
                schedule: activeSchedule,
                phase,
                weather: weatherData,
              })
            }
            className="inline-flex items-center gap-2 rounded-lg bg-sky-500 px-5 py-2.5 text-sm font-semibold text-slate-950 hover:bg-sky-400 active:bg-sky-600 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <PlaneTakeoff className="h-4 w-4" />
            <span>{t.launchBtn}</span>
          </button>
        </div>
      </header>

      {/* Main Responsive Split Layout */}
      <div className="flex-1 overflow-y-auto custom-scroll p-4 sm:p-6 lg:p-8">
        <div className="mx-auto max-w-[1440px] grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* LEFT COLUMN: Aircraft Selection & Live 3D Hangar */}
          <section className="lg:col-span-6 flex flex-col gap-5">
            {/* Aircraft Tabs */}
            <div className="rounded-xl border border-slate-800 bg-[#0d1423] p-4 space-y-4">
              <div className="flex items-center justify-between gap-2">
                <h2 className="font-display text-base font-semibold text-white">{t.step1}</h2>
                <span className="text-xs text-slate-400 font-mono-tabular">{aircraft.variant}</span>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                {([AircraftId.A320, AircraftId.B737, AircraftId.B787, AircraftId.A321] as const).map((id) => {
                  const spec = AIRCRAFT_FLEET[id];
                  const active = aircraftId === id;
                  return (
                    <button
                      key={id}
                      onClick={() => {
                        setAircraftId(id);
                        setLiveryIndex(0);
                      }}
                      className={`rounded-lg border px-3 py-2.5 text-left transition-colors cursor-pointer ${
                        active
                          ? 'border-sky-500 bg-sky-500/15 text-white'
                          : 'border-slate-800 bg-slate-900/70 text-slate-300 hover:border-slate-600'
                      }`}
                    >
                      <div className="font-display text-sm font-bold truncate">{spec.id}</div>
                      <div className="text-[11px] text-slate-400 truncate">{spec.manufacturer}</div>
                    </button>
                  );
                })}
              </div>

              {/* Live 3D Turntable */}
              <div className="relative h-64 sm:h-72 w-full overflow-hidden rounded-lg border border-slate-800 bg-[#090e1a]">
                <AircraftShowcaseCanvas
                  aircraftId={aircraftId}
                  liveryIndex={liveryIndex}
                  interactiveOrbit
                  cameraOffset={aircraftId === AircraftId.B787 ? [42, 15, 48] : [28, 10, 32]}
                />
                <div className="pointer-events-none absolute bottom-2.5 left-3 right-3 flex items-center justify-between text-[11px] text-slate-300">
                  <span className="font-semibold text-white bg-black/50 px-2.5 py-1 rounded">
                    {aircraft.name}
                  </span>
                  <span className="bg-black/50 px-2.5 py-1 rounded text-slate-300">
                    {t.dragRotateHint}
                  </span>
                </div>
              </div>

              {/* Livery Selector */}
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-medium text-slate-400">{t.liveryLabel}</span>
                <div className="flex flex-wrap gap-1.5">
                  {aircraft.liveries.map((liv, idx) => (
                    <button
                      key={liv.id}
                      onClick={() => setLiveryIndex(idx)}
                      className={`inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1.5 text-xs font-medium transition-colors cursor-pointer ${
                        liveryIndex === idx
                          ? 'border-sky-400 bg-sky-500/15 text-white'
                          : 'border-slate-800 bg-slate-900 text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      <span className="inline-flex h-3 w-4 overflow-hidden rounded-sm border border-white/15 shrink-0">
                        <span className="h-full w-1/2" style={{ backgroundColor: liv.fuselageColor }} />
                        <span className="h-full w-1/4" style={{ backgroundColor: liv.tailColor }} />
                        <span className="h-full w-1/4" style={{ backgroundColor: liv.accentColor }} />
                      </span>
                      <span>{liv.name}</span>
                    </button>
                  ))}
                </div>
              </div>

              <p className="text-xs text-slate-400 leading-relaxed">
                {getLocalizedAircraftDesc(aircraft.id, aircraft.description, language)}
              </p>

              {/* Specs Strip */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-2 border-t border-slate-800/80 text-xs">
                <div>
                  <div className="text-slate-500">{t.dimensionsLabel}</div>
                  <div className="font-mono-tabular font-semibold text-slate-200">
                    {aircraft.lengthM.toFixed(1)}m / {aircraft.wingspanM.toFixed(1)}m
                  </div>
                </div>
                <div>
                  <div className="text-slate-500">{t.mtowLabel}</div>
                  <div className="font-mono-tabular font-semibold text-slate-200">
                    {(aircraft.maxTakeoffMassKg / 1000).toFixed(1)} {t.tonsUnit}
                  </div>
                </div>
                <div>
                  <div className="text-slate-500">{t.cruiseSpeedLabel}</div>
                  <div className="font-mono-tabular font-semibold text-slate-200">
                    Mach {aircraft.cruiseMach}
                  </div>
                </div>
                <div>
                  <div className="text-slate-500">{t.maxRangeLabel}</div>
                  <div className="font-mono-tabular font-semibold text-slate-200">
                    {aircraft.rangeKm.toLocaleString(numberLocale)} km
                  </div>
                </div>
              </div>
            </div>

            {/* Flight Phase Start Selector */}
            <div className="rounded-xl border border-slate-800 bg-[#0d1423] p-4 space-y-3">
              <h2 className="font-display text-base font-semibold text-white">
                {t.step2}
              </h2>
              <div className="grid grid-cols-2 gap-2">
                {PHASE_ORDER.map((id) => {
                  const opt = t.phases[id];
                  return (
                    <button
                      key={id}
                      onClick={() => setPhase(id)}
                      className={`rounded-lg border p-3 text-left transition-colors cursor-pointer ${
                        phase === id
                          ? 'border-sky-500 bg-sky-500/15 text-white'
                          : 'border-slate-800 bg-slate-900/60 text-slate-300 hover:border-slate-600'
                      }`}
                    >
                      <div className="text-xs font-semibold">{opt.label}</div>
                      <div className="text-[11px] text-slate-400 mt-0.5">{opt.desc}</div>
                    </button>
                  );
                })}
              </div>
            </div>
          </section>

          {/* RIGHT COLUMN: Airport, Flight Schedule & Real-Time Weather */}
          <section className="lg:col-span-6 flex flex-col gap-5">
            {/* Route & Flight Plan */}
            <div className="rounded-xl border border-slate-800 bg-[#0d1423] p-4 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="font-display text-base font-semibold text-white">
                  {t.step3}
                </h2>
                <div className="flex rounded-lg bg-slate-900 p-1 border border-slate-800">
                  <button
                    onClick={() => setRouteMode('schedule')}
                    className={`rounded-md px-3 py-1 text-xs font-semibold cursor-pointer ${
                      routeMode === 'schedule'
                        ? 'bg-sky-500 text-slate-950'
                        : 'text-slate-300 hover:text-white'
                    }`}
                  >
                    {t.presetMode}
                  </button>
                  <button
                    onClick={() => {
                      setRouteMode('custom');
                      const nextDep = AIRPORT_MAP[depIcao] ?? AIRPORTS[0];
                      const nextArr = AIRPORT_MAP[arrIcao] ?? AIRPORTS[1];
                      if (!nextDep.runways.some((r) => r.id === depRunway)) {
                        setDepRunway(nextDep.runwayName);
                      }
                      if (!nextArr.runways.some((r) => r.id === arrRunway)) {
                        setArrRunway(nextArr.runwayName);
                      }
                    }}
                    className={`rounded-md px-3 py-1 text-xs font-semibold cursor-pointer ${
                      routeMode === 'custom'
                        ? 'bg-sky-500 text-slate-950'
                        : 'text-slate-300 hover:text-white'
                    }`}
                  >
                    {t.customMode}
                  </button>
                </div>
              </div>

              {routeMode === 'schedule' ? (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 max-h-60 overflow-y-auto custom-scroll pr-1">
                  {FLIGHT_SCHEDULES.map((sched) => {
                    const active = selectedScheduleId === sched.id;
                    const dAp = AIRPORT_MAP[sched.departureIcao];
                    const aAp = AIRPORT_MAP[sched.arrivalIcao];
                    return (
                      <button
                        key={sched.id}
                        onClick={() => handleSelectSchedule(sched)}
                        className={`rounded-lg border p-3 text-left transition-colors cursor-pointer ${
                          active
                            ? 'border-sky-500 bg-sky-500/15'
                            : 'border-slate-800 bg-slate-900/60 hover:border-slate-600'
                        }`}
                      >
                        <div className="flex items-center justify-between text-xs font-mono-tabular">
                          <span className="font-bold text-sky-400">{sched.callsign}</span>
                          <span className="text-slate-400">{sched.recommendedAircraft}</span>
                        </div>
                        <div className="mt-1 font-display text-sm font-semibold text-white">
                          {dAp?.icao} ({dAp?.iata}) → {aAp?.icao} ({aAp?.iata})
                        </div>
                        <div className="mt-0.5 text-[11px] text-slate-400 line-clamp-2">
                          {getLocalizedScheduleDesc(sched.id, sched.description, language)}
                        </div>
                      </button>
                    );
                  })}
                </div>
              ) : (
                <div className="space-y-3">
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div className="space-y-1.5">
                      <label className="text-xs text-slate-400 flex items-center justify-between gap-1">
                        <span className="flex items-center gap-1">
                          <MapPin className="h-3.5 w-3.5 text-sky-400" />
                          <span>{t.depAirportLabel}</span>
                        </span>
                      </label>
                      <select
                        value={depIcao}
                        onChange={(e) => {
                          const nextIcao = e.target.value;
                          setDepIcao(nextIcao);
                          const ap = AIRPORT_MAP[nextIcao];
                          if (ap) setDepRunway(ap.runwayName);
                        }}
                        className="w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-white focus:border-sky-500 focus:outline-none"
                      >
                        {AIRPORTS.map((ap) => (
                          <option key={ap.icao} value={ap.icao}>
                            {ap.icao} · {ap.city} ({ap.iata})
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="space-y-1.5">
                      <label className="text-xs text-slate-400 flex items-center justify-between gap-1">
                        <span className="flex items-center gap-1">
                          <Navigation className="h-3.5 w-3.5 text-emerald-400" />
                          <span>{t.arrAirportLabel}</span>
                        </span>
                      </label>
                      <select
                        value={arrIcao}
                        onChange={(e) => {
                          const nextIcao = e.target.value;
                          setArrIcao(nextIcao);
                          const ap = AIRPORT_MAP[nextIcao];
                          if (ap) setArrRunway(ap.runwayName);
                        }}
                        className="w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-white focus:border-sky-500 focus:outline-none"
                      >
                        {AIRPORTS.map((ap) => (
                          <option key={ap.icao} value={ap.icao}>
                            {ap.icao} · {ap.city} ({ap.iata})
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="space-y-1.5">
                      <label className="text-xs text-slate-400 flex items-center gap-1">
                        <Compass className="h-3.5 w-3.5 text-amber-400" />
                        <span>{t.cruiseAltLabel}</span>
                      </label>
                      <select
                        value={cruiseAltFt}
                        onChange={(e) => setCruiseAltFt(Number(e.target.value))}
                        className="w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-white focus:border-sky-500 focus:outline-none font-mono-tabular"
                      >
                        {[8000, 14000, 24000, 32000, 36000].map((alt) => (
                          <option key={alt} value={alt}>
                            FL{Math.round(alt / 100)} ({alt.toLocaleString(numberLocale)} ft)
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-800 bg-slate-950/60 px-3.5 py-2.5">
                    <span className="text-xs text-slate-400">{t.openAirportMapHint}</span>
                    <button
                      type="button"
                      onClick={() => setAirportMapOpen('dep')}
                      className="inline-flex items-center gap-2 rounded-lg border border-sky-500/60 bg-sky-500/15 px-3.5 py-2 text-xs font-semibold text-sky-300 hover:bg-sky-500/25 hover:text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      <MapIcon className="h-4 w-4" />
                      <span>{t.openAirportMapBtn}</span>
                    </button>
                  </div>
                </div>
              )}

              {/* Flight Plan Waypoints & Summary */}
              <div className="rounded-lg border border-slate-800/80 bg-slate-900/50 p-3.5 space-y-3">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                  <div className="space-y-1">
                    <div className="flex items-center justify-between text-slate-500">
                      <span>{t.depRunwayLabel} ({depAirport.icao})</span>
                      <span className="text-[11px] text-slate-400">{t.runwaysCount(depBaseAirport.runways.length)}</span>
                    </div>
                    <select
                      value={depAirport.runwayName}
                      onChange={(e) => setDepRunway(e.target.value)}
                      className="w-full rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 font-mono-tabular text-xs font-semibold text-sky-300 focus:border-sky-500 focus:outline-none cursor-pointer"
                    >
                      {depBaseAirport.runways.map((rwy) => (
                        <option key={rwy.id} value={rwy.id}>
                          RWY {rwy.id} · {String(Math.round(rwy.headingDeg)).padStart(3, '0')}° · {rwy.lengthM}×{rwy.widthM}m
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="space-y-1">
                    <div className="flex items-center justify-between text-slate-500">
                      <span>{t.arrRunwayLabel} ({arrAirport.icao})</span>
                      <span className="text-[11px] text-slate-400">{t.runwaysCount(arrBaseAirport.runways.length)}</span>
                    </div>
                    <select
                      value={arrAirport.runwayName}
                      onChange={(e) => setArrRunway(e.target.value)}
                      className="w-full rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 font-mono-tabular text-xs font-semibold text-emerald-300 focus:border-emerald-500 focus:outline-none cursor-pointer"
                    >
                      {arrBaseAirport.runways.map((rwy) => (
                        <option key={rwy.id} value={rwy.id}>
                          RWY {rwy.id} · {String(Math.round(rwy.headingDeg)).padStart(3, '0')}° · {rwy.lengthM}m · ILS {rwy.ilsFreq}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-3 text-xs pt-1 border-t border-slate-800/60">
                  <div>
                    <div className="text-slate-500">{t.distTimeLabel}</div>
                    <div className="font-mono-tabular font-semibold text-sky-400">
                      {Math.round(routeDistanceNm)} NM · ~{estMinutes} {t.minUnit}
                    </div>
                  </div>
                  <div>
                    <div className="text-slate-500">{t.realCoordsLabel}</div>
                    <div className="font-mono-tabular text-slate-300">
                      {depAirport.lat.toFixed(2)}°, {depAirport.lon.toFixed(2)}°
                    </div>
                  </div>
                </div>

                {/* Waypoints strip */}
                <div className="flex flex-wrap items-center gap-1.5 pt-2 border-t border-slate-800/80 text-[11px] font-mono-tabular">
                  {activeSchedule.waypoints.map((wp, i) => (
                    <span key={`${wp.ident}_${i}`} className="inline-flex items-center gap-1.5">
                      <span
                        className={
                          i === 0
                            ? 'text-sky-400 font-semibold'
                            : i === activeSchedule.waypoints.length - 1
                              ? 'text-emerald-400 font-semibold'
                              : 'text-slate-300'
                        }
                      >
                        {wp.ident}
                      </span>
                      {i < activeSchedule.waypoints.length - 1 && (
                        <span className="text-slate-600">→</span>
                      )}
                    </span>
                  ))}
                </div>
              </div>
            </div>

            {/* Real-Time Weather Integration Panel */}
            <div className="rounded-xl border border-slate-800 bg-[#0d1423] p-4 space-y-4">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <CloudRain className="h-4 w-4 text-sky-400" />
                  <h2 className="font-display text-base font-semibold text-white">
                    {t.step4}
                  </h2>
                </div>
                <button
                  onClick={handleRefreshLiveWeather}
                  className="inline-flex items-center gap-1.5 rounded-md border border-slate-700 bg-slate-900 px-2.5 py-1 text-xs font-medium text-slate-200 hover:bg-slate-800 cursor-pointer"
                >
                  <RefreshCw className={`h-3.5 w-3.5 ${loadingWeather ? 'animate-spin' : ''}`} />
                  <span>{t.refreshMetar}</span>
                </button>
              </div>

              <div className="flex flex-wrap gap-1.5">
                {WEATHER_PRESET_ORDER.map((id) => (
                  <button
                    key={id}
                    onClick={() => {
                      if (id === WeatherPreset.CUSTOM && weatherPreset !== WeatherPreset.CUSTOM) {
                        setCustomWeatherParams(extractCustomParams(weatherData));
                      }
                      setWeatherPreset(id);
                    }}
                    className={`rounded-md border px-2.5 py-1.5 text-xs font-medium transition-colors cursor-pointer ${
                      weatherPreset === id
                        ? 'border-sky-500 bg-sky-500/20 text-white'
                        : 'border-slate-800 bg-slate-900 text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    {t.weatherPresets[id]}
                  </button>
                ))}
              </div>

              {weatherPreset === WeatherPreset.CUSTOM && (
                <div className="rounded-lg border border-sky-500/30 bg-slate-950/55 p-3.5">
                  <CustomWeatherControls
                    params={customWeatherParams}
                    runwayHeadingDeg={depAirport.runwayHeadingDeg}
                    language={language}
                    onChange={setCustomWeatherParams}
                    compact
                  />
                </div>
              )}

              <div className="rounded-lg border border-slate-800 bg-slate-950/70 p-3.5 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <span className="font-semibold text-sky-400">{weatherData.stationLabel}</span>
                  <span className="text-slate-300">{weatherData.conditionText}</span>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs font-mono-tabular">
                  <div className="flex items-center gap-1.5">
                    <Wind className="h-3.5 w-3.5 text-slate-400 shrink-0" />
                    <div>
                      <div className="text-[10px] text-slate-500">{t.windLabel}</div>
                      <div className="text-white">
                        {String(Math.round(weatherData.windDirectionDeg)).padStart(3, '0')}° /{' '}
                        {Math.round(weatherData.windSpeedKts)} kt
                      </div>
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <Sun className="h-3.5 w-3.5 text-slate-400 shrink-0" />
                    <div>
                      <div className="text-[10px] text-slate-500">{t.tempQnhLabel}</div>
                      <div className="text-white">
                        {Math.round(weatherData.temperatureC)}°C · {Math.round(weatherData.pressureHpa)}
                      </div>
                    </div>
                  </div>
                  <div>
                    <div className="text-[10px] text-slate-500">{t.visLabel}</div>
                    <div className="text-white">{weatherData.visibilityKm.toFixed(1)} km</div>
                  </div>
                  <div>
                    <div className="text-[10px] text-slate-500">{t.cloudRainLabel}</div>
                    <div className="text-white">
                      {Math.round(weatherData.cloudCoverPct)}% · {weatherData.precipitationMm.toFixed(1)}mm
                    </div>
                  </div>
                </div>

                <div className="rounded bg-slate-900/90 px-2.5 py-1.5 font-mono-tabular text-[11px] text-emerald-400 overflow-x-auto whitespace-nowrap">
                  METAR {weatherData.metarRaw}
                </div>
              </div>
            </div>
          </section>
        </div>
      </div>
      {/* Interactive Airport Route Selection Map Modal */}
      {airportMapOpen && (
        <AirportMapPickerModal
          depIcao={depIcao}
          arrIcao={arrIcao}
          depRunway={depAirport.runwayName}
          arrRunway={arrAirport.runwayName}
          initialTarget={airportMapOpen}
          language={language}
          onApply={(nextDep, nextArr, nextDepRwy, nextArrRwy) => {
            setDepIcao(nextDep);
            setArrIcao(nextArr);
            setDepRunway(nextDepRwy);
            setArrRunway(nextArrRwy);
            setAirportMapOpen(null);
          }}
          onClose={() => setAirportMapOpen(null)}
        />
      )}
    </div>
  );
}
