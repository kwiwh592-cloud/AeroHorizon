import { Info, Languages, Maximize2, Minimize2, Plane, Play, Settings } from 'lucide-react';
import { getTranslations } from '../i18n/translations';
import { AircraftId, AppLanguage } from '../types/aviation';
import { AircraftShowcaseCanvas } from './AircraftShowcaseCanvas';

interface MainMenuProps {
  language: AppLanguage;
  onToggleLanguage: () => void;
  onStart: () => void;
  onOpenSettings: () => void;
  onOpenAbout: () => void;
  isFullscreen: boolean;
  onToggleFullscreen: () => void;
}

export function MainMenu({
  language,
  onToggleLanguage,
  onStart,
  onOpenSettings,
  onOpenAbout,
  isFullscreen,
  onToggleFullscreen,
}: MainMenuProps) {
  const t = getTranslations(language).menu;

  return (
    <div className="relative w-full h-full overflow-hidden bg-[#090e1a]">
      {/* Fullscreen Live 3D Hangar Aircraft Backdrop */}
      <div className="absolute inset-0">
        <AircraftShowcaseCanvas
          aircraftId={AircraftId.A320}
          liveryIndex={0}
          interactiveOrbit
          cameraOffset={[26, 9, 30]}
        />
      </div>

      {/* Measured contrast scrim on left edge for crisp text legibility */}
      <div
        className="pointer-events-none absolute inset-0"
        style={{
          background:
            'linear-gradient(95deg, rgba(7, 11, 20, 0.92) 0%, rgba(7, 11, 20, 0.62) 42%, rgba(7, 11, 20, 0.14) 100%)',
        }}
      />

      {/* Foreground Content (overflow-y-auto & responsive wrap prevent clipping at large UI scales) */}
      <div className="relative z-10 flex h-full w-full flex-col justify-between gap-4 overflow-y-auto custom-scroll p-4 sm:p-8 lg:p-12 pointer-events-none">
        {/* Top Row: Wordmark + Language + Fullscreen */}
        <div className="flex flex-wrap items-center justify-between gap-3 shrink-0">
          <div className="pointer-events-auto flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-sky-500/15 border border-sky-400/30 text-sky-400 shrink-0">
              <Plane className="h-5 w-5" />
            </div>
            <span className="font-display text-xl font-bold tracking-tight text-white whitespace-nowrap">
              AeroHorizon 3D
            </span>
          </div>

          <div className="pointer-events-auto flex flex-wrap items-center gap-2 shrink-0">
            <button
              onClick={onToggleLanguage}
              title={language === 'vi' ? 'Switch to English' : 'Chuyển sang Tiếng Việt'}
              className="flex h-10 items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-900/85 px-3 text-xs font-semibold text-slate-200 hover:bg-slate-800 hover:text-white cursor-pointer shrink-0"
            >
              <Languages className="h-4 w-4 text-sky-400" />
              <span>{t.languageLabel}</span>
            </button>

            <button
              onClick={onToggleFullscreen}
              title={isFullscreen ? t.exitFullscreen : t.fullscreen}
              className="flex h-10 items-center gap-2 rounded-lg border border-slate-700 bg-slate-900/85 px-3 text-xs font-semibold text-slate-200 hover:bg-slate-800 hover:text-white cursor-pointer shrink-0"
            >
              {isFullscreen ? (
                <Minimize2 className="h-4 w-4 text-sky-400" />
              ) : (
                <Maximize2 className="h-4 w-4 text-sky-400" />
              )}
              <span className="hidden sm:inline">
                {isFullscreen ? t.exitFullscreen : t.fullscreen}
              </span>
            </button>
          </div>
        </div>

        {/* Hero Title & Primary Navigation */}
        <div className="pointer-events-auto my-auto max-w-2xl space-y-5 sm:space-y-7 py-2">
          <div className="space-y-3 sm:space-y-4">
            <p className="text-xs font-medium tracking-widest uppercase text-sky-400">
              {t.subtitle}
            </p>
            <h1 className="font-display text-[clamp(1.6rem,4vw,3.35rem)] font-bold tracking-tight text-white text-balance leading-[1.1]">
              {t.headline}
            </h1>
            <p className="text-sm sm:text-base text-slate-300 leading-relaxed max-w-lg">
              {t.description}
            </p>
          </div>

          {/* Menu Buttons */}
          <div className="flex flex-wrap items-center gap-3 pt-1">
            <button
              onClick={onStart}
              className="inline-flex items-center justify-center gap-2.5 rounded-lg bg-sky-500 px-6 py-3 text-base font-semibold text-slate-950 transition-colors hover:bg-sky-400 active:bg-sky-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-300 whitespace-nowrap cursor-pointer min-h-[44px]"
            >
              <Play className="h-4 w-4 fill-current" />
              {t.start}
            </button>

            <button
              onClick={onOpenSettings}
              className="inline-flex items-center justify-center gap-2 rounded-lg border border-slate-700 bg-slate-900/85 px-5 py-3 text-sm font-semibold text-slate-100 transition-colors hover:bg-slate-800 hover:border-slate-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400 whitespace-nowrap cursor-pointer min-h-[44px]"
            >
              <Settings className="h-4 w-4 text-slate-300" />
              {t.settings}
            </button>

            <button
              onClick={onOpenAbout}
              className="inline-flex items-center justify-center gap-2 rounded-lg border border-slate-700 bg-slate-900/85 px-5 py-3 text-sm font-semibold text-slate-100 transition-colors hover:bg-slate-800 hover:border-slate-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400 whitespace-nowrap cursor-pointer min-h-[44px]"
            >
              <Info className="h-4 w-4 text-slate-300" />
              {t.about}
            </button>
          </div>
        </div>

        {/* Quiet Metadata Footer */}
        <div className="pointer-events-auto flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-400 shrink-0">
          <span>Airbus A320neo</span>
          <span aria-hidden="true">·</span>
          <span>Boeing 737-800</span>
          <span aria-hidden="true">·</span>
          <span>Boeing 787-9</span>
          <span aria-hidden="true">·</span>
          <span>Airbus A321neo</span>
          <span aria-hidden="true">·</span>
          <span>{t.orbitHint}</span>
        </div>
      </div>
    </div>
  );
}
