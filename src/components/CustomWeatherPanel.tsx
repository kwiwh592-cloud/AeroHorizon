import {
  Cloud,
  CloudLightning,
  CloudRain,
  Compass,
  Eye,
  Gauge,
  RotateCcw,
  Sun,
  Thermometer,
  Waves,
  Wind,
  X,
} from 'lucide-react';
import type { ReactNode } from 'react';
import { getTranslations } from '../i18n/translations';
import { CustomWeatherParams } from '../services/weatherService';
import { AppLanguage } from '../types/aviation';

interface CustomWeatherControlsProps {
  params: CustomWeatherParams;
  runwayHeadingDeg: number;
  language: AppLanguage;
  onChange: (next: CustomWeatherParams) => void;
  compact?: boolean;
}

function formatHoursToClock(hours: number): string {
  const clamped = ((hours % 24) + 24) % 24;
  let hh = Math.floor(clamped);
  let mm = Math.round((clamped - hh) * 60);
  if (mm >= 60) {
    mm = 0;
    hh = (hh + 1) % 24;
  }
  return `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
}

export function CustomWeatherControls({
  params,
  runwayHeadingDeg,
  language,
  onChange,
  compact = false,
}: CustomWeatherControlsProps) {
  const t = getTranslations(language).customWeather;

  const updateField = <K extends keyof CustomWeatherParams>(
    key: K,
    value: CustomWeatherParams[K],
  ) => {
    onChange({ ...params, [key]: value });
  };

  const applyTemplate = (template: 'clear' | 'crosswind' | 'fog' | 'storm' | 'sunset' | 'night') => {
    const rwy = Math.round(((runwayHeadingDeg % 360) + 360) % 360);
    switch (template) {
      case 'clear':
        onChange({
          timeOfDayHours: 10.5,
          windSpeedKts: 6,
          windDirectionDeg: (rwy + 15) % 360,
          cloudCoverPct: 12,
          precipitationMm: 0,
          visibilityKm: 35,
          turbulencePct: 5,
          temperatureC: 27,
          pressureHpa: 1015,
          thunderstorm: false,
        });
        break;
      case 'crosswind':
        onChange({
          timeOfDayHours: 14.5,
          windSpeedKts: 25,
          windDirectionDeg: (rwy + 85) % 360,
          cloudCoverPct: 48,
          precipitationMm: 0,
          visibilityKm: 20,
          turbulencePct: 42,
          temperatureC: 24,
          pressureHpa: 1009,
          thunderstorm: false,
        });
        break;
      case 'fog':
        onChange({
          timeOfDayHours: 6.5,
          windSpeedKts: 4,
          windDirectionDeg: rwy,
          cloudCoverPct: 92,
          precipitationMm: 0,
          visibilityKm: 0.7,
          turbulencePct: 8,
          temperatureC: 15,
          pressureHpa: 1020,
          thunderstorm: false,
        });
        break;
      case 'storm':
        onChange({
          timeOfDayHours: 16.5,
          windSpeedKts: 32,
          windDirectionDeg: (rwy + 45) % 360,
          cloudCoverPct: 98,
          precipitationMm: 16,
          visibilityKm: 2.8,
          turbulencePct: 85,
          temperatureC: 22,
          pressureHpa: 996,
          thunderstorm: true,
        });
        break;
      case 'sunset':
        onChange({
          timeOfDayHours: 17.85,
          windSpeedKts: 9,
          windDirectionDeg: (rwy + 15) % 360,
          cloudCoverPct: 38,
          precipitationMm: 0,
          visibilityKm: 28,
          turbulencePct: 12,
          temperatureC: 24,
          pressureHpa: 1014,
          thunderstorm: false,
        });
        break;
      case 'night':
        onChange({
          timeOfDayHours: 22.0,
          windSpeedKts: 7,
          windDirectionDeg: rwy,
          cloudCoverPct: 20,
          precipitationMm: 0,
          visibilityKm: 32,
          turbulencePct: 6,
          temperatureC: 19,
          pressureHpa: 1016,
          thunderstorm: false,
        });
        break;
    }
  };

  const toggleThunderstorm = () => {
    const nextStorm = !params.thunderstorm;
    onChange({
      ...params,
      thunderstorm: nextStorm,
      cloudCoverPct: nextStorm ? Math.max(88, params.cloudCoverPct) : params.cloudCoverPct,
      precipitationMm: nextStorm ? Math.max(8.0, params.precipitationMm) : params.precipitationMm,
      turbulencePct: nextStorm ? Math.max(65, params.turbulencePct) : params.turbulencePct,
    });
  };

  const timePhaseLabel =
    params.timeOfDayHours >= 5.2 && params.timeOfDayHours < 7.5
      ? t.timePhaseDawn
      : params.timeOfDayHours >= 7.5 && params.timeOfDayHours < 16.5
        ? t.timePhaseDay
        : params.timeOfDayHours >= 16.5 && params.timeOfDayHours <= 19.2
          ? t.timePhaseDusk
          : t.timePhaseNight;

  return (
    <div className="space-y-4">
      {/* Quick Templates */}
      <div className="flex flex-wrap items-center gap-1.5">
        <span className="text-[11px] font-medium text-slate-400 mr-1">{t.quickFillLabel}:</span>
        {(
          [
            ['clear', t.quickClear],
            ['crosswind', t.quickCrosswind],
            ['fog', t.quickCat3Fog],
            ['storm', t.quickStorm],
            ['sunset', t.quickSunset],
            ['night', t.quickNight],
          ] as const
        ).map(([key, label]) => (
          <button
            key={key}
            type="button"
            onClick={() => applyTemplate(key)}
            className="rounded-md border border-slate-700/80 bg-slate-900 px-2.5 py-1 text-[11px] font-medium text-slate-300 hover:border-sky-500/60 hover:text-white transition-colors whitespace-nowrap cursor-pointer"
          >
            {label}
          </button>
        ))}
      </div>

      {/* Sliders Grid */}
      <div className={`grid grid-cols-1 sm:grid-cols-2 ${compact ? 'gap-3' : 'gap-3.5'}`}>
        {/* Time of Day */}
        <SliderRow
          icon={<Sun className="h-3.5 w-3.5 text-amber-400" />}
          label={t.timeOfDay}
          valueText={`${formatHoursToClock(params.timeOfDayHours)} · ${timePhaseLabel}`}
          min={0}
          max={23.75}
          step={0.25}
          value={params.timeOfDayHours}
          onChange={(v) => updateField('timeOfDayHours', v)}
        />

        {/* Visibility */}
        <SliderRow
          icon={<Eye className="h-3.5 w-3.5 text-cyan-400" />}
          label={t.visibility}
          valueText={`${params.visibilityKm.toFixed(1)} km`}
          min={0.4}
          max={40}
          step={0.2}
          value={params.visibilityKm}
          onChange={(v) => updateField('visibilityKm', v)}
        />

        {/* Cloud Cover */}
        <SliderRow
          icon={<Cloud className="h-3.5 w-3.5 text-slate-300" />}
          label={t.cloudCover}
          valueText={`${Math.round(params.cloudCoverPct)}%`}
          min={0}
          max={100}
          step={1}
          value={params.cloudCoverPct}
          onChange={(v) => updateField('cloudCoverPct', v)}
        />

        {/* Precipitation */}
        <SliderRow
          icon={<CloudRain className="h-3.5 w-3.5 text-sky-400" />}
          label={t.precipitation}
          valueText={`${params.precipitationMm.toFixed(1)} mm/h`}
          min={0}
          max={20}
          step={0.5}
          value={params.precipitationMm}
          onChange={(v) => updateField('precipitationMm', v)}
        />

        {/* Wind Speed */}
        <SliderRow
          icon={<Wind className="h-3.5 w-3.5 text-emerald-400" />}
          label={t.windSpeed}
          valueText={`${Math.round(params.windSpeedKts)} kt`}
          min={0}
          max={60}
          step={1}
          value={params.windSpeedKts}
          onChange={(v) => updateField('windSpeedKts', v)}
        />

        {/* Wind Direction with runway relative quick-align */}
        <div className="rounded-lg border border-slate-800 bg-slate-900/70 p-2.5 space-y-1.5">
          <div className="flex items-center justify-between gap-2 text-xs">
            <span className="flex items-center gap-1.5 text-slate-300 font-medium truncate">
              <Compass className="h-3.5 w-3.5 text-emerald-400 shrink-0" />
              <span>{t.windDir}</span>
            </span>
            <span className="font-mono-tabular font-semibold text-white shrink-0">
              {String(Math.round(params.windDirectionDeg) % 360 || 360).padStart(3, '0')}°
            </span>
          </div>
          <input
            type="range"
            min={0}
            max={355}
            step={5}
            value={params.windDirectionDeg}
            onChange={(e) => updateField('windDirectionDeg', Number(e.target.value))}
            className="w-full accent-sky-500 cursor-pointer"
          />
          <div className="flex items-center gap-1.5 pt-0.5">
            <button
              type="button"
              onClick={() =>
                updateField('windDirectionDeg', ((Math.round(runwayHeadingDeg) % 360) + 360) % 360)
              }
              className="rounded border border-slate-700 bg-slate-950/70 px-2 py-0.5 text-[10px] font-medium text-slate-300 hover:border-sky-500/60 hover:text-white whitespace-nowrap cursor-pointer"
            >
              {t.alignHeadwind}
            </button>
            <button
              type="button"
              onClick={() =>
                updateField(
                  'windDirectionDeg',
                  ((Math.round(runwayHeadingDeg + 90) % 360) + 360) % 360,
                )
              }
              className="rounded border border-slate-700 bg-slate-950/70 px-2 py-0.5 text-[10px] font-medium text-slate-300 hover:border-sky-500/60 hover:text-white whitespace-nowrap cursor-pointer"
            >
              {t.setCrosswind}
            </button>
          </div>
        </div>

        {/* Turbulence */}
        <SliderRow
          icon={<Waves className="h-3.5 w-3.5 text-amber-400" />}
          label={t.turbulence}
          valueText={`${Math.round(params.turbulencePct)}%`}
          min={0}
          max={100}
          step={1}
          value={params.turbulencePct}
          onChange={(v) => updateField('turbulencePct', v)}
        />

        {/* Temperature OAT */}
        <SliderRow
          icon={<Thermometer className="h-3.5 w-3.5 text-rose-400" />}
          label={t.temperature}
          valueText={`${Math.round(params.temperatureC)}°C`}
          min={-20}
          max={45}
          step={1}
          value={params.temperatureC}
          onChange={(v) => updateField('temperatureC', v)}
        />

        {/* Pressure QNH */}
        <SliderRow
          icon={<Gauge className="h-3.5 w-3.5 text-sky-400" />}
          label={t.pressureQnh}
          valueText={`${Math.round(params.pressureHpa)} hPa`}
          min={975}
          max={1040}
          step={1}
          value={params.pressureHpa}
          onChange={(v) => updateField('pressureHpa', v)}
        />

        {/* Lightning & Thunderstorm Toggle */}
        <div className="rounded-lg border border-slate-800 bg-slate-900/70 p-2.5 flex items-center justify-between gap-3">
          <span className="flex items-center gap-1.5 text-xs text-slate-300 font-medium">
            <CloudLightning
              className={`h-4 w-4 shrink-0 ${
                params.thunderstorm ? 'text-amber-400' : 'text-slate-500'
              }`}
            />
            <span>{t.thunderstorm}</span>
          </span>
          <button
            type="button"
            onClick={toggleThunderstorm}
            className={`rounded-md border px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              params.thunderstorm
                ? 'border-amber-500 bg-amber-500/20 text-amber-300'
                : 'border-slate-700 bg-slate-950/70 text-slate-300 hover:border-slate-500'
            }`}
          >
            {params.thunderstorm ? t.thunderstormOn : t.thunderstormOff}
          </button>
        </div>
      </div>
    </div>
  );
}

function SliderRow({
  icon,
  label,
  valueText,
  min,
  max,
  step,
  value,
  onChange,
}: {
  icon: ReactNode;
  label: string;
  valueText: string;
  min: number;
  max: number;
  step: number;
  value: number;
  onChange: (value: number) => void;
}) {
  return (
    <div className="rounded-lg border border-slate-800 bg-slate-900/70 p-2.5 space-y-1.5">
      <div className="flex items-center justify-between gap-2 text-xs">
        <span className="flex items-center gap-1.5 text-slate-300 font-medium truncate">
          <span className="shrink-0">{icon}</span>
          <span className="truncate">{label}</span>
        </span>
        <span className="font-mono-tabular font-semibold text-white shrink-0">{valueText}</span>
      </div>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        className="w-full accent-sky-500 cursor-pointer"
      />
    </div>
  );
}

interface CustomWeatherModalProps {
  params: CustomWeatherParams;
  metarRaw: string;
  conditionText: string;
  runwayHeadingDeg: number;
  language: AppLanguage;
  onChange: (next: CustomWeatherParams) => void;
  onReset: () => void;
  onClose: () => void;
}

export function CustomWeatherModal({
  params,
  metarRaw,
  conditionText,
  runwayHeadingDeg,
  language,
  onChange,
  onReset,
  onClose,
}: CustomWeatherModalProps) {
  const t = getTranslations(language).customWeather;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-3 sm:p-5"
      onPointerDown={(e) => {
        e.stopPropagation();
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        className="w-full max-w-3xl max-h-[92vh] flex flex-col rounded-xl border border-slate-700/90 bg-[#0b111e] text-slate-100 overflow-hidden shadow-2xl"
        onPointerDown={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <header className="flex items-center justify-between gap-3 border-b border-slate-800 px-4 sm:px-5 py-3.5 shrink-0">
          <div className="min-w-0">
            <h2 className="font-display text-base sm:text-lg font-bold text-white truncate">
              {t.modalTitle}
            </h2>
            <p className="text-xs text-slate-400 truncate">{t.subtitle}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={t.closeAria}
            className="flex h-8 w-8 items-center justify-center rounded-lg border border-slate-700 bg-slate-900 text-slate-300 hover:bg-slate-800 hover:text-white shrink-0 cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </header>

        {/* Scrollable Controls */}
        <div className="flex-1 overflow-y-auto custom-scroll p-4 sm:p-5 space-y-4">
          <CustomWeatherControls
            params={params}
            runwayHeadingDeg={runwayHeadingDeg}
            language={language}
            onChange={onChange}
          />

          {/* Live METAR Strip */}
          <div className="rounded-lg border border-slate-800 bg-slate-950/80 p-3 space-y-1.5">
            <div className="text-xs font-medium text-sky-400">{conditionText}</div>
            <div className="font-mono-tabular text-[11px] text-emerald-400 overflow-x-auto whitespace-nowrap">
              METAR {metarRaw}
            </div>
          </div>
        </div>

        {/* Footer */}
        <footer className="flex items-center justify-between gap-3 border-t border-slate-800 bg-[#080d17] px-4 sm:px-5 py-3 shrink-0">
          <button
            type="button"
            onClick={onReset}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-900 px-3.5 py-2 text-xs font-semibold text-slate-200 hover:bg-slate-800 whitespace-nowrap cursor-pointer"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            <span>{t.resetBtn}</span>
          </button>

          <button
            type="button"
            onClick={onClose}
            className="inline-flex items-center gap-2 rounded-lg bg-sky-500 px-4 py-2 text-xs font-semibold text-slate-950 hover:bg-sky-400 whitespace-nowrap cursor-pointer"
          >
            <span>{t.applyCloseBtn}</span>
          </button>
        </footer>
      </div>
    </div>
  );
}
