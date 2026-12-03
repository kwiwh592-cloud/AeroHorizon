import { useEffect, useRef, useState } from 'react';
import { getTranslations } from '../i18n/translations';
import { AppLanguage } from '../types/aviation';

interface RudderControlBarProps {
  /** Live rudder state from physics/keyboard (-1..1) */
  value: number;
  /** Called during drag and guaranteed 0 on release */
  onChange: (val: number) => void;
  compact?: boolean;
  language?: AppLanguage;
}

export function RudderControlBar({
  value,
  onChange,
  compact = false,
  language = 'vi',
}: RudderControlBarProps) {
  const t = getTranslations(language).sim;
  const trackRef = useRef<HTMLDivElement>(null);
  const activePointerId = useRef<number | null>(null);
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;
  const [dragValue, setDragValue] = useState<number | null>(null);

  const computeVal = (clientX: number): number => {
    const el = trackRef.current;
    if (!el) return 0;
    const rect = el.getBoundingClientRect();
    const half = Math.max(1, rect.width / 2 - 10);
    const norm = (clientX - (rect.left + rect.width / 2)) / half;
    return Math.max(-1, Math.min(1, norm));
  };

  const releaseToCenter = () => {
    if (activePointerId.current === null && dragValue === null) return;
    activePointerId.current = null;
    setDragValue(null);
    onChangeRef.current(0);
  };

  useEffect(() => {
    const onWindowBlur = () => {
      if (activePointerId.current === null) return;
      activePointerId.current = null;
      setDragValue(null);
      onChangeRef.current(0);
    };
    window.addEventListener('blur', onWindowBlur);
    return () => window.removeEventListener('blur', onWindowBlur);
  }, []);

  const shown = dragValue !== null ? dragValue : value;
  const clamped = Math.max(-1, Math.min(1, shown));

  return (
    <div
      onPointerDown={(e) => e.stopPropagation()}
      className="flex items-center gap-1.5 rounded-lg bg-slate-900 border border-slate-800 px-2 py-1 select-none touch-none"
    >
      <span className="text-[10px] font-mono-tabular text-slate-400">RUD</span>
      <div
        ref={trackRef}
        onPointerDown={(e) => {
          e.stopPropagation();
          e.preventDefault();
          activePointerId.current = e.pointerId;
          try {
            (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
          } catch {
            // Safe fallback
          }
          const v = computeVal(e.clientX);
          setDragValue(v);
          onChange(v);
        }}
        onPointerMove={(e) => {
          if (activePointerId.current !== e.pointerId) return;
          e.stopPropagation();
          const v = computeVal(e.clientX);
          setDragValue(v);
          onChange(v);
        }}
        onPointerUp={(e) => {
          if (activePointerId.current !== e.pointerId) return;
          e.stopPropagation();
          releaseToCenter();
        }}
        onPointerCancel={() => releaseToCenter()}
        onLostPointerCapture={() => releaseToCenter()}
        title={t.rudderHint}
        className={`relative flex items-center justify-center rounded-full bg-slate-950 border border-slate-700 cursor-ew-resize touch-none ${
          compact ? 'h-6 w-20' : 'h-7 w-24'
        }`}
      >
        {/* Center zero notch */}
        <div className="pointer-events-none absolute top-0.5 bottom-0.5 left-1/2 w-0.5 -translate-x-1/2 bg-slate-600" />
        {/* Moving knob */}
        <div
          className="pointer-events-none absolute h-4 w-4 rounded-full bg-amber-400 border border-white/80 shadow"
          style={{
            left: `calc(50% + ${clamped * 38}%)`,
            transform: 'translateX(-50%)',
          }}
        />
      </div>
      <span className="text-[11px] font-mono-tabular text-amber-300 w-8 text-right">
        {Math.abs(clamped) < 0.04
          ? 'CTR'
          : `${clamped < 0 ? 'L' : 'R'}${Math.round(Math.abs(clamped) * 100)}`}
      </span>
    </div>
  );
}
