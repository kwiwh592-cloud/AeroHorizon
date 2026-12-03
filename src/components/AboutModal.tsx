import { Compass, Cpu, Keyboard, Smartphone, Wind, X } from 'lucide-react';
import { getTranslations } from '../i18n/translations';
import { AppLanguage } from '../types/aviation';

interface AboutModalProps {
  language: AppLanguage;
  onClose: () => void;
}

export function AboutModal({ language, onClose }: AboutModalProps) {
  const t = getTranslations(language).about;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4">
      <div className="w-full max-w-2xl rounded-xl border border-slate-800 bg-[#0d1422] shadow-2xl overflow-hidden flex flex-col max-h-[90vh]">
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

        <div className="custom-scroll overflow-y-auto p-6 space-y-6 text-sm text-slate-300 leading-relaxed">
          <div className="space-y-2">
            <h3 className="font-display text-base font-semibold text-white">{t.techHeading}</h3>
            <p>{t.techBody}</p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="rounded-lg border border-slate-800 bg-slate-900/60 p-4 space-y-2">
              <div className="flex items-center gap-2 text-sky-400 font-semibold">
                <Cpu className="h-4 w-4" />
                <span>{t.cockpitHeading}</span>
              </div>
              <p className="text-xs text-slate-400">{t.cockpitBody}</p>
            </div>

            <div className="rounded-lg border border-slate-800 bg-slate-900/60 p-4 space-y-2">
              <div className="flex items-center gap-2 text-sky-400 font-semibold">
                <Wind className="h-4 w-4" />
                <span>{t.weatherHeading}</span>
              </div>
              <p className="text-xs text-slate-400">{t.weatherBody}</p>
            </div>
          </div>

          <div className="space-y-3">
            <div className="flex items-center gap-2 text-white font-semibold">
              <Keyboard className="h-4 w-4 text-sky-400" />
              <span>{t.shortcutsHeading}</span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs font-mono-tabular">
              <div className="flex justify-between gap-2 rounded bg-slate-900 px-3 py-2 border border-slate-800">
                <span className="text-slate-400">{t.shortcuts.pitch}</span>
                <span className="text-white">{t.shortcuts.pitchKeys}</span>
              </div>
              <div className="flex justify-between gap-2 rounded bg-slate-900 px-3 py-2 border border-slate-800">
                <span className="text-slate-400">{t.shortcuts.roll}</span>
                <span className="text-white">{t.shortcuts.rollKeys}</span>
              </div>
              <div className="flex justify-between gap-2 rounded bg-slate-900 px-3 py-2 border border-slate-800">
                <span className="text-slate-400">{t.shortcuts.yaw}</span>
                <span className="text-white">{t.shortcuts.yawKeys}</span>
              </div>
              <div className="flex justify-between gap-2 rounded bg-slate-900 px-3 py-2 border border-slate-800">
                <span className="text-slate-400">{t.shortcuts.throttle}</span>
                <span className="text-white">{t.shortcuts.throttleKeys}</span>
              </div>
              <div className="flex justify-between gap-2 rounded bg-slate-900 px-3 py-2 border border-slate-800">
                <span className="text-slate-400">{t.shortcuts.gear}</span>
                <span className="text-white">{t.shortcuts.gearKeys}</span>
              </div>
              <div className="flex justify-between gap-2 rounded bg-slate-900 px-3 py-2 border border-slate-800">
                <span className="text-slate-400">{t.shortcuts.flaps}</span>
                <span className="text-white">{t.shortcuts.flapsKeys}</span>
              </div>
              <div className="flex justify-between gap-2 rounded bg-slate-900 px-3 py-2 border border-slate-800">
                <span className="text-slate-400">{t.shortcuts.brakes}</span>
                <span className="text-white">{t.shortcuts.brakesKeys}</span>
              </div>
              <div className="flex justify-between gap-2 rounded bg-slate-900 px-3 py-2 border border-slate-800">
                <span className="text-slate-400">{t.shortcuts.camera}</span>
                <span className="text-white">{t.shortcuts.cameraKeys}</span>
              </div>
            </div>
          </div>

          <div className="space-y-2">
            <div className="flex items-center gap-2 text-white font-semibold">
              <Smartphone className="h-4 w-4 text-sky-400" />
              <span>{t.mobileHeading}</span>
            </div>
            <p className="text-xs text-slate-400">{t.mobileBody}</p>
          </div>

          <div className="flex items-center gap-2 text-xs text-slate-400 pt-2 border-t border-slate-800">
            <Compass className="h-4 w-4 text-sky-400 shrink-0" />
            <span>{t.tip}</span>
          </div>
        </div>

        <div className="border-t border-slate-800 px-6 py-4 flex justify-end">
          <button
            onClick={onClose}
            className="rounded-lg bg-sky-500 px-6 py-2.5 text-sm font-semibold text-slate-950 hover:bg-sky-400 transition-colors cursor-pointer"
          >
            {t.confirm}
          </button>
        </div>
      </div>
    </div>
  );
}
