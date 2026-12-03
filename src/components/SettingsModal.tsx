import { Languages, Scaling, Volume2, X } from 'lucide-react';
import { getTranslations } from '../i18n/translations';
import { SimulatorSettings } from '../types/aviation';

interface SettingsModalProps {
  settings: SimulatorSettings;
  onChange: (next: SimulatorSettings) => void;
  onClose: () => void;
}

export function SettingsModal({ settings, onChange, onClose }: SettingsModalProps) {
  const t = getTranslations(settings.language).settings;

  const update = <K extends keyof SimulatorSettings>(key: K, val: SimulatorSettings[K]) => {
    onChange({ ...settings, [key]: val });
  };

  const uiScalePresets = [
    { label: t.uiScalePresets.small, value: 0.8 },
    { label: t.uiScalePresets.default, value: 1.0 },
    { label: t.uiScalePresets.large, value: 1.15 },
    { label: t.uiScalePresets.xlarge, value: 1.3 },
  ];

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4">
      <div className="w-full max-w-xl rounded-xl border border-slate-800 bg-[#0d1422] shadow-2xl overflow-hidden flex flex-col max-h-[90vh]">
        <div className="flex items-center justify-between border-b border-slate-800 px-6 py-4">
          <h2 className="font-display text-xl font-bold text-white">{t.title}</h2>
          <button
            onClick={onClose}
            aria-label={t.closeAria}
            className="flex h-10 w-10 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-800 hover:text-white transition-colors cursor-pointer"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="custom-scroll overflow-y-auto p-6 space-y-6">
          {/* Language */}
          <div className="space-y-2">
            <div className="flex items-center gap-2">
              <Languages className="h-4 w-4 text-sky-400" />
              <label className="text-sm font-semibold text-slate-200">{t.languageTitle}</label>
            </div>
            <div className="grid grid-cols-2 gap-2 rounded-lg bg-slate-900 p-1 border border-slate-800">
              <button
                onClick={() => update('language', 'vi')}
                className={`rounded-md py-2 px-3 text-xs font-semibold transition-colors cursor-pointer ${
                  settings.language === 'vi'
                    ? 'bg-sky-500 text-slate-950'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                Tiếng Việt
              </button>
              <button
                onClick={() => update('language', 'en')}
                className={`rounded-md py-2 px-3 text-xs font-semibold transition-colors cursor-pointer ${
                  settings.language === 'en'
                    ? 'bg-sky-500 text-slate-950'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                English
              </button>
            </div>
            <p className="text-xs text-slate-400">{t.languageDesc}</p>
          </div>

          {/* UI Size / Scaling */}
          <div className="space-y-3 pt-2 border-t border-slate-800/80">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Scaling className="h-4 w-4 text-sky-400" />
                <label className="text-sm font-semibold text-slate-200">{t.uiScaleTitle}</label>
              </div>
              <span className="font-mono-tabular text-xs font-semibold text-sky-400">
                {Math.round(settings.uiScale * 100)}%
              </span>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 rounded-lg bg-slate-900 p-1 border border-slate-800">
              {uiScalePresets.map((preset) => {
                const active = Math.abs(settings.uiScale - preset.value) < 0.025;
                return (
                  <button
                    key={preset.value}
                    onClick={() => update('uiScale', preset.value)}
                    className={`rounded-md py-1.5 px-2 text-xs font-semibold transition-colors cursor-pointer ${
                      active
                        ? 'bg-sky-500 text-slate-950'
                        : 'text-slate-300 hover:text-white'
                    }`}
                  >
                    {preset.label} ({Math.round(preset.value * 100)}%)
                  </button>
                );
              })}
            </div>

            <div className="space-y-1">
              <input
                type="range"
                min={0.75}
                max={1.3}
                step={0.05}
                value={Math.min(1.3, settings.uiScale)}
                onChange={(e) => update('uiScale', Number(e.target.value))}
                aria-label={t.uiScaleTitle}
                className="w-full accent-sky-500 cursor-pointer"
              />
              <p className="text-xs text-slate-400">{t.uiScaleDesc}</p>
            </div>
          </div>

          {/* Units */}
          <div className="space-y-2 pt-2 border-t border-slate-800/80">
            <label className="text-sm font-semibold text-slate-200">{t.unitsTitle}</label>
            <div className="grid grid-cols-2 gap-2 rounded-lg bg-slate-900 p-1 border border-slate-800">
              <button
                onClick={() => update('units', 'aviation')}
                className={`rounded-md py-2 px-3 text-xs font-semibold transition-colors cursor-pointer ${
                  settings.units === 'aviation'
                    ? 'bg-sky-500 text-slate-950'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                {t.unitsAviation}
              </button>
              <button
                onClick={() => update('units', 'metric')}
                className={`rounded-md py-2 px-3 text-xs font-semibold transition-colors cursor-pointer ${
                  settings.units === 'metric'
                    ? 'bg-sky-500 text-slate-950'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                {t.unitsMetric}
              </button>
            </div>
          </div>

          {/* Graphics & Map */}
          <div className="space-y-4 pt-2 border-t border-slate-800/80">
            <h3 className="text-sm font-semibold text-slate-200">{t.graphicsTitle}</h3>

            <div className="flex items-center justify-between gap-4">
              <div>
                <p className="text-sm text-slate-200">{t.satelliteLabel}</p>
                <p className="text-xs text-slate-400">{t.satelliteDesc}</p>
              </div>
              <button
                onClick={() => update('terrainTilesEnabled', !settings.terrainTilesEnabled)}
                className={`px-4 py-2 rounded-lg text-xs font-semibold transition-colors cursor-pointer min-w-[76px] ${
                  settings.terrainTilesEnabled
                    ? 'bg-sky-500 text-slate-950'
                    : 'bg-slate-800 text-slate-300'
                }`}
              >
                {settings.terrainTilesEnabled ? t.on : t.off}
              </button>
            </div>

            <div className="flex items-center justify-between gap-4">
              <div>
                <p className="text-sm text-slate-200">{t.cloudLabel}</p>
                <p className="text-xs text-slate-400">{t.cloudDesc}</p>
              </div>
              <div className="flex gap-1.5 rounded-lg bg-slate-900 p-1 border border-slate-800">
                {(['high', 'low'] as const).map((lvl) => (
                  <button
                    key={lvl}
                    onClick={() => update('cloudDensity', lvl)}
                    className={`rounded-md px-3 py-1.5 text-xs font-semibold cursor-pointer ${
                      settings.cloudDensity === lvl
                        ? 'bg-sky-500 text-slate-950'
                        : 'text-slate-300 hover:text-white'
                    }`}
                  >
                    {lvl === 'high' ? t.high : t.low}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Audio */}
          <div className="space-y-4 pt-2 border-t border-slate-800/80">
            <div className="flex items-center gap-2">
              <Volume2 className="h-4 w-4 text-sky-400" />
              <h3 className="text-sm font-semibold text-slate-200">{t.audioTitle}</h3>
            </div>

            <div className="space-y-3">
              <div className="space-y-1">
                <div className="flex justify-between text-xs text-slate-300">
                  <span>{t.masterVol}</span>
                  <span className="font-mono-tabular">{Math.round(settings.masterVolume * 100)}%</span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.05}
                  value={settings.masterVolume}
                  onChange={(e) => update('masterVolume', Number(e.target.value))}
                  className="w-full accent-sky-500"
                />
              </div>

              <div className="space-y-1">
                <div className="flex justify-between text-xs text-slate-300">
                  <span>{t.engineVol}</span>
                  <span className="font-mono-tabular">{Math.round(settings.engineVolume * 100)}%</span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.05}
                  value={settings.engineVolume}
                  onChange={(e) => update('engineVolume', Number(e.target.value))}
                  className="w-full accent-sky-500"
                />
              </div>

              <div className="space-y-1">
                <div className="flex justify-between text-xs text-slate-300">
                  <span>{t.alertsVol}</span>
                  <span className="font-mono-tabular">{Math.round(settings.alertsVolume * 100)}%</span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.05}
                  value={settings.alertsVolume}
                  onChange={(e) => update('alertsVolume', Number(e.target.value))}
                  className="w-full accent-sky-500"
                />
              </div>
            </div>
          </div>

          {/* Controls */}
          <div className="space-y-4 pt-2 border-t border-slate-800/80">
            <h3 className="text-sm font-semibold text-slate-200">{t.controlsTitle}</h3>

            <div className="space-y-1">
              <div className="flex justify-between text-xs text-slate-300">
                <span>{t.sensitivity}</span>
                <span className="font-mono-tabular">{settings.controlSensitivity.toFixed(1)}×</span>
              </div>
              <input
                type="range"
                min={0.5}
                max={2.0}
                step={0.1}
                value={settings.controlSensitivity}
                onChange={(e) => update('controlSensitivity', Number(e.target.value))}
                className="w-full accent-sky-500"
              />
            </div>

            <div className="flex items-center justify-between gap-4">
              <div>
                <p className="text-sm text-slate-200">{t.gyroLabel}</p>
                <p className="text-xs text-slate-400">{t.gyroDesc}</p>
              </div>
              <button
                onClick={() => update('gyroEnabled', !settings.gyroEnabled)}
                className={`px-4 py-2 rounded-lg text-xs font-semibold transition-colors cursor-pointer min-w-[76px] ${
                  settings.gyroEnabled ? 'bg-sky-500 text-slate-950' : 'bg-slate-800 text-slate-300'
                }`}
              >
                {settings.gyroEnabled ? t.on : t.off}
              </button>
            </div>
          </div>
        </div>

        <div className="border-t border-slate-800 px-6 py-4 flex justify-end">
          <button
            onClick={onClose}
            className="rounded-lg bg-sky-500 px-6 py-2.5 text-sm font-semibold text-slate-950 hover:bg-sky-400 transition-colors cursor-pointer"
          >
            {t.saveClose}
          </button>
        </div>
      </div>
    </div>
  );
}
