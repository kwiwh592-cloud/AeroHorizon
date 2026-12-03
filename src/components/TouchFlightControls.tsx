import { useRef, useState } from 'react';
import { AppLanguage } from '../types/aviation';
import { RudderControlBar } from './RudderControlBar';

interface TouchFlightControlsProps {
  throttle: number;
  rudder: number;
  language?: AppLanguage;
  onStickChange: (pitch: number, roll: number) => void;
  onThrottleChange: (value: number) => void;
  onRudderChange: (value: number) => void;
}

export function TouchFlightControls({
  throttle,
  rudder,
  language = 'vi',
  onStickChange,
  onThrottleChange,
  onRudderChange,
}: TouchFlightControlsProps) {
  const padRef = useRef<HTMLDivElement>(null);
  const [knob, setKnob] = useState({ x: 0, y: 0 });
  const activePointerId = useRef<number | null>(null);

  const handleStickPointer = (clientX: number, clientY: number) => {
    const pad = padRef.current;
    if (!pad) return;
    const rect = pad.getBoundingClientRect();
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    const maxR = rect.width * 0.42;
    let dx = (clientX - cx) / maxR;
    let dy = (clientY - cy) / maxR;
    const mag = Math.hypot(dx, dy);
    if (mag > 1) {
      dx /= mag;
      dy /= mag;
    }
    setKnob({ x: dx, y: dy });
    // Pull down (+dy) = pitch up (+pitch), push left/right = roll
    onStickChange(dy, dx);
  };

  return (
    <>
      {/* Left Virtual Flight Stick + Spring-Back Rudder */}
      <div className="fixed bottom-24 left-4 z-20 flex flex-col items-center gap-3">
        <div
          ref={padRef}
          onPointerDown={(e) => {
            e.stopPropagation();
            activePointerId.current = e.pointerId;
            (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
            handleStickPointer(e.clientX, e.clientY);
          }}
          onPointerMove={(e) => {
            if (activePointerId.current !== e.pointerId) return;
            e.stopPropagation();
            handleStickPointer(e.clientX, e.clientY);
          }}
          onPointerUp={(e) => {
            if (activePointerId.current !== e.pointerId) return;
            activePointerId.current = null;
            setKnob({ x: 0, y: 0 });
            onStickChange(0, 0);
          }}
          onPointerCancel={() => {
            activePointerId.current = null;
            setKnob({ x: 0, y: 0 });
            onStickChange(0, 0);
          }}
          className="relative h-32 w-32 rounded-full border border-white/20 bg-slate-950/65 touch-none select-none flex items-center justify-center"
        >
          <div className="pointer-events-none absolute inset-3 rounded-full border border-white/10" />
          <div
            className="pointer-events-none h-11 w-11 rounded-full bg-sky-500/85 border-2 border-white/80 shadow-lg"
            style={{
              transform: `translate(${(knob.x * 2.375).toFixed(3)}rem, ${(knob.y * 2.375).toFixed(3)}rem)`,
            }}
          />
          <span className="pointer-events-none absolute bottom-1.5 text-[9px] font-mono-tabular text-slate-300">
            STICK
          </span>
        </div>

        <RudderControlBar value={rudder} onChange={onRudderChange} language={language} />
      </div>

      {/* Right Touch Throttle Slider */}
      <div
        onPointerDown={(e) => e.stopPropagation()}
        className="fixed bottom-24 right-4 z-20 flex flex-col items-center gap-1.5 rounded-xl border border-white/15 bg-slate-950/75 px-2.5 py-3 touch-none"
      >
        <span className="text-[10px] font-mono-tabular font-semibold text-sky-400">
          THR {Math.round(throttle * 100)}%
        </span>
        <div className="relative h-32 w-10 flex items-center justify-center">
          <input
            type="range"
            min={0}
            max={1}
            step={0.01}
            value={throttle}
            onChange={(e) => onThrottleChange(Number(e.target.value))}
            aria-label="Throttle"
            className="w-28 -rotate-90 accent-sky-500 cursor-pointer"
          />
        </div>
      </div>
    </>
  );
}
